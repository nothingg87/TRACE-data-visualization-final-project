import { inMonthRange, weekdayHour } from "./time-navigation.js";
import { STYLE_CONFIG } from "./configs.js";

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hourLabel = hour => String(hour).padStart(2, "0");
const formatCount = d3.format(",d");
const selectedDays = filter => filter?.days ?? (filter?.day === undefined ? [] : [filter.day]);
const selectedHours = filter => filter?.hours ?? (filter?.hour === undefined ? [] : [filter.hour]);

function filterParts(filter) {
  if (!filter) return [];
  if (filter.parts) return filter.parts;
  return [{ days: selectedDays(filter), hours: selectedHours(filter) }];
}

export function toggleTimeSelection(current, selection) {
  const selected = new Set(current ? d3.range(168).filter(bin => matchesTime(bin, current)) : []);
  for (const bin of d3.range(168)) {
    if (!matchesTime(bin, selection)) continue;
    if (selected.has(bin)) selected.delete(bin);
    else selected.add(bin);
  }
  return selected.size ? { bins: Array.from(selected).sort((a, b) => a - b) } : null;
}

export function timeLabel(filter) {
  const daySelection = d3.range(7).filter(day =>
    d3.range(24).some(hour => matchesTime(day * 24 + hour, filter))
  );
  const hourSelection = d3.range(24).filter(hour =>
    d3.range(7).some(day => matchesTime(day * 24 + hour, filter))
  );
  const dayLabel = daySelection.length === 7 ? "All days" :
    daySelection.length === 1 ? days[daySelection[0]] :
      daySelection.length + " days";
  const hoursLabel = hourSelection.length === 24 ? "" :
    hourSelection.length === 1 ? hourLabel(hourSelection[0]) + ":00" :
      hourSelection.length + " hours";
  return [dayLabel, hoursLabel].filter(Boolean).join(" · ");
}

export function matchesTime(bin, filter) {
  if (!filter) return true;
  if (Array.isArray(filter.bins)) return filter.bins.includes(bin);
  const day = Math.floor(bin / 24);
  const hour = bin % 24;
  return filterParts(filter).some(part =>
    (!part.days.length || part.days.includes(day)) &&
    (!part.hours.length || part.hours.includes(hour))
  );
}

export function createHeatmap(grid, onFilter) {
  const { width, height, plot, xPadding, yPadding, cellRadius } = STYLE_CONFIG.heatmap;
  const x = d3.scaleBand().domain(d3.range(24)).range([plot.left, width - plot.right]).padding(xPadding);
  const y = d3.scaleBand().domain(d3.range(7)).range([plot.top, height - plot.bottom]).padding(yPadding);
  const svg = grid.append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("preserveAspectRatio", "none")
    .attr("role", "group")
    .attr("aria-label", "Accident counts by weekday and hour");
  const tooltip = grid.append("div")
    .attr("class", "heatmap-tooltip")
    .attr("role", "tooltip")
    .attr("aria-hidden", "true");

  const cells = d3.cross(d3.range(7), d3.range(24), (day, hour) => ({ day, hour }))
    .map(({ day, hour }) => ({ day, hour, bin: day * 24 + hour }));
  const cellMarks = svg.append("g").attr("class", "heat-cells")
    .selectAll("rect").data(cells).join("rect")
    .attr("class", "heat-cell")
    .attr("x", d => x(d.hour))
    .attr("y", d => y(d.day))
    .attr("width", x.bandwidth())
    .attr("height", y.bandwidth())
    .attr("rx", cellRadius)
    .attr("role", "button")
    .attr("tabindex", 0)
    .on("keydown", (event, d) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onFilter({ days: [d.day], hours: [d.hour] });
      }
    });

  const hourLabels = svg.append("g").attr("class", "heat-labels")
    .selectAll("text").data(d3.range(24)).join("text")
    .attr("class", hour => "hour-label" + (hour % 2 ? " is-odd" : ""))
    .attr("x", hour => x(hour) + x.bandwidth() / 2)
    .attr("y", 17)
    .attr("role", "button")
    .attr("tabindex", 0)
    .attr("text-anchor", "middle")
    .text(hourLabel)
    .attr("aria-label", hour => `Select hour ${hourLabel(hour)}:00; drag across labels to select a range`);

  const dayLabels = svg.append("g").attr("class", "heat-labels")
    .selectAll("text").data(d3.range(7)).join("text")
    .attr("class", "day-label")
    .attr("x", 48)
    .attr("y", day => y(day) + y.bandwidth() / 2)
    .attr("dy", "0.35em")
    .attr("text-anchor", "end")
    .attr("role", "button")
    .attr("tabindex", 0)
    .text(day => days[day].slice(0, 3))
    .attr("aria-label", day => `Select ${days[day]}; drag across labels to select a range`);

  function fitLabelAspect() {
    const bounds = svg.node().getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const scaleY = (bounds.width / width) / (bounds.height / height);
    hourLabels.attr("transform", `translate(0 17) scale(1 ${scaleY}) translate(0 -17)`);
    dayLabels.attr("transform", day => {
      const labelY = y(day) + y.bandwidth() / 2;
      return `translate(0 ${labelY}) scale(1 ${scaleY}) translate(0 ${-labelY})`;
    });
  }
  fitLabelAspect();
  new ResizeObserver(fitLabelAspect).observe(svg.node());

  function showTooltip(event, d) {
    const description = timeLabel({ days: [d.day], hours: [d.hour] }) +
      " · Accidents: " + formatCount(d.count);
    tooltip.text(description).attr("aria-hidden", "false").style("display", "block");
    const element = tooltip.node();
    const inset = STYLE_CONFIG.tooltip.viewportInset;
    const offset = STYLE_CONFIG.tooltip.cursorOffset;
    const left = Math.max(inset, Math.min(event.clientX + offset, window.innerWidth - element.offsetWidth - inset));
    const top = Math.max(inset, Math.min(event.clientY + offset, window.innerHeight - element.offsetHeight - inset));
    tooltip.style("left", left + "px").style("top", top + "px");
  }

  function hideTooltip() {
    tooltip.attr("aria-hidden", "true").style("display", "none");
  }

  function paint(filter) {
    const selectedBins = new Set(filter
      ? cells.filter(cell => matchesTime(cell.bin, filter)).map(cell => cell.bin)
      : []);
    cellMarks
      .attr("aria-pressed", d => selectedBins.has(d.bin))
      .classed("is-muted", d => filter !== null && !selectedBins.has(d.bin));
    dayLabels
      .attr("aria-pressed", day => cells.some(cell => cell.day === day && selectedBins.has(cell.bin)))
      .classed("is-muted", day => filter !== null &&
        !cells.some(cell => cell.day === day && selectedBins.has(cell.bin)));
    hourLabels
      .attr("aria-pressed", hour => cells.some(cell => cell.hour === hour && selectedBins.has(cell.bin)))
      .classed("is-muted", hour => filter !== null &&
        !cells.some(cell => cell.hour === hour && selectedBins.has(cell.bin)));
  }

  function filterForSelection(selection) {
    const [[left, top], [right, bottom]] = selection;
    const selected = cells.filter(d =>
      x(d.hour) < right && x(d.hour) + x.bandwidth() > left &&
      y(d.day) < bottom && y(d.day) + y.bandwidth() > top
    );
    const daysInSelection = Array.from(new Set(selected.map(d => d.day)));
    const hoursInSelection = Array.from(new Set(selected.map(d => d.hour)));
    return daysInSelection.length && hoursInSelection.length
      ? { days: daysInSelection, hours: hoursInSelection }
      : null;
  }

  function filterAtPoint([px, py]) {
    const day = d3.range(7).find(value => py >= y(value) && py <= y(value) + y.bandwidth());
    const hour = d3.range(24).find(value => px >= x(value) && px <= x(value) + x.bandwidth());
    return day === undefined || hour === undefined ? null : { days: [day], hours: [hour] };
  }

  function filterForDrag(axis, selection) {
    return axis === "days" ? { days: selection } : { hours: selection };
  }

  // Hover highlight: one outline that glides between cells. It sits above the
  // cells but below the brush overlay and ignores pointer events, so it never
  // interferes with clicking or drag-selecting.
  const hoverLayer = svg.append("g").attr("class", "heat-hover").attr("pointer-events", "none");
  const hoverMark = hoverLayer.append("rect")
    .attr("class", "heat-hover-mark")
    .attr("x", 0).attr("y", 0)
    .attr("width", x.bandwidth())
    .attr("height", y.bandwidth())
    .attr("rx", cellRadius);
  let hoveredBin = null;

  function setHover(cell) {
    const bin = cell ? cell.bin : null;
    if (bin === hoveredBin) return;
    const wasVisible = hoveredBin !== null;
    hoveredBin = bin;
    cellMarks.classed("is-hovered", d => d.bin === bin);
    dayLabels.classed("is-hovered", day => cell !== null && cell.day === day);
    hourLabels.classed("is-hovered", hour => cell !== null && cell.hour === hour);
    if (!cell) {
      hoverMark.classed("is-visible", false);
      return;
    }
    // Jump straight to the first cell when appearing; glide between cells after that.
    hoverMark.classed("no-slide", !wasVisible)
      .style("transform", `translate(${x(cell.hour)}px, ${y(cell.day)}px)`);
    if (!wasVisible) hoverMark.node().getBoundingClientRect();
    hoverMark.classed("no-slide", false).classed("is-visible", true);
  }

  // Nearest cell while the pointer is inside the grid, so the highlight does
  // not flicker off in the small gaps between cells.
  const gridLeft = x(0), gridRight = x(23) + x.bandwidth();
  const gridTop = y(0), gridBottom = y(6) + y.bandwidth();
  function cellNearPoint([px, py]) {
    if (px < gridLeft || px > gridRight || py < gridTop || py > gridBottom) return null;
    const hour = Math.max(0, Math.min(23, Math.floor((px - gridLeft) / x.step())));
    const day = Math.max(0, Math.min(6, Math.floor((py - gridTop) / y.step())));
    return cells[day * 24 + hour];
  }

  svg.on("pointermove.tooltip", event => {
    const point = d3.pointer(event, svg.node());
    const cell = cellNearPoint(point);
    if (!cell) {
      hideTooltip();
      setHover(null);
      return;
    }
    setHover(cell);
    showTooltip(event, cell);
  }).on("pointerleave.tooltip", () => {
    hideTooltip();
    setHover(null);
  });

  let brushMoved = false, brushStartPoint, brushAdditive = false;
  let activeFilter = null;

  function installLabelDrag(labels, axis) {
    let start, selection, additive = false;
    labels.call(d3.drag()
      .container(svg.node())
      .on("start", (event, value) => {
        event.sourceEvent.preventDefault();
        start = value;
        additive = event.sourceEvent.shiftKey;
        selection = [value];
        labels.filter(label => label === value).classed("is-dragging", true);
      })
      .on("drag", event => {
        const value = axis === "days"
          ? d3.range(7).find(day => event.y >= y(day) && event.y <= y(day) + y.bandwidth())
          : d3.range(24).find(hour => event.x >= x(hour) && event.x <= x(hour) + x.bandwidth());
        if (value === undefined) return;
        const low = Math.min(start, value), high = Math.max(start, value);
        selection = d3.range(low, high + 1);
        const preview = filterForDrag(axis, selection);
        paint(additive ? toggleTimeSelection(activeFilter, preview) : preview);
      })
      .on("end", () => {
        labels.classed("is-dragging", false);
        onFilter(filterForDrag(axis, selection), { additive });
      }));
  }

  installLabelDrag(hourLabels, "hours");
  installLabelDrag(dayLabels, "days");

  for (const labels of [hourLabels, dayLabels]) {
    labels.on("keydown", (event, value) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      const axis = d3.select(event.currentTarget).classed("hour-label") ? "hours" : "days";
      onFilter(axis === "days" ? { days: [value] } : { hours: [value] }, { additive: event.shiftKey });
    });
  }

  const brushLayer = svg.append("g").attr("class", "heat-brush");
  const brush = d3.brush()
    .keyModifiers(false)
    .extent([[x(0), y(0)], [x(23) + x.bandwidth(), y(6) + y.bandwidth()]])
    .on("start", event => {
      brushMoved = false;
      if (!event.sourceEvent) return;
      brushStartPoint = d3.pointer(event.sourceEvent, svg.node());
      brushAdditive = event.sourceEvent.shiftKey;
    })
    .on("brush", event => {
      if (!event.sourceEvent || !event.selection) return;
      const point = d3.pointer(event.sourceEvent, svg.node());
      if (Math.abs(point[0] - brushStartPoint[0]) > 1 || Math.abs(point[1] - brushStartPoint[1]) > 1) {
        brushMoved = true;
      }
      const filter = filterForSelection(event.selection);
      if (filter) paint(brushAdditive ? toggleTimeSelection(activeFilter, filter) : filter);
    })
    .on("end", event => {
      if (!event.sourceEvent) return;
      if (!brushMoved) {
        const filter = filterAtPoint(d3.pointer(event.sourceEvent, svg.node()));
        brushLayer.call(brush.move, null);
        if (filter) onFilter(filter, { additive: brushAdditive });
        return;
      }
      const filter = event.selection && filterForSelection(event.selection);
      brushLayer.call(brush.move, null);
      if (filter) onFilter(filter, { additive: brushAdditive });
    });
  brushLayer.call(brush);

  return (hotspots, temporal, filter, monthRange) => {
    const counts = new Array(168).fill(0);
    for (const hotspot of hotspots) {
      for (const [slot, count] of temporal[hotspot.id]) {
        if (inMonthRange(slot, monthRange)) counts[weekdayHour(slot)] += count;
      }
    }
    const color = d3.scaleSequential([0, d3.max(counts) || 1], d3[STYLE_CONFIG.heatmap.quantitativeColor]);
    cellMarks.each(function (d) { d.count = counts[d.bin]; })
      .attr("fill", d => d.count ? color(d.count) : null)
      .classed("is-empty", d => !d.count)
      .attr("aria-label", d => `${timeLabel({ days: [d.day], hours: [d.hour] })} · Accidents: ${formatCount(d.count)}`);
    activeFilter = filter;
    paint(filter);
  };
}
