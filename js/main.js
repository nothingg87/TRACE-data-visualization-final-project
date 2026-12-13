import { drawMap } from "./hotspot-map.js";
import { drawPca } from "./pca.js";
import { createHeatmap, matchesTime, timeLabel } from "./time-heatmap.js";

const radius = document.querySelector("#radius");
const district = document.querySelector("#district");
const minimum = document.querySelector("#minimum");
const status = document.querySelector("#status");
const detail = document.querySelector("#detail");
const boxSelect = document.querySelector("#box-select");
const clearSelection = document.querySelector("#clear-selection");
const svg = d3.select("#map");
const pcaSvg = d3.select("#pca");
const legend = d3.select("#pca-legend");
const clusterCount = document.querySelector("#cluster-count");
const events = d3.dispatch("select", "hover");

function hover(id) {
  events.call("hover", null, id);
}
const state = { selectedHotspotIds: new Set(), timeFilter: null };
const clearTime = document.querySelector("#clear-time");
const timeStatus = document.querySelector("#time-status");
const updateHeatmap = createHeatmap(d3.select("#heatmap"), filter => {
  const previous = state.timeFilter;
  setTimeFilter(previous?.day === filter.day && previous?.hour === filter.hour ? null : filter);
});
clearTime.addEventListener("click", () => setTimeFilter(null));

function setTimeFilter(filter) {
  state.timeFilter = filter;
  clearTime.disabled = filter === null;
  render();
}

function inTimeWindow(hotspot) {
  const rows = current.temporal[hotspot.id].filter(([bin]) => matchesTime(bin, state.timeFilter));
  const sum = index => d3.sum(rows, row => row[index]);
  return {
    ...hotspot,
    accident_count: sum(1),
    profile: { ...hotspot.profile, death_count: sum(2), injure_count: sum(3) }
  };
}
let current;
let request = 0;

function select(ids) {
  state.selectedHotspotIds = new Set(ids);
  clearSelection.disabled = state.selectedHotspotIds.size === 0;
  events.call("select", null, state.selectedHotspotIds);
}

function toggleSelection(id) {
  select(state.selectedHotspotIds.has(id) ? [] : [id]);
}

function render() {
  if (!current || !minimum.value || !minimum.validity.valid) return;
  const selectedDistrict = current.districts.features.find(d => d.properties.id === district.value);
  const regional = selectedDistrict ? current.hotspots.filter(h =>
    d3.geoContains(selectedDistrict, [h.centroid_lng, h.centroid_lat])
  ) : current.hotspots;
  const eligible = regional.filter(h => h.accident_count >= minimum.valueAsNumber);
  const visible = state.timeFilter ? eligible.map(inTimeWindow).filter(h => h.accident_count > 0) : eligible;
  const eligibleById = new Map(eligible.map(h => [h.id, h]));
  events.on("select.time", ids => {
    const scope = ids.size ? Array.from(ids, id => eligibleById.get(id)) : eligible;
    updateHeatmap(scope, current.temporal, state.timeFilter);
    const filterLabel = state.timeFilter ? timeLabel(state.timeFilter) : "All times";
    timeStatus.textContent = filterLabel + " · " +
      (ids.size ? "Selected hotspots" : "Hotspots matching map filters") + " · Taipei local time";
  });
  const byId = new Map(visible.map(h => [h.id, h]));
  svg.selectAll("*").remove();
  pcaSvg.selectAll("*").remove();
  const map = drawMap(
    svg, current.districts, visible, toggleSelection, selectedDistrict, chooseDistrict, select, hover
  );
  const pca = drawPca(pcaSvg, legend, current.data, visible, Number(clusterCount.value), toggleSelection, select, hover);
  events.on("select.map", map.highlight).on("select.pca", pca.highlight);
  events.on("hover.map", map.hover).on("hover.pca", pca.hover);
  events.on("select.detail", ids => {
    const hotspots = Array.from(ids, id => byId.get(id));
    if (!hotspots.length) {
      detail.textContent = "Select hotspots to see their accident totals.";
      return;
    }

    const lines = [
      "Selected hotspots: " + hotspots.length.toLocaleString("en-US"),
      "Accidents: " + d3.sum(hotspots, h => h.accident_count).toLocaleString("en-US"),
      "Deaths: " + d3.sum(hotspots, h => h.profile.death_count).toLocaleString("en-US"),
      "Injuries: " + d3.sum(hotspots, h => h.profile.injure_count).toLocaleString("en-US")
    ];
    if (hotspots.length === 1) {
      const hotspot = hotspots[0];
      // Naming tables are keyed by axial coordinates within the current radius.
      const name = current.placeNames.get(hotspot.q + "_" + hotspot.r);
      lines.unshift("Location: " + (name || "English name unavailable"), hotspot.id);
    }
    detail.textContent = lines.join("\n");
  });
  select(Array.from(state.selectedHotspotIds).filter(id => byId.has(id)));
  document.querySelector("#legend-max").textContent = (d3.max(visible, h => h.accident_count) ?? 0).toLocaleString("en-US");
  status.textContent = visible.length.toLocaleString("en-US") + " of " +
    regional.length.toLocaleString("en-US") + " hotspots shown in " +
    (selectedDistrict?.properties.name_en ?? "Taipei") + "";
}

async function loadRadius() {
  const version = ++request;
  const meters = radius.value;
  events.on("select.time", null);
  current = null;
  select([]);
  updateHeatmap([], {}, state.timeFilter);
  timeStatus.textContent = "Loading accident counts…";
  svg.selectAll("*").remove();
  pcaSvg.selectAll("*").remove();
  legend.selectAll("*").remove();
  detail.textContent = "Select hotspots to see their accident totals.";
  document.querySelector("#legend-max").textContent = "—";
  status.textContent = "Loading map…";
  try {
    const [topology, data, names, temporal] = await Promise.all([
      d3.json("./geo/hex_" + meters + ".json"),
      d3.json("./data/hotspots_" + meters + ".json"),
      d3.csv("./data/hex_grid_names_" + meters + ".csv"),
      d3.json("./data/temporal_" + meters + ".json")
    ]);
    if (version !== request) return;
    const districts = topojson.feature(topology, topology.objects.map);
    const previous = district.value;
    district.replaceChildren(new Option("All districts", ""));
    for (const feature of districts.features) {
      district.add(new Option(feature.properties.name_en, feature.properties.id));
    }
    district.value = previous;
    const placeNames = new Map(names.map(row => [row.id, row.name_en.trim()]));
    current = { districts, data, hotspots: data.hotspots, placeNames, temporal };
    render();
  } catch (error) {
    if (version === request) {
      status.textContent = "Unable to load the map: " + error.message;
      timeStatus.textContent = "Accident counts unavailable.";
    }
  }
}

function chooseDistrict(id) {
  district.value = district.value === id ? "" : id;
  render();
}

boxSelect.addEventListener("click", () => {
  const enabled = boxSelect.getAttribute("aria-pressed") === "false";
  boxSelect.setAttribute("aria-pressed", enabled);
  hover(null);
  svg.classed("box-select-active", enabled);
  pcaSvg.classed("box-select-active", enabled);
});
clearSelection.addEventListener("click", () => select([]));

document.querySelector("#reset").addEventListener("click", () => {
  const reload = radius.value !== "250" || !current;
  radius.value = "250";
  minimum.value = "200";
  district.value = "";
  clusterCount.value = "4";
  select([]);
  if (boxSelect.getAttribute("aria-pressed") === "true") boxSelect.click();
  if (reload) {
    state.timeFilter = null;
    clearTime.disabled = true;
    loadRadius();
  } else {
    setTimeFilter(null);
  }
});

district.addEventListener("change", render);
clusterCount.addEventListener("change", render);
radius.addEventListener("change", loadRadius);
minimum.addEventListener("input", render);
minimum.addEventListener("change", () => {
  if (minimum.value && minimum.validity.valid) return;
  minimum.value = Math.max(1, Math.min(400, Math.round(minimum.valueAsNumber || 1)));
  render();
});
loadRadius();
