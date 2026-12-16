import { clusterColor, clusterShape } from "./cluster-style.js";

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

export function drawMap(svg, districts, hotspots, select, selectedDistrict, chooseDistrict, selectBox, hover, colorMode, k) {
  const projection = d3.geoMercator().fitExtent([[15, 15], [625, 565]], selectedDistrict ?? districts);
  const path = d3.geoPath(projection);
  const transform = proj4(tm2, "EPSG:4326");
  const inClusterMode = colorMode === "cluster";
  const cluster = h => h.clusters[k];
  const color = colorMode === "cbi"
    ? d3.scaleQuantize([0, 2], d3.range(5).map(i => d3.interpolateYlOrRd(i / 4)))
    : d3.scaleSequential([0, d3.max(hotspots, h => h.accident_count) || 1], d3.interpolateYlOrRd);

  svg.append("g").selectAll("path").data(districts.features).join("path")
    .attr("d", path).attr("fill", "#edf0f2").attr("stroke", "#9caeb8")
    .attr("class", "district").attr("opacity", d => selectedDistrict && d !== selectedDistrict ? 0.22 : 1)
    .style("cursor", "pointer").on("click", (_, d) => chooseDistrict(d.properties.id))
    .append("title").text(d => d.properties.name_en);

  const geometry = new Map(hotspots.map(h => [h.id, cellGeometry(h, transform)]));
  const cells = svg.append("g").selectAll("path").data(hotspots, h => h.id).join("path")
    .attr("class", "cell").attr("d", h => path(geometry.get(h.id)))
    .attr("fill", h => inClusterMode ? clusterColor(cluster(h)) : color(colorMode === "cbi" ? h.cbi : h.accident_count)).attr("tabindex", 0)
    .attr("role", "button").attr("aria-label", h => "Hotspot " + h.id + (inClusterMode ? ", Cluster " + (cluster(h) + 1) : ""))
    .attr("aria-pressed", "false")
    .on("pointerenter focus", (_, h) => hover(h.id))
    .on("pointerleave blur", () => hover(null))
    .on("click", (_, h) => select(h.id))
    .on("keydown", (event, h) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        select(h.id);
      }
    });
  const symbols = svg.append("g").attr("class", "map-cluster-symbols").attr("aria-hidden", "true")
    .selectAll("path").data(inClusterMode ? hotspots : []).join("path")
    .attr("transform", h => "translate(" + path.centroid(geometry.get(h.id)) + ")")
    .attr("d", d3.symbol(h => clusterShape(cluster(h)), h => {
      const [[x0, y0], [x1, y1]] = path.bounds(geometry.get(h.id));
      return Math.min(100, Math.min(x1 - x0, y1 - y0) ** 2 * 0.19);
    }));

  svg.append("g").attr("class", "district-labels").attr("aria-hidden", "true")
    .selectAll("text").data(selectedDistrict ? [selectedDistrict] : districts.features).join("text")
    .attr("transform", d => "translate(" + path.centroid(d) + ")")
    .text(d => d.properties.name_en.replace(/ Dist\.$/, ""));

  const brushLayer = svg.append("g").attr("class", "hotspot-brush");
  const brush = d3.brush().extent([[0, 0], [640, 580]]);
  brush.on("end", event => {
    if (!event.sourceEvent || !event.selection) return;
    const [[x0, y0], [x1, y1]] = event.selection;
    const ids = hotspots.filter(h => {
      const [x, y] = path.centroid(geometry.get(h.id));
      return x0 <= x && x <= x1 && y0 <= y && y <= y1;
    }).map(h => h.id);
    selectBox(ids);
    brushLayer.call(brush.move, null);
  });
  brushLayer.call(brush);

  return {
    highlight(ids) {
      cells.attr("aria-pressed", h => ids.has(h.id));
      symbols.classed("is-selected", h => ids.has(h.id));
    },
    hover(id) {
      cells.classed("is-hovered", h => h.id === id);
      symbols.classed("is-hovered", h => h.id === id);
    }
  };
}
