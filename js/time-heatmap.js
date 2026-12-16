import { inMonthRange, weekdayHour } from "./time-navigation.js";

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hourLabel = hour => String(hour).padStart(2, "0");
const formatCount = d3.format(",d");

export function timeLabel({ day, hour }) {
  const dayLabel = day === undefined ? "All days" : days[day];
  return hour === undefined ? dayLabel : dayLabel + " · " + hourLabel(hour) + ":00";
}

export function matchesTime(bin, filter) {
  return (filter.day === undefined || Math.floor(bin / 24) === filter.day) &&
    (filter.hour === undefined || bin % 24 === filter.hour);
}

export function createHeatmap(grid, onFilter) {
  grid.append("span").text("Day / Hour");
  const hourButtons = grid.selectAll(".hour-label").data(d3.range(24)).join("button")
    .attr("class", "hour-label").attr("type", "button")
    .attr("aria-label", hour => timeLabel({ hour }))
    .text(hourLabel).on("click", (_, hour) => onFilter({ hour }));

  const cells = [];
  const dayButtons = days.map((name, day) => {
    const label = grid.append("button").attr("class", "day-label").attr("type", "button")
      .attr("aria-label", name).text(name.slice(0, 3)).on("click", () => onFilter({ day }));
    for (let hour = 0; hour < 24; hour++) {
      cells.push(grid.append("button").attr("type", "button").attr("class", "heat-cell")
        .on("click", () => onFilter({ day, hour })));
    }
    return label;
  });

  return (hotspots, temporal, filter, monthRange) => {
    const counts = new Array(168).fill(0);
    for (const hotspot of hotspots) {
      for (const [slot, count] of temporal[hotspot.id]) {
        if (inMonthRange(slot, monthRange)) counts[weekdayHour(slot)] += count;
      }
    }
    const color = d3.scaleSequential([0, d3.max(counts) || 1], d3.interpolateYlOrRd);
    for (const [bin, cell] of cells.entries()) {
      const day = Math.floor(bin / 24), hour = bin % 24;
      const description = timeLabel({ day, hour }) + " · Accidents: " + formatCount(counts[bin]);
      cell.attr("title", description).attr("aria-label", description)
        .attr("aria-pressed", filter !== null && matchesTime(bin, filter))
        .style("background-color", color(counts[bin]));
    }
    hourButtons.attr("aria-pressed", hour => filter?.hour === hour && filter.day === undefined);
    dayButtons.forEach((button, day) =>
      button.attr("aria-pressed", filter?.day === day && filter.hour === undefined));
  };
}
