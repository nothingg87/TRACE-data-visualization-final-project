const colors = ["#0072b2", "#d55e00", "#008762", "#a34d8c", "#87612e", "#56606a"];
const shapes = [d3.symbolCircle, d3.symbolSquare, d3.symbolTriangle, d3.symbolDiamond, d3.symbolCross, d3.symbolStar];

export function drawPca(svg, legend, data, hotspots, k, toggleSelection, select, hover) {
  const width = 640;
  const height = 580;
  const left = 64, right = width - 24, top = 24, bottom = height - 58;
  const x = d3.scaleLinear(d3.extent(data.hotspots, h => h.pca.pc1), [left, right]).nice();
  const y = d3.scaleLinear(d3.extent(data.hotspots, h => h.pca.pc2), [bottom, top]).nice();
  const size = d3.scaleSqrt([1, d3.max(data.hotspots, h => h.accident_count)], [22, 230]);
  const cluster = h => h.clusters[k];
  const format = d3.format(".1%");
  const axisLabel = (index, component) => {
    const variance = data.pca_explained_variance[index];
    return component + " (" + format(variance) + " explained variance)";
  };

  svg.append("rect").attr("x", left).attr("y", top)
    .attr("width", right - left).attr("height", bottom - top)
    .attr("fill", "transparent").on("click", () => select([]));
  svg.append("g").attr("class", "plot-grid").attr("transform", "translate(0," + bottom + ")")
    .call(d3.axisBottom(x).tickSize(top - bottom).tickFormat(() => ""));
  svg.append("g").attr("class", "plot-grid").attr("transform", "translate(" + left + ",0)")
    .call(d3.axisLeft(y).tickSize(left - right).tickFormat(() => ""));
  svg.append("g").attr("transform", "translate(0," + bottom + ")").call(d3.axisBottom(x));
  svg.append("g").attr("transform", "translate(" + left + ",0)").call(d3.axisLeft(y));
  svg.append("text").attr("x", (left + right) / 2).attr("y", height - 12)
    .attr("text-anchor", "middle").text(axisLabel(0, "PC1"));
  svg.append("text").attr("transform", "translate(18," + (top + bottom) / 2 + ") rotate(-90)")
    .attr("text-anchor", "middle").text(axisLabel(1, "PC2"));

  const points = svg.append("g").selectAll("path").data(hotspots, h => h.id).join("path")
    .attr("class", "pca-point")
    .attr("transform", h => "translate(" + x(h.pca.pc1) + "," + y(h.pca.pc2) + ")")
    .attr("d", d3.symbol(h => shapes[cluster(h)], h => size(h.accident_count)))
    .attr("fill", h => colors[cluster(h)])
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
  points.append("title").text(h =>
    h.id + "\nCluster " + (cluster(h) + 1) + "\nAccidents: " + h.accident_count.toLocaleString("en-US")
  );

  if (!hotspots.length) {
    svg.append("text").attr("x", (left + right) / 2).attr("y", (top + bottom) / 2)
      .attr("text-anchor", "middle").attr("pointer-events", "none").text("No hotspots match the current filters.");
  }

  const brushLayer = svg.append("g").attr("class", "hotspot-brush");
  const brush = d3.brush().extent([[left, top], [right, bottom]]).on("end", event => {
    if (!event.sourceEvent) return;
    const bounds = event.selection;
    if (!bounds) {
      select([]);
      return;
    }
    const [[x0, y0], [x1, y1]] = bounds;
    select(hotspots.filter(h => {
      const px = x(h.pca.pc1), py = y(h.pca.pc2);
      return x0 <= px && px <= x1 && y0 <= py && py <= y1;
    }).map(h => h.id));
    brushLayer.call(brush.move, null);
  });
  brushLayer.call(brush);

  const grouped = d3.group(hotspots, cluster);
  const buttons = legend.selectAll("button").data(d3.range(k)).join("button")
    .attr("type", "button")
    .attr("title", c => data.cluster_names[k][c]?.name ?? null)
    .attr("aria-pressed", "false")
    .property("disabled", c => !grouped.has(c))
    .on("click", function (_, c) {
      select(this.getAttribute("aria-pressed") === "true" ? [] : grouped.get(c).map(h => h.id));
    });
  buttons.each(function (c) {
    const button = d3.select(this);
    button.selectAll("*").remove();
    button.append("svg").attr("viewBox", "0 0 20 20").attr("aria-hidden", "true")
      .append("path").attr("transform", "translate(10,10)")
      .attr("d", d3.symbol(shapes[c], 70)()).attr("fill", colors[c]);
    button.append("span").text("Cluster " + (c + 1) + " (" + (grouped.get(c)?.length ?? 0) + ")");
  });

  return {
    highlight(ids) {
      points.attr("aria-pressed", h => ids.has(h.id));
      points.filter(h => ids.has(h.id)).raise();
      buttons.attr("aria-pressed", c => grouped.has(c) && grouped.get(c).every(h => ids.has(h.id)));
    },
    hover(id) {
      points.classed("is-hovered", h => h.id === id);
      if (id !== null) points.filter(h => h.id === id).raise();
    }
  };
}
