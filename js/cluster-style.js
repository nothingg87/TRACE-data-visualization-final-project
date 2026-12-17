const colors = ["#0072b2", "#d55e00", "#008762", "#a34d8c", "#87612e", "#56606a"];
const shapes = [d3.symbolCircle, d3.symbolSquare, d3.symbolTriangle, d3.symbolDiamond, d3.symbolCross, d3.symbolStar];

export const clusterColor = cluster => colors[cluster];
export const clusterShape = cluster => shapes[cluster];

export function drawClusterLegend(legend, names, hotspots, k, select) {
  const groups = d3.group(hotspots, h => h.clusters[k]);
  const buttons = legend.selectAll("button").data(d3.range(k)).join(enter => {
    const button = enter.append("button").attr("type", "button");
    button.append("svg").attr("viewBox", "0 0 20 20").attr("aria-hidden", "true")
      .append("path").attr("transform", "translate(10,10)");
    button.append("span");
    return button;
  });
  buttons.attr("title", c => names[c]?.name ?? null)
    .property("disabled", c => !groups.has(c))
    .on("click", function (_, c) {
      select(this.getAttribute("aria-pressed") === "true" ? [] : groups.get(c).map(h => h.id));
    });
  buttons.select("path").attr("d", c => d3.symbol(clusterShape(c), 70)()).attr("fill", clusterColor);
  // buttons.select("span").text(c => "Cluster " + (c + 1) + " (" + (groups.get(c)?.length ?? 0) + ")");
  buttons.select("span").text(c => (names[c]?.name ?? null) + " (" + (groups.get(c)?.length ?? 0) + ")");

  return ids => buttons.attr("aria-pressed", c => groups.has(c) && groups.get(c).every(h => ids.has(h.id)));
}
