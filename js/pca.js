import { clusterColor, clusterShape, drawClusterLegend } from "./cluster-style.js";
import { drawBoxSelection } from "./box-selection.js";
import { STYLE_CONFIG } from "./configs.js";

export function drawPca(svg, legend, data, hotspots, k, toggleSelection, select, hover, onBrushStart, onBrushEnd) {
  const { width, height, margin, pointSize } = STYLE_CONFIG.pca;
  const left = margin.left, right = width - margin.right, top = margin.top, bottom = height - margin.bottom;
  const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 450;
  const transition = svg.transition("pca-update").duration(duration);
  const paddedExtent = accessor => {
    const [min, max] = d3.extent(hotspots, accessor);
    if (min === undefined || max === undefined) return [-1, 1];
    const padding = max === min ? Math.max(Math.abs(min) * 0.1, 1) : (max - min) * 0.05;
    return [min - padding, max + padding];
  };
  const x = d3.scaleLinear(paddedExtent(h => h.pca.pc1), [left, right]).nice();
  const y = d3.scaleLinear(paddedExtent(h => h.pca.pc2), [bottom, top]).nice();
  const sizeExtent = d3.extent(hotspots, h => h.accident_count);
  const size = d3.scaleSqrt(sizeExtent[0] === undefined ? [0, 1] : sizeExtent, pointSize);
  const cluster = h => h.clusters[k];
  const clusterGroups = d3.group(hotspots, cluster);
  const format = d3.format(".1%");
  const axisLabel = (index, component) => {
    const variance = data.pca_explained_variance[index];
    const correlation = index === 0 ? data.pc1_accident_count_correlation?.pearson : null;
    return component + " (" + format(variance) + " of variance" +
      (correlation != null ? " · r = " + correlation.toFixed(2) + " with accident count" : "") + ")";
  };
  // Plain-language meaning of each axis end, from the strongest PCA loadings.
  const featureNames = {
    "party_involvement/motorcycle": "motorcycle", "party_involvement/car": "car",
    "party_involvement/truck": "truck", "party_involvement/slow_vehicle": "slow vehicle",
    "party_involvement/pedestrian": "pedestrian", "party_involvement/other": "other party",
    "accident_type/person_vehicle": "person–vehicle", "accident_type/vehicle_vehicle": "vehicle–vehicle",
    "accident_type/vehicle_self": "single-vehicle", "accident_type/level_crossing": "level crossing",
    "time/morning_peak": "morning peak", "time/morning": "late morning", "time/afternoon": "afternoon",
    "time/evening_peak": "evening peak", "junction_share": "junction", "elderly_share": "older road users"
  };
  const axisMeaning = (component, sign) => {
    const loadings = Object.entries(data.pca_loadings?.[component] ?? {})
      .filter(([feature, value]) => featureNames[feature] && sign * value >= 0.15)
      .sort((a, b) => sign * b[1] - sign * a[1])
      .slice(0, 2)
      .map(([feature]) => featureNames[feature]);
    return loadings.length ? "more " + loadings.join(", ") : "";
  };
  const axisHints = [
    { key: "x-pos", text: axisMeaning("pc1", 1), arrow: "→", x: right - 4, y: bottom - 6, anchor: "end" },
    { key: "x-neg", text: axisMeaning("pc1", -1), arrow: "←", x: left + 4, y: bottom - 6, anchor: "start" },
    { key: "y-pos", text: axisMeaning("pc2", 1), arrow: "↑", x: left + 4, y: top + 12, anchor: "start" },
    { key: "y-neg", text: axisMeaning("pc2", -1), arrow: "↓", x: left + 4, y: bottom - 24, anchor: "start" }
  ].filter(hint => hint.text);

  svg.classed("cluster-filter-active", false);
  legend.classed("cluster-filter-active", false);
  svg.selectAll(".pca-plot-background").data([null]).join("rect")
    .attr("class", "pca-plot-background")
    .attr("x", left).attr("y", top)
    .attr("width", right - left).attr("height", bottom - top)
    .attr("fill", "transparent").on("click", () => select([]));
  const xGrid = svg.selectAll(".plot-grid.x-grid").data([null]).join("g")
    .attr("class", "plot-grid x-grid").attr("transform", "translate(0," + bottom + ")");
  const yGrid = svg.selectAll(".plot-grid.y-grid").data([null]).join("g")
    .attr("class", "plot-grid y-grid").attr("transform", "translate(" + left + ",0)");
  xGrid.transition(transition).call(d3.axisBottom(x).ticks(6).tickSize(top - bottom).tickFormat(() => ""));
  yGrid.transition(transition).call(d3.axisLeft(y).ticks(6).tickSize(left - right).tickFormat(() => ""));
  const xAxis = svg.selectAll(".axis.x-axis").data([null]).join("g")
    .attr("class", "axis x-axis").attr("transform", "translate(0," + bottom + ")");
  const yAxis = svg.selectAll(".axis.y-axis").data([null]).join("g")
    .attr("class", "axis y-axis").attr("transform", "translate(" + left + ",0)");
  xAxis.transition(transition).call(d3.axisBottom(x).ticks(6));
  yAxis.transition(transition).call(d3.axisLeft(y).ticks(6));
  svg.selectAll(".pca-axis-label.x-label").data([null]).join("text")
    .attr("class", "pca-axis-label x-label")
    .attr("x", (left + right) / 2).attr("y", height - 12)
    .attr("text-anchor", "middle").text(axisLabel(0, "PC1"));
  svg.selectAll(".pca-axis-label.y-label").data([null]).join("text")
    .attr("class", "pca-axis-label y-label")
    .attr("transform", "translate(18," + (top + bottom) / 2 + ") rotate(-90)")
    .attr("text-anchor", "middle").text(axisLabel(1, "PC2"));

  svg.selectAll(".pca-axis-hint").data(axisHints, hint => hint.key).join("text")
    .attr("class", "pca-axis-hint")
    .attr("x", hint => hint.x).attr("y", hint => hint.y)
    .attr("text-anchor", hint => hint.anchor)
    .attr("pointer-events", "none")
    .text(hint => hint.anchor === "end" ? hint.text + " " + hint.arrow : hint.arrow + " " + hint.text);

  const pointLayer = svg.selectAll(".pca-points").data([null]).join("g")
    .attr("class", "pca-points");
  const points = pointLayer.selectAll(".pca-point").data(hotspots, h => h.id).join(
    enter => enter.append("path")
      .attr("class", "pca-point")
      .attr("d", h => d3.symbol(clusterShape(cluster(h)), size(h.accident_count))())
      .attr("opacity", 0)
      .attr("transform", h =>
        "translate(" + x(h.pca.pc1) + "," + y(h.pca.pc2) + ") scale(0)"
      ),
    update => update,
    exit => exit.transition(transition)
      .attrTween("transform", function () {
        const current = this.getAttribute("transform");
        const translation = current.match(/translate\([^)]+\)/)?.[0] ?? current;
        return d3.interpolateTransformSvg(current, translation + " scale(0)");
      })
      .attr("opacity", 0)
      .remove()
  )
    .attr("fill", h => clusterColor(cluster(h)))
    .attr("role", "button").attr("tabindex", 0)
    .attr("aria-label", h => "Hotspot " + h.id + ", Cluster " + (cluster(h) + 1))
    .attr("aria-pressed", "false")
    .on("pointerenter focus", (_, h) => hover(h.id))
    .on("pointerleave blur", () => hover(null))
    .on("click", (_, h) => toggleSelection(h.id))
    .on("keydown", (event, h) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggleSelection(h.id);
      }
    });
  points.transition(transition)
    .attr("d", d3.symbol(h => clusterShape(cluster(h)), h => size(h.accident_count)))
    .attr("opacity", 1)
    .attr("transform", h => "translate(" + x(h.pca.pc1) + "," + y(h.pca.pc2) + ")");
  points.selectAll("title").data(h => [h]).join("title").text(h =>
    h.id + "\nCluster " + (cluster(h) + 1) + "\nAccidents: " + h.accident_count.toLocaleString("en-US")
  );

  svg.selectAll(".pca-empty-state").data(hotspots.length ? [] : [null]).join("text")
    .attr("class", "pca-empty-state")
    .attr("x", (left + right) / 2).attr("y", (top + bottom) / 2)
    .attr("text-anchor", "middle").attr("pointer-events", "none")
    .text("No hotspots match the current filters.");

  const brushLayer = svg.selectAll(".hotspot-brush").data([null]).join("g")
    .attr("class", "hotspot-brush");
  let selectedIds = new Set();
  let previewIds = null;
  let previewFrame = null;
  let pendingSelection = null;
  function updateBrushPreview() {
    points.attr("aria-pressed", h => (previewIds ?? selectedIds).has(h.id));
  }
  const idsInSelection = selection => {
    const [[x0, y0], [x1, y1]] = selection;
    return hotspots.filter(h => {
      const px = x(h.pca.pc1), py = y(h.pca.pc2);
      return x0 <= px && px <= x1 && y0 <= py && py <= y1;
    }).map(h => h.id);
  };
  function scheduleBrushPreview(selection) {
    pendingSelection = selection.map(point => point.slice());
    if (previewFrame !== null) return;
    previewFrame = requestAnimationFrame(() => {
      previewFrame = null;
      if (!pendingSelection) return;
      previewIds = new Set(idsInSelection(pendingSelection));
      pendingSelection = null;
      updateBrushPreview();
    });
  }
  function cancelBrushPreview() {
    if (previewFrame !== null) cancelAnimationFrame(previewFrame);
    previewFrame = null;
    pendingSelection = null;
  }
  drawBoxSelection(svg, brushLayer, [[left, top], [right, bottom]], {
    onStart() {
      onBrushStart();
      cancelBrushPreview();
      previewIds = new Set();
      updateBrushPreview();
    },
    onDrag: scheduleBrushPreview,
    onEnd(selection, sourceEvent) {
      cancelBrushPreview();
      const ids = idsInSelection(selection);
      previewIds = null;
      updateBrushPreview();
      select(ids);
      onBrushEnd(sourceEvent);
    }
  });

  const highlightLegend = drawClusterLegend(legend, data.cluster_names[k], hotspots, k, select);

  return {
    highlight(ids) {
      const selectedCluster = Array.from(clusterGroups).find(([, members]) =>
        members.length === ids.size && members.every(h => ids.has(h.id))
      );
      const clusterFilterActive = selectedCluster !== undefined;
      svg.classed("cluster-filter-active", clusterFilterActive);
      legend.classed("cluster-filter-active", clusterFilterActive);
      selectedIds = new Set(ids);
      previewIds = null;
      updateBrushPreview();
      points.filter(h => ids.has(h.id)).raise();
      highlightLegend(ids);
    },
    peers(ids, comparison, active) {
      points.classed("is-peer", h => ids.has(h.id)).classed("is-comparison", h => h.id === comparison);
      points.style("opacity", active
        ? h => selectedIds.has(h.id) || ids.has(h.id) ? 1 : 0.6
        : null);
      points.filter(h => ids.has(h.id)).raise();
    },
    hover(id) {
      points.classed("is-hovered", h => h.id === id);
      if (id !== null) points.filter(h => h.id === id).raise();
    }
  };
}
