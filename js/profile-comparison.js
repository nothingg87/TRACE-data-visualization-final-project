import { loadRecordIndex } from "./record-index.js";
import { inMonthRange, rangeLabel, weekdayHour } from "./time-navigation.js";
import { matchesTime, timeLabel } from "./time-heatmap.js";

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
  const rows = root.select(".profile-rows");

  function paint({ city, district, districtName, selected, peer, nameOf }, counts) {
    if (!city) {
      summary.text("Loading profiles…");
      rows.selectAll("*").remove();
      return;
    }
    const reference = profileShares(city, counts);
    const local = district ? profileShares(district, counts) : null;
    const subject = selected.length ? profileShares(selected, counts) : local ?? reference;
    const candidate = peer ? profileShares([peer], counts) : null;
    summary.text(peer ? "A: " + nameOf(selected[0]) + " · B: " + nameOf(peer) : selected.length ? selected.length + " selected hotspot" + (selected.length === 1 ? "" : "s") :
      districtName ?? "Taipei citywide profile");

    const data = features.map(([label], i) => ({
      label, value: subject[i], city: reference[i], district: selected.length ? local?.[i] : null, peer: candidate?.[i]
    }));
    const items = rows.selectAll(".profile-row").data(data, d => d.label).join(enter => {
      const item = enter.append("div").attr("class", "profile-row");
      const text = item.append("div").attr("class", "profile-values");
      text.append("strong");
      text.append("span").attr("class", "profile-numbers");
      const track = item.append("div").attr("class", "profile-track").attr("aria-hidden", "true");
      track.append("span").attr("class", "profile-bar");
      track.append("span").attr("class", "city-marker");
      track.append("span").attr("class", "district-marker");
      item.append("div").attr("class", "profile-peer-track").attr("aria-hidden", "true")
        .append("span").attr("class", "profile-peer-bar");
      return item;
    });
    items.select("strong").text(d => d.label);
    items.select(".profile-numbers").text(d => {
      if (d.value === null) return "No data";
      if (d.peer != null) {
        const gap = d.value - d.peer;
        return "A " + percent(d.value) + " · B " + percent(d.peer) + " · A − B " +
          (gap < 0 ? "−" : "+") + Math.abs(gap).toFixed(1) + " pp · City " + percent(d.city);
      }
      const delta = d.value - d.city;
      const comparison = (delta >= 0 ? "+" : "−") + Math.abs(delta).toFixed(1) + " pp";
      const localValue = d.district == null ? "" : " · District " + percent(d.district);
      return percent(d.value) + " · City " + percent(d.city) + " (" + comparison + ")" + localValue;
    });
    items.select(".profile-peer-track").attr("hidden", d => d.peer == null ? "" : null);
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
