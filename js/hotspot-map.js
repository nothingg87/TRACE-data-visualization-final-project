import { clusterColor, clusterShape } from "./cluster-style.js";
import { drawBoxSelection } from "./box-selection.js";
import { createBasemap, BASEMAP_ATTRIBUTION } from "./basemap.js";
import { STYLE_CONFIG } from "./configs.js";

const tm2 = "+proj=tmerc +lat_0=0 +lon_0=121 +k=0.9999 +x_0=250000 +y_0=0 +ellps=GRS80 +units=m +no_defs";

function cellGeometry(hotspot, transform) {
  const { q, r, radius_m: radius } = hotspot;
  const x = Math.sqrt(3) * radius * (q + r / 2);
  const y = 1.5 * radius * r;
  const ring = Array.from({ length: 6 }, (_, i) => {
    const angle = (30 - 60 * i) * Math.PI / 180;
    return transform.forward([x + radius * Math.cos(angle), y + radius * Math.sin(angle)]);
  });
  ring.push(ring[0]);
  return { type: "Polygon", coordinates: [ring] };
}

export function drawMap(svg, districts, hotspots, select, selectedDistrict, previousDistrict, chooseDistrict, selectBox, hover, colorMode, k, nameOf, clusterNames, onBrushStart, onBrushEnd) {
  const { width, height, frameInset, labelFontSize, labelOffsets, zoomPadding, maximumZoom, cellStroke, hotspotSymbol } = STYLE_CONFIG.map;
  const projection = d3.geoMercator().fitExtent([[frameInset, frameInset], [width - frameInset, height - frameInset]], districts);
  const path = d3.geoPath(projection);
  const [[mapX0, mapY0], [mapX1, mapY1]] = path.bounds(districts);
  const startingTransform = d3.zoomTransform(svg.node());
  const transform = proj4(tm2, "EPSG:4326");
  const frame = d3.select(svg.node().parentNode);
  const tooltip = frame.select(".map-tooltip");
  const inClusterMode = colorMode === "cluster";
  const cluster = h => h.clusters[k];
  const color = colorMode === "cbi"
    ? d3.scaleQuantize([0, 2], d3.range(5).map(i => d3.interpolateYlOrRd(i / 4)))
    : d3.scaleSequential([0, d3.max(hotspots, h => h.accident_count) || 1], d3[STYLE_CONFIG.map.quantitativeColor]);

  let zoomTransform = startingTransform;
  const mapLayer = svg.append("g").attr("class", "map-zoom-layer");
  const updateBasemap = createBasemap(svg, mapLayer.append("g"), projection);
  // Fade the basemap outside Taipei so the eye stays on the city.
  mapLayer.append("path").attr("class", "basemap-veil").attr("aria-hidden", "true")
    .attr("pointer-events", "none").attr("fill-rule", "evenodd")
    .attr("d", "M-20000,-20000H20640V20580H-20000Z" + path(districts));
  frame.selectAll(".map-attribution").data([BASEMAP_ATTRIBUTION]).join("div")
    .attr("class", "map-attribution").text(d => d);
  const districtFills = mapLayer.append("g").attr("class", "district-fills")
    .selectAll("path").data(districts.features).join("path")
    .attr("d", path).style("fill", "var(--district-fill)")
    .attr("fill-opacity", d => previousDistrict && d !== previousDistrict ? 0.55 : 0.2)
    .attr("class", "district")
    .style("cursor", "pointer").on("click", (_, d) => chooseDistrict(d.properties.id));
  districtFills.append("title").text(d => d.properties.name_en);
  districtFills.transition("district-opacity").duration(650)
    .attr("fill-opacity", d => selectedDistrict && d !== selectedDistrict ? 0.55 : 0.2);

  const geometry = new Map(hotspots.map(h => [h.id, cellGeometry(h, transform)]));
  const cells = mapLayer.append("g").attr("class", "hotspot-cells").selectAll("path").data(hotspots, h => h.id).join("path")
    .attr("class", "cell").attr("d", h => path(geometry.get(h.id)))
    .attr("fill", h => inClusterMode ? clusterColor(cluster(h)) : color(colorMode === "cbi" ? h.cbi : h.accident_count)).attr("tabindex", 0)
    .attr("role", "button").attr("aria-label", h => "Hotspot " + h.id + (inClusterMode ? ", Cluster " + (cluster(h) + 1) : ""))
    .attr("aria-pressed", "false")
    .on("pointerenter focus", (event, h) => {
      hover(h.id);
      const location = nameOf(h) || h.id;
      const clusterName = clusterNames[cluster(h)]?.name ?? "Cluster " + (cluster(h) + 1);
      tooltip.text([
        location,
        "Accidents: " + h.accident_count.toLocaleString("en-US"),
        "Deaths: " + h.profile.death_count.toLocaleString("en-US"),
        "Injuries: " + h.profile.injure_count.toLocaleString("en-US"),
        "Cluster: " + clusterName
      ].join("\n"))
        .attr("aria-hidden", "false").style("display", "block");
      if (event.type === "focus") {
        const bounds = event.currentTarget.getBoundingClientRect();
        positionTooltip(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
      } else {
        positionTooltip(event.clientX, event.clientY);
      }
    })
    .on("pointermove", event => positionTooltip(event.clientX, event.clientY))
    .on("pointerleave blur", () => {
      hover(null);
      tooltip.attr("aria-hidden", "true").style("display", "none");
    })
    .on("click", (_, h) => select(h.id))
    .on("keydown", (event, h) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        select(h.id);
      }
    });
  const symbols = mapLayer.append("g").attr("class", "map-cluster-symbols").attr("aria-hidden", "true")
    .selectAll("path").data(inClusterMode ? hotspots : []).join("path")
    .attr("transform", h => "translate(" + path.centroid(geometry.get(h.id)) + ")")
    .attr("d", d3.symbol(h => clusterShape(cluster(h)), h => {
      const [[x0, y0], [x1, y1]] = path.bounds(geometry.get(h.id));
      return Math.min(hotspotSymbol.maximumArea, Math.min(x1 - x0, y1 - y0) ** 2 * hotspotSymbol.cellAreaScale);
    }));

  const districtBoundaries = mapLayer.append("g").attr("class", "district-boundaries").attr("pointer-events", "none")
    .selectAll("path").data(districts.features).join("path")
    .attr("d", path).attr("fill", "none").style("stroke", "var(--district-stroke)")
    .attr("stroke-opacity", d => previousDistrict && d !== previousDistrict ? 0.3 : 0.8);
  districtBoundaries.transition("district-opacity").duration(650)
    .attr("stroke-opacity", d => selectedDistrict && d !== selectedDistrict ? 0.3 : 0.8);
  const districtHoverOutline = mapLayer.append("path")
    .attr("class", "district-hover-outline")
    .attr("fill", "none")
    .attr("pointer-events", "none")
    .attr("aria-hidden", "true");
  function updateDistrictHover(event) {
    const [x, y] = zoomTransform.invert(d3.pointer(event, svg.node()));
    const location = projection.invert([x, y]);
    const district = location && districts.features.find(feature => d3.geoContains(feature, location));
    districtHoverOutline.datum(district ?? null).attr("d", district ? path(district) : null);
  }
  svg.on("pointermove.district-hover", updateDistrictHover)
    .on("pointerleave.district-hover", () => districtHoverOutline.attr("d", null));

  const similarityLinks = mapLayer.append("g")
    .attr("class", "map-similarity-links")
    .attr("aria-hidden", "true")
    .attr("pointer-events", "none");
  // Peer and selection outlines go below the district labels so a cell's
  // border never covers the district name text.
  const peerOutlines = mapLayer.append("g").attr("class", "map-peer-outlines")
    .attr("aria-hidden", "true").attr("pointer-events", "none");
  const selectedCellOutlines = mapLayer.append("g")
    .attr("class", "selected-cell-outlines")
    .attr("aria-hidden", "true")
    .attr("pointer-events", "none");
  const labelFeatures = selectedDistrict ? [selectedDistrict] : districts.features;
  const labelGroup = mapLayer.append("g").attr("class", "district-labels");
  const labels = labelGroup.selectAll("text").data(labelFeatures).join("text")
    .attr("class", "district-label")
    .attr("text-anchor", "middle")
    .text(d => d.properties.name_en.replace(/ District$/, "").replace(/ Dist\.$/, ""));
  const cellStrokeWidth = baseWidth => {
    const screenScale = svg.node().getScreenCTM()?.a || 1;
    return Math.min(2, baseWidth * screenScale * zoomTransform.k) / (screenScale * zoomTransform.k);
  };
  let selectedIds = new Set();
  let peerIds = new Set();
  let peersActive = false;
  let previewIds = null;
  let previewFrame = null;
  let pendingSelection = null;
  function updatePeerOpacity() {
    const opacity = peersActive
      ? h => selectedIds.has(h.id) || peerIds.has(h.id) ? 1 : 0.6
      : null;
    cells.style("opacity", opacity);
    symbols.style("opacity", opacity);
  }

  function updateSelectedOutlines() {
    const visibleIds = previewIds ?? selectedIds;
    cells.attr("aria-pressed", h => visibleIds.has(h.id));
    selectedCellOutlines.selectAll("path")
      .data(hotspots.filter(h => visibleIds.has(h.id)), h => h.id)
      .join("path")
      .attr("class", "cell-selection-outline")
      .attr("d", h => path(geometry.get(h.id)))
      .style("stroke-width", cellStrokeWidth(cellStroke.selected) + "px");
  }
  // Halo thickness relative to the font size; the theme can override it with --label-halo.
  const labelHaloRatio = () =>
    parseFloat(getComputedStyle(svg.node()).getPropertyValue("--label-halo")) || 2 / 13;
  function updateZoomDependentStyles() {
    const screenScale = svg.node().getScreenCTM()?.a || 1;
    const fontSize = labelFontSize / (screenScale * zoomTransform.k);
    labelGroup.style("font-size", fontSize + "px")
      .style("stroke-width", fontSize * labelHaloRatio() + "px");
    cells
      .style("--cell-stroke-width", cellStrokeWidth(cellStroke.normal) + "px")
      .style("--cell-selected-stroke-width", cellStrokeWidth(cellStroke.selected) + "px")
      .style("--cell-hovered-stroke-width", cellStrokeWidth(cellStroke.hovered) + "px");
    selectedCellOutlines.selectAll("path")
      .style("stroke-width", cellStrokeWidth(cellStroke.selected) + "px");
    updateBasemap(zoomTransform);
  }
  updateZoomDependentStyles();
  d3.select(window).on("resize.map-labels", updateZoomDependentStyles)
    .on("themechange.map-labels", updateZoomDependentStyles);

  const placed = [];
  labels.each(function (district) {
    const [x, y] = path.centroid(district);
    const width = this.getComputedTextLength();
    const height = this.getBBox().height;
    const offset = labelOffsets.find(([dx, dy]) => {
      const box = { x0: x + dx - width / 2, x1: x + dx + width / 2, y0: y + dy - height / 2, y1: y + dy + height / 2 };
      const clear = placed.every(other =>
        box.x1 + 4 < other.x0 || box.x0 - 4 > other.x1 || box.y1 + 4 < other.y0 || box.y0 - 4 > other.y1
      );
      if (clear) placed.push(box);
      return clear;
    });
    if (offset) d3.select(this).attr("transform", "translate(" + (x + offset[0]) + "," + (y + offset[1]) + ")");
    else d3.select(this).attr("visibility", "hidden");
  });
  labels.on("pointerenter", function () { d3.select(this).classed("is-hovered", true); })
    .on("pointerleave", function () { d3.select(this).classed("is-hovered", false); });

  const brushLayer = svg.append("g").attr("class", "hotspot-brush");
  const hotspotsInSelection = selection => {
    const [[x0, y0], [x1, y1]] = selection;
    return hotspots.filter(h => {
      const [x, y] = zoomTransform.apply(path.centroid(geometry.get(h.id)));
      return x0 <= x && x <= x1 && y0 <= y && y <= y1;
    }).map(h => h.id);
  };
  function scheduleSelectionPreview(selection) {
    pendingSelection = selection.map(point => point.slice());
    if (previewFrame !== null) return;
    previewFrame = requestAnimationFrame(() => {
      previewFrame = null;
      if (!pendingSelection) return;
      previewIds = new Set(hotspotsInSelection(pendingSelection));
      pendingSelection = null;
      updateSelectedOutlines();
    });
  }
  function cancelSelectionPreview() {
    if (previewFrame !== null) cancelAnimationFrame(previewFrame);
    previewFrame = null;
    pendingSelection = null;
  }
  drawBoxSelection(svg, brushLayer, [[0, 0], [width, height]], {
    onStart() {
      onBrushStart();
      cancelSelectionPreview();
      previewIds = new Set();
      updateSelectedOutlines();
    },
    onDrag: scheduleSelectionPreview,
    onEnd(selection, sourceEvent) {
      cancelSelectionPreview();
      const ids = hotspotsInSelection(selection);
      previewIds = null;
      updateSelectedOutlines();
      selectBox(ids);
      onBrushEnd(sourceEvent);
    }
  });
  svg.on("click.selection-clear", event => {
    if (event.target === svg.node()) selectBox([]);
  });

  const zoom = d3.zoom().scaleExtent([1, maximumZoom])
    .constrain((transform, extent) => {
      const [[x0, y0], [x1, y1]] = extent;
      const centerX = (x0 + x1) / 2;
      const centerY = (y0 + y1) / 2;
      const minTranslateX = centerX - transform.k * mapX1;
      const maxTranslateX = centerX - transform.k * mapX0;
      const minTranslateY = centerY - transform.k * mapY1;
      const maxTranslateY = centerY - transform.k * mapY0;
      const x = transform.k * (mapX1 - mapX0) < (x1 - x0) / 2
        ? centerX - transform.k * (mapX0 + mapX1) / 2
        : Math.max(minTranslateX, Math.min(maxTranslateX, transform.x));
      const y = transform.k * (mapY1 - mapY0) < (y1 - y0) / 2
        ? centerY - transform.k * (mapY0 + mapY1) / 2
        : Math.max(minTranslateY, Math.min(maxTranslateY, transform.y));
      return d3.zoomIdentity.translate(x, y).scale(transform.k);
    })
    .filter(event => !svg.classed("box-select-active") && !event.button)
    .on("zoom", event => {
      zoomTransform = event.transform;
      mapLayer.attr("transform", zoomTransform);
      updateZoomDependentStyles();
    });
  const targetTransform = selectedDistrict ? zoomToDistrict(selectedDistrict, path) : d3.zoomIdentity;
  mapLayer.attr("transform", startingTransform);
  svg.call(zoom).on("dblclick.zoom", null).call(zoom.transform, startingTransform);
  svg.transition("map-zoom").duration(750).call(zoom.transform, targetTransform);

  let raisedCell = null;
  let raisedCellNextSibling = null;
  function restoreRaisedCell() {
    if (!raisedCell) return;
    const parent = raisedCell.parentNode;
    const nextSibling = raisedCellNextSibling?.parentNode === parent ? raisedCellNextSibling : null;
    parent?.insertBefore(raisedCell, nextSibling);
    raisedCell = null;
    raisedCellNextSibling = null;
  }

  function clearSimilarityLinks() {
    similarityLinks.selectAll("path")
      .interrupt("similarity-links")
      .remove();
  }

  function animatePeerLinks(ids) {
    clearSimilarityLinks();
    if (selectedIds.size !== 1) return;
    const anchor = hotspots.find(h => selectedIds.has(h.id));
    if (!anchor) return;
    const [x1, y1] = path.centroid(geometry.get(anchor.id));
    const links = hotspots.filter(h => ids.has(h.id)).map(h => {
      const [x2, y2] = path.centroid(geometry.get(h.id));
      return { id: h.id, d: "M" + x1 + "," + y1 + "L" + x2 + "," + y2, length: Math.hypot(x2 - x1, y2 - y1) };
    });
    similarityLinks.selectAll("path")
      .data(links, link => link.id)
      .join("path")
      .attr("d", link => link.d)
      .style("stroke-dasharray", link => link.length + " " + link.length)
      .style("stroke-dashoffset", link => link.length + "px")
      .transition("similarity-links")
      .delay((_, i) => i * 90)
      .duration(650)
      .ease(d3.easeCubicOut)
      .style("stroke-dashoffset", "0px")
      .on("end", function () { d3.select(this).remove(); });
  }

  return {
    highlight(ids) {
      selectedIds = new Set(ids);
      previewIds = null;
      updateSelectedOutlines();
      symbols.classed("is-selected", h => ids.has(h.id));
      updatePeerOpacity();
    },
    peers(ids, comparison, active, animate) {
      peerIds = new Set(ids);
      peersActive = active;
      if (animate) animatePeerLinks(ids);
      else if (!active) clearSimilarityLinks();
      peerOutlines.selectAll("path")
        .data(hotspots.filter(h => ids.has(h.id)), h => h.id)
        .join("path")
        .attr("d", h => path(geometry.get(h.id)))
        .classed("is-comparison", h => h.id === comparison);
      updatePeerOpacity();
    },
    hover(id) {
      cells.classed("is-hovered", h => h.id === id);
      if (id === null) {
        restoreRaisedCell();
        tooltip.attr("aria-hidden", "true").style("display", "none");
      } else {
        const node = cells.filter(h => h.id === id).node();
        if (node && node !== raisedCell) {
          restoreRaisedCell();
          raisedCell = node;
          raisedCellNextSibling = node.nextSibling;
          node.parentNode.appendChild(node);
        }
      }
      symbols.classed("is-hovered", h => h.id === id);
    }
  };

  function positionTooltip(x, y) {
    const node = tooltip.node();
    if (!node) return;
    const inset = STYLE_CONFIG.tooltip.viewportInset;
    const offset = STYLE_CONFIG.tooltip.cursorOffset;
    const left = Math.min(window.innerWidth - node.offsetWidth - inset, x + offset);
    const top = Math.min(window.innerHeight - node.offsetHeight - inset, y + offset);
    tooltip.style("left", Math.max(inset, left) + "px").style("top", Math.max(inset, top) + "px");
  }

  function zoomToDistrict(district, geoPath) {
    const [[x0, y0], [x1, y1]] = geoPath.bounds(district);
    const padding = zoomPadding;
    const scale = Math.max(1, Math.min(
      maximumZoom,
      (640 - padding * 2) / Math.max(1, x1 - x0),
      (580 - padding * 2) / Math.max(1, y1 - y0)
    ));
    return d3.zoomIdentity
      .translate(width / 2 - scale * (x0 + x1) / 2, height / 2 - scale * (y0 + y1) / 2)
      .scale(scale);
  }
}
