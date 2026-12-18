import { loadRecordIndex } from "./record-index.js";
import { inMonthRange, rangeLabel, weekdayHour } from "./time-navigation.js";
import { matchesTime, timeLabel } from "./time-heatmap.js";
import { STYLE_CONFIG } from "./configs.js";

let flagsRequest;

function loadFlags() {
  flagsRequest ??= d3.json("./data/profile_flags.json").catch(error => {
    flagsRequest = undefined;
    throw error;
  });
  return flagsRequest;
}

async function filteredProfiles(radius, monthRange, hourFilter) {
  const [flags, index] = await Promise.all([loadFlags(), loadRecordIndex(radius)]);
  return new Map(Object.entries(index).map(([id, records]) => {
    const counts = new Array(features.length + 1).fill(0);
    for (const record of records) {
      // The low six bits mark the six features. The remaining bits hold the time slot.
      const packed = flags[record];
      const slot = packed >>> 6;
      if (!inMonthRange(slot, monthRange) || (hourFilter && !matchesTime(weekdayHour(slot), hourFilter))) continue;
      counts[0]++;
      for (let i = 0; i < features.length; i++) counts[i + 1] += (packed >>> i) & 1;
    }
    return [id, counts];
  }));
}

function partyCount(profile, ...types) {
  return d3.sum(Object.entries(profile.party_counts), ([key, count]) =>
    types.every(type => key.split("+").includes(type)) ? count : 0);
}

const features = [
  ["Intersection", p => p.junction_count],
  ["Nighttime", p => p.time_counts.night ?? 0],
  ["Older road user (65+)", p => p.elderly_count],
  ["Motorcycle & car", p => partyCount(p, "motorcycle", "car")],
  ["Person–vehicle crash", p => p.accident_type_counts.person_vehicle ?? 0],
  ["Slow vehicle involvement", p => partyCount(p, "slow_vehicle")]
];

function profileShares(hotspots, counts) {
  const total = d3.sum(hotspots, h => counts ? counts.get(h.id)[0] : h.accident_count);
  return features.map(([, count], i) => total ? 100 * d3.sum(hotspots,
    h => counts ? counts.get(h.id)[i + 1] : count(h.profile)) / total : null);
}

const percent = value => value.toFixed(1) + "%";

export function createProfileComparison(root) {
  const summary = root.select(".profile-summary");
  const comparisonLabels = root.select(".profile-comparison-labels");
  const rows = root.select(".profile-rows");
  const tooltip = root.append("div")
    .attr("id", "profile-bar-tooltip")
    .attr("class", "map-tooltip profile-tooltip")
    .attr("role", "tooltip")
    .attr("aria-hidden", "true");
  const tooltipTitle = tooltip.append("strong").attr("class", "profile-tooltip-title");
  const tooltipValueHeading = tooltip.append("div").attr("class", "profile-tooltip-values");
  const tooltipValueRows = tooltip.append("div").attr("class", "profile-tooltip-value-rows");
  const tooltipBaselineHeading = tooltip.append("div").attr("class", "profile-tooltip-baseline-title");
  const tooltipBaselineRows = tooltip.append("div").attr("class", "profile-tooltip-baselines");

  function positionTooltip(x, y) {
    const element = tooltip.node();
    const inset = STYLE_CONFIG.tooltip.viewportInset;
    const offset = STYLE_CONFIG.tooltip.cursorOffset;
    const left = Math.max(inset, Math.min(x + offset, window.innerWidth - element.offsetWidth - inset));
    const top = Math.max(inset, Math.min(y + offset, window.innerHeight - element.offsetHeight - inset));
    tooltip.style("left", left + "px").style("top", top + "px");
  }

  function signedDifference(value, baseline) {
    if (value == null || baseline == null) return "No data";
    const difference = value - baseline;
    return (difference < 0 ? "−" : "+") + Math.abs(difference).toFixed(1) + "pp";
  }

  function tooltipBaselines(d) {
    const baselines = [];
    if (d.selectedCount > 0 && d.district != null) {
      baselines.push({ name: d.districtName, value: d.district });
    }
    baselines.push({ name: "Taipei City", value: d.city });
    return baselines;
  }

  function tooltipDescription(d) {
    const comparing = d.peer != null;
    const valueRows = comparing ? [
      { text: "A: " + (d.value == null ? "No data" : percent(d.value)) },
      { text: "B: " + percent(d.peer) },
      { text: "A − B: " + signedDifference(d.value, d.peer) }
    ] : [];
    const baselines = d.selectedCount === 0 && d.district == null ? [] : tooltipBaselines(d);
    const baselineRows = baselines.map(baseline => ({
      text: baseline.name + ": " + (baseline.value == null ? "No data" : percent(baseline.value)) +
        (comparing
          ? " (A: " + signedDifference(d.value, baseline.value) +
            " / B: " + signedDifference(d.peer, baseline.value) + ")"
          : " (" + signedDifference(d.value, baseline.value) + ")")
    }));
    const value = comparing
      ? ["Value:", ...valueRows.map(row => row.text)]
      : ["Value: " + (d.value == null ? "No data" : percent(d.value))];
    return {
      comparing,
      value: value[0],
      valueRows,
      baselineRows,
      label: [
        d.label,
        ...value,
        ...(baselineRows.length ? ["Baseline:", ...baselineRows.map(row => row.text)] : [])
      ].join(". ")
    };
  }

  function showTooltip(event, d) {
    const description = tooltipDescription(d);
    tooltipTitle.text(d.label);
    tooltipValueHeading.text(description.value);
    tooltipValueRows.selectAll(".profile-tooltip-value-row")
      .data(description.valueRows)
      .join("div")
      .attr("class", "profile-tooltip-value-row")
      .text(row => row.text);
    tooltipBaselineHeading
      .text(description.baselineRows.length ? "Baseline:" : "")
      .style("display", description.baselineRows.length ? null : "none");
    tooltipBaselineRows.selectAll(".profile-tooltip-baseline")
      .data(description.baselineRows)
      .join("div")
      .attr("class", "profile-tooltip-baseline")
      .text(row => row.text);
    tooltip.attr("aria-label", description.label)
      .attr("aria-hidden", "false")
      .style("display", "block");
    if (event.type === "focus") {
      const bounds = event.currentTarget.getBoundingClientRect();
      positionTooltip(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    } else {
      positionTooltip(event.clientX, event.clientY);
    }
  }

  function hideTooltip() {
    tooltip.attr("aria-hidden", "true").style("display", "none");
  }

  function paint({ city, district, districtName, selected, peer, nameOf }, counts) {
    hideTooltip();
    if (!city) {
      summary.text("Loading profiles…");
      comparisonLabels.selectAll("*").remove();
      rows.selectAll("*").remove();
      return;
    }
    const reference = profileShares(city, counts);
    const local = district ? profileShares(district, counts) : null;
    const subject = selected.length ? profileShares(selected, counts) : local ?? reference;
    const candidate = peer ? profileShares([peer], counts) : null;
    const subjectName = selected.length ? selected.map(nameOf).join(", ") : districtName ?? "Taipei City";
    const districtLabel = districtName ? ` · <font class="text-muted fw-normal">${districtName}</font>` : "";
    summary.html(peer ? "Comparison" + districtLabel : selected.length ?
      selected.length + " Hotspot" + (selected.length === 1 ? "" : "s") + districtLabel :
      districtName ?? "Taipei City");

    const comparedHotspots = peer ? [
      { key: "A", name: nameOf(selected[0]) },
      { key: "B", name: nameOf(peer) }
    ] : [];
    comparisonLabels
      .attr("hidden", comparedHotspots.length === 0 ? "" : null)
      .selectAll(".profile-comparison-name")
      .data(comparedHotspots, d => d.key)
      .join(enter => {
        const name = enter.append("span").attr("class", "profile-comparison-name");
        name.append("span").attr("class", "profile-comparison-key").attr("aria-hidden", "true");
        name.append("span").attr("class", "profile-comparison-text");
        return name;
      })
      .attr("class", d => "profile-comparison-name profile-comparison-name--" + d.key.toLowerCase())
      .select(".profile-comparison-key")
      .text(d => d.key);
    comparisonLabels.selectAll(".profile-comparison-name .profile-comparison-text")
      .text((_, i) => comparedHotspots[i].name);

    const data = features.map(([label], i) => ({
      label, value: subject[i], city: reference[i], district: local?.[i], districtName,
      subjectName, peerName: peer ? nameOf(peer) : null, peer: candidate?.[i], selectedCount: selected.length
    }));
    const items = rows.selectAll(".profile-row").data(data, d => d.label).join(enter => {
      const item = enter.append("div").attr("class", "profile-row");
      const text = item.append("div").attr("class", "profile-values");
      text.append("strong");
      const numbers = text.append("span").attr("class", "profile-numbers");
      numbers.append("span").attr("class", "profile-value");
      numbers.append("span").attr("class", "profile-delta");
      const track = item.append("div").attr("class", "profile-track")
        .attr("role", "img").attr("tabindex", 0).attr("aria-describedby", "profile-bar-tooltip");
      track.append("span").attr("class", "profile-bar");
      track.append("span").attr("class", "city-marker");
      track.append("span").attr("class", "district-marker");
      item.append("div").attr("class", "profile-peer-track")
        .attr("role", "img").attr("tabindex", 0).attr("aria-describedby", "profile-bar-tooltip")
        .append("span").attr("class", "profile-peer-bar");
      return item;
    });
    items.select("strong").text(d => d.label);
    items.select(".profile-value")
      .text(d => d.value == null ? "No data" : percent(d.value));
    items.select(".profile-delta")
      .text(d => {
        if (d.value == null) return "";
        if (d.peer != null) return " (" + signedDifference(d.value, d.peer) + ")";
        if (d.selectedCount === 0 && d.district == null) return "";
        const baseline = d.selectedCount > 0 && d.district != null ? d.district : d.city;
        return " (" + signedDifference(d.value, baseline) + ")";
      })
      .classed("district-baseline", d => d.peer == null && d.selectedCount > 0 && d.district != null)
      .classed("city-baseline", d => d.peer == null && !(d.selectedCount > 0 && d.district != null))
      .classed("peer-baseline", d => d.peer != null);
    items.select(".profile-track")
      .attr("aria-label", d => tooltipDescription(d).label)
      .on("pointerenter focus", (event, d) => showTooltip(event, d))
      .on("pointermove", event => positionTooltip(event.clientX, event.clientY))
      .on("pointerleave blur", hideTooltip);
    items.select(".profile-peer-track").attr("hidden", d => d.peer == null ? "" : null);
    items.select(".profile-peer-track")
      .attr("aria-label", d => tooltipDescription(d).label)
      .on("pointerenter focus", (event, d) => showTooltip(event, d))
      .on("pointermove", event => positionTooltip(event.clientX, event.clientY))
      .on("pointerleave blur", hideTooltip);
    items.select(".profile-peer-bar").style("width", d => (d.peer ?? 0) + "%");
    items.select(".profile-bar").style("width", d => (d.value ?? 0) + "%");
    items.select(".city-marker").style("display", d => d.city == null ? "none" : null)
      .style("left", d => (d.city ?? 0) + "%");
    items.select(".district-marker").style("display", d => d.district == null ? "none" : null)
      .style("left", d => (d.district ?? 0) + "%");
  }

  let request = 0;
  let cached;
  const period = root.select(".profile-period");

  return async function update(context) {
    const version = ++request;
    const { city, radius, monthRange, hourFilter } = context;
    if (!city || (!monthRange && !hourFilter)) {
      period.text(city ? "Profiles use the full 2018–2025 period." : "");
      paint(context);
      return;
    }

    const key = JSON.stringify([radius, monthRange, hourFilter]);
    if (cached?.key !== key) {
      cached = { key, promise: filteredProfiles(radius, monthRange, hourFilter) };
      paint({});
    }
    const pending = cached;
    period.text(rangeLabel(monthRange) + " · " + (hourFilter ? timeLabel(hourFilter) : "All times") + " · Taipei local time");
    try {
      const counts = await pending.promise;
      if (version === request) paint(context, counts);
    } catch {
      if (cached === pending) cached = undefined;
      if (version === request) summary.text("Unable to load filtered profiles.");
    }
  };
}
