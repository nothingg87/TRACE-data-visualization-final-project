const firstYear = 2018;
const slotsPerMonth = 7 * 24;
const monthName = index => new Intl.DateTimeFormat("en-US", {
  month: "short", year: "numeric", timeZone: "UTC"
}).format(new Date(Date.UTC(firstYear, index, 1)));

export const monthIndex = slot => Math.floor(slot / slotsPerMonth);
export const weekdayHour = slot => slot % slotsPerMonth;
export const inMonthRange = (slot, range) =>
  !range || (range[0] <= monthIndex(slot) && monthIndex(slot) <= range[1]);

export function rangeLabel(range) {
  if (!range) return "All months · 2018–2025";
  const [start, end] = range;
  return start === end ? monthName(start) : monthName(start) + " – " + monthName(end);
}

export function drawTimeNavigation(root, monthlyCounts, onFilter) {
  const status = root.select(".month-range");
  const tooltip = root.select(".month-tooltip");
  const svg = root.select("svg");
  const width = 640;
  const height = 55;
  const monthWidth = width / monthlyCounts.length;
  const y = d3.scaleLinear([0, d3.max(monthlyCounts) || 1], [height, 2]);
  const indexAt = x => Math.max(0, Math.min(monthlyCounts.length - 1, Math.floor(x / monthWidth)));
  svg.selectAll("*").remove();
  const bars = svg.append("g").selectAll("rect").data(monthlyCounts).join("rect")
    .attr("x", (_, i) => i * monthWidth)
    .attr("y", y)
    .attr("width", monthWidth - 1)
    .attr("height", n => height - y(n))
    .attr("rx", 1);
  const layer = svg.append("g");
  const brush = d3.brushX().extent([[0, 0], [width, height]])
    .on("end", event => {
      if (!event.sourceEvent) return;
      if (!event.selection) {
        onFilter(null);
        return;
      }
      const [left, right] = event.selection;
      onFilter([indexAt(left), Math.max(indexAt(left), indexAt(right - 0.001))]);
    });
  layer.call(brush);
  svg.on("pointermove", event => {
    const index = indexAt(d3.pointer(event, svg.node())[0]);
    const element = tooltip.node();
    tooltip.text(monthName(index) + " · " + monthlyCounts[index].toLocaleString("en-US") + " accidents")
      .attr("aria-hidden", "false")
      .style("display", "block");
    const left = Math.max(8, Math.min(event.clientX + 12, window.innerWidth - element.offsetWidth - 8));
    const top = Math.max(8, Math.min(event.clientY + 12, window.innerHeight - element.offsetHeight - 8));
    tooltip.style("left", left + "px").style("top", top + "px");
  }).on("pointerleave", () => {
    tooltip.attr("aria-hidden", "true").style("display", "none");
  });

  const years = root.select(".month-years").selectAll("button").data(d3.range(8)).join("button")
    .attr("type", "button")
    .text(i => firstYear + i)
    .on("click", function (_, i) {
      onFilter(this.getAttribute("aria-pressed") === "true" ? null : [i * 12, i * 12 + 11]);
    });
  const clear = root.select("#clear-months").on("click", () => onFilter(null));

  return range => {
    status.text(rangeLabel(range));
    bars.classed("muted-month", (_, i) => range && (i < range[0] || i > range[1]));
    layer.call(brush.move, range ? [range[0] * monthWidth, (range[1] + 1) * monthWidth] : null);
    years.attr("aria-pressed", i => !!range && range[0] === i * 12 && range[1] === i * 12 + 11);
    clear.property("disabled", !range);
  };
}
