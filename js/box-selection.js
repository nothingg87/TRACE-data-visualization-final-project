export function drawBoxSelection(svg, layer, extent, { onStart, onDrag, onEnd }) {
  const [[x0, y0], [x1, y1]] = extent;
  const selection = layer.append("rect")
    .attr("class", "selection")
    .attr("pointer-events", "none")
    .style("display", "none");
  const overlay = layer.append("rect")
    .attr("class", "overlay")
    .attr("fill", "transparent")
    .attr("pointer-events", "all")
    .attr("x", x0)
    .attr("y", y0)
    .attr("width", x1 - x0)
    .attr("height", y1 - y0);
  let origin;
  let bounds;

  const drag = d3.drag()
    .container(() => svg.node())
    .filter(event => !event.ctrlKey && !event.button)
    .on("start", event => {
      origin = [event.x, event.y];
      bounds = [origin, origin];
      selection.style("display", null);
      onStart();
    })
    .on("drag", event => {
      if (!origin) return;
      bounds = [
        [Math.min(origin[0], event.x), Math.min(origin[1], event.y)],
        [Math.max(origin[0], event.x), Math.max(origin[1], event.y)]
      ];
      selection
        .attr("x", bounds[0][0])
        .attr("y", bounds[0][1])
        .attr("width", bounds[1][0] - bounds[0][0])
        .attr("height", bounds[1][1] - bounds[0][1]);
      onDrag(bounds);
    })
    .on("end", event => {
      if (!bounds) return;
      onEnd(bounds, event.sourceEvent);
      origin = null;
      bounds = null;
      selection.style("display", "none");
    });

  overlay.call(drag);
}
