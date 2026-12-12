import { drawMap } from "./hotspot-map.js";

const radius = document.querySelector("#radius");
const district = document.querySelector("#district");
const minimum = document.querySelector("#minimum");
const status = document.querySelector("#status");
const detail = document.querySelector("#detail");
const boxSelect = document.querySelector("#box-select");
const clearSelection = document.querySelector("#clear-selection");
const svg = d3.select("#map");
const events = d3.dispatch("select");
const state = { selectedHotspotIds: new Set() };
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
  const visible = regional.filter(h => h.accident_count >= minimum.valueAsNumber);
  const byId = new Map(visible.map(h => [h.id, h]));
  svg.selectAll("*").remove();
  events.on("select.map", drawMap(
    svg, current.districts, visible, toggleSelection, selectedDistrict, chooseDistrict, select
  ));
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
  status.textContent = visible.length.toLocaleString("en-US") + " of " +
    regional.length.toLocaleString("en-US") + " hotspots shown in " +
    (selectedDistrict?.properties.name_en ?? "Taipei") + " · Darker blue indicates more accidents.";
}

async function loadRadius() {
  const version = ++request;
  const meters = radius.value;
  current = null;
  select([]);
  svg.selectAll("*").remove();
  detail.textContent = "Select hotspots to see their accident totals.";
  status.textContent = "Loading map…";
  try {
    const [topology, data, names] = await Promise.all([
      d3.json("./geo/hex_" + meters + ".json"),
      d3.json("./data/hotspots_" + meters + ".json"),
      d3.csv("./data/hex_grid_names_" + meters + ".csv")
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
    current = { districts, hotspots: data.hotspots, placeNames };
    render();
  } catch (error) {
    if (version === request) status.textContent = "Unable to load the map: " + error.message;
  }
}

function chooseDistrict(id) {
  district.value = district.value === id ? "" : id;
  render();
}

boxSelect.addEventListener("click", () => {
  const enabled = boxSelect.getAttribute("aria-pressed") === "false";
  boxSelect.setAttribute("aria-pressed", enabled);
  svg.classed("box-select-active", enabled);
});
clearSelection.addEventListener("click", () => select([]));

district.addEventListener("change", render);
radius.addEventListener("change", loadRadius);
minimum.addEventListener("input", render);
minimum.addEventListener("change", () => {
  if (minimum.value && minimum.validity.valid) return;
  minimum.value = Math.max(1, Math.min(400, Math.round(minimum.valueAsNumber || 1)));
  render();
});
loadRadius();
