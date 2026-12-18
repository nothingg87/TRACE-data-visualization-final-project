import { drawClusterLegend } from "./cluster-style.js";
import { drawMap } from "./hotspot-map.js";
import { createRanking, scoreHotspots } from "./ranking.js";
import { drawTimeNavigation, inMonthRange, rangeLabel, weekdayHour } from "./time-navigation.js";
import { createIncidentTable } from "./incident-table.js";
import { drawPca } from "./pca.js";
import { createProfileComparison } from "./profile-comparison.js";
import { createHeatmap, matchesTime, timeLabel, toggleTimeSelection } from "./time-heatmap.js";
import { STYLE_CONFIG } from "./configs.js";
import { basemapEnabled, setBasemapEnabled } from "./basemap.js";

function positionHintTooltip(trigger) {
  if (!trigger.classList.contains("is-tooltip-visible")) return;
  const tooltip = trigger.querySelector(".hint-text");
  if (!tooltip) return;

  const triggerRect = trigger.getBoundingClientRect();
  const tooltipRect = tooltip.getBoundingClientRect();
  const { viewportInset: margin, cursorOffset: gap } = STYLE_CONFIG.tooltip;
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = document.documentElement.clientHeight;
  const left = Math.max(margin, Math.min(
    triggerRect.left + (triggerRect.width - tooltipRect.width) / 2,
    viewportWidth - margin - tooltipRect.width
  ));
  const roomBelow = viewportHeight - margin - triggerRect.bottom - gap;
  const roomAbove = triggerRect.top - gap - margin;
  let top;

  if (tooltipRect.height <= roomBelow) {
    top = triggerRect.bottom + gap;
  } else if (tooltipRect.height <= roomAbove) {
    top = triggerRect.top - gap - tooltipRect.height;
  } else if (roomBelow >= roomAbove) {
    top = triggerRect.bottom + gap;
  } else {
    top = triggerRect.top - gap - tooltipRect.height;
  }

  top = Math.max(margin, Math.min(top, viewportHeight - margin - tooltipRect.height));
  tooltip.style.left = left + "px";
  tooltip.style.top = top + "px";
}

function hintTriggerFromEvent(event) {
  return event.target instanceof Element ? event.target.closest(".hint-trigger") : null;
}

function isWithinHint(trigger, target) {
  return target instanceof Node && trigger.contains(target);
}

function showHintTooltip(trigger) {
  trigger.classList.add("is-tooltip-visible");
  positionHintTooltip(trigger);
}

function hideHintTooltip(trigger) {
  if (trigger.matches(":hover, :focus-within")) return;
  trigger.classList.remove("is-tooltip-visible");
}

document.addEventListener("pointerover", event => {
  const trigger = hintTriggerFromEvent(event);
  if (trigger && !isWithinHint(trigger, event.relatedTarget)) showHintTooltip(trigger);
});
document.addEventListener("pointerout", event => {
  const trigger = hintTriggerFromEvent(event);
  if (trigger && !isWithinHint(trigger, event.relatedTarget)) hideHintTooltip(trigger);
});
document.addEventListener("focusin", event => {
  const trigger = hintTriggerFromEvent(event);
  if (trigger) showHintTooltip(trigger);
});
document.addEventListener("focusout", event => {
  const trigger = hintTriggerFromEvent(event);
  if (trigger && !isWithinHint(trigger, event.relatedTarget)) hideHintTooltip(trigger);
});

function repositionVisibleTooltips() {
  document.querySelectorAll(".hint-trigger.is-tooltip-visible").forEach(positionHintTooltip);
}

window.addEventListener("resize", repositionVisibleTooltips);
window.addEventListener("scroll", repositionVisibleTooltips, true);

const radiusGroup = document.querySelector("#radius-group");
const minimum = document.querySelector("#minimum");
const minimumOutput = document.querySelector("#minimum-value");
const mapColorControl = document.querySelector(".map-color-control");
const minimumCbi = document.querySelector("#minimum-cbi");
const minimumCbiOutput = document.querySelector("#minimum-cbi-value");
const status = document.querySelector("#status");
const detailBadge = document.querySelector("#det-selected-badge");
const detailHotspotCount = document.querySelector("#det-hotspot-count");
const detailTotalCount = document.querySelector("#det-total-count");
const detailDeaths = document.querySelector("#det-deaths");
const detailInjuries = document.querySelector("#det-injuries");
const detailSelection = document.querySelector("#det-selection");
const detailSelectionTitle = document.querySelector("#det-selection-title");
const detailSelectedAccidents = document.querySelector("#det-selected-accidents");
const detailSelectedDeaths = document.querySelector("#det-selected-deaths");
const detailSelectedInjuries = document.querySelector("#det-selected-injuries");
const detailTargetInfo = document.querySelector("#det-target-info");
// On narrow screens start with the Details panel folded so it does not cover the map.
const detailsPanel = document.querySelector(".details-panel");
if (detailsPanel && document.querySelector(".map-frame")?.clientWidth < 520) detailsPanel.open = false;
const updateIncidents = createIncidentTable(document.querySelector("#incident-details"));
const clearSelection = document.querySelector("#clear-selection");
const svg = d3.select("#map");
const pcaSvg = d3.select("#pca");
const legend = d3.select("#pca-legend");
const mapLegend = d3.select("#map-cluster-legend");
const clusterCountGroup = document.querySelector("#cluster-count-group");
const events = d3.dispatch("select", "hover", "peers");
const ranking = createRanking(d3.select(".ranking-panel"), toggleSelection, hover,
  (ids, comparison, active, animate) => events.call("peers", null, ids, comparison, active, animate));
events.on("hover.ranking", ranking.hover);
const updateProfile = createProfileComparison(d3.select(".profile-panel"));

function buttonGroupValue(group) {
  return group.querySelector('button[aria-pressed="true"]').value;
}

function setButtonGroupValue(group, value) {
  group.querySelectorAll("button").forEach(button => {
    button.setAttribute("aria-pressed", String(button.value === value));
  });
}

function mapColorValue() {
  return mapColorControl.querySelector('input[name="map-color"]:checked').value;
}

function updateRangeOutput(input, output, digits = 0) {
  output.value = input.valueAsNumber.toFixed(digits);
}

function hover(id) {
  events.call("hover", null, id);
}
const state = { selectedHotspotIds: new Set(), timeFilter: null, monthRange: null };
let selectedDistrictId = "";
let renderedDistrictId = "";
let updateTimeline;

function setMonthRange(range) {
  state.monthRange = range;
  updateTimeline?.(range);
  render();
}
const clearTime = document.querySelector("#clear-time");
const timeStatus = document.querySelector("#time-status");
const updateHeatmap = createHeatmap(d3.select("#heatmap"), (filter, { additive = false } = {}) => {
  const previous = state.timeFilter;
  if (additive) {
    setTimeFilter(toggleTimeSelection(previous, filter));
    return;
  }
  setTimeFilter(previous && JSON.stringify(previous) === JSON.stringify(filter) ? null : filter);
});
clearTime.addEventListener("click", () => setTimeFilter(null));

function setTimeFilter(filter) {
  state.timeFilter = filter;
  clearTime.disabled = filter === null;
  render();
}

function inTimeWindow(hotspot) {
  const rows = current.temporal[hotspot.id].filter(([slot]) =>
    inMonthRange(slot, state.monthRange) &&
    (!state.timeFilter || matchesTime(weekdayHour(slot), state.timeFilter))
  );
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
  if (!current || !minimum.validity.valid || !minimumCbi.validity.valid) return;
  const selectedDistrict = current.districts.features.find(d => d.properties.id === selectedDistrictId);
  const previousDistrict = current.districts.features.find(d => d.properties.id === renderedDistrictId);
  const regional = selectedDistrict ? current.hotspots.filter(h =>
    d3.geoContains(selectedDistrict, [h.centroid_lng, h.centroid_lat])
  ) : current.hotspots;
  const eligible = regional.filter(h => h.accident_count >= minimum.valueAsNumber);
  const inWindow = state.timeFilter || state.monthRange ? eligible.map(inTimeWindow).filter(h => h.accident_count > 0) : eligible;
  // Apply CBI filtering after normalization so changing the cutoff cannot change the scores.
  const visible = scoreHotspots(inWindow).filter(h => h.cbi >= minimumCbi.valueAsNumber);
  const nameOf = h => current.placeNames.get(h.q + "_" + h.r) || h.id;
  const districtOf = h => current.districts.features.find(d =>
    d3.geoContains(d, [h.centroid_lng, h.centroid_lat])
  )?.properties.name_en.replace(/ District$/, "").replace(/ Dist\.$/, "") || "";
  events.on("select.ranking", ids => ranking.render(visible, ids, nameOf, districtOf));
  const eligibleById = new Map(eligible.map(h => [h.id, h]));
  events.on("select.time", ids => {
    const scope = ids.size ? Array.from(ids, id => eligibleById.get(id)) :
      minimumCbi.valueAsNumber > 0 ? visible : eligible;
    updateHeatmap(scope, current.temporal, state.timeFilter, state.monthRange);
    const filterLabel = state.timeFilter ? timeLabel(state.timeFilter) : "All times";
    timeStatus.textContent = filterLabel + " · " +
      (ids.size ? "Selected hotspots" : "Hotspots matching map filters");
  });
  events.on("peers.profile", (_, peerId) => updateProfile({
    city: current.hotspots,
    radius: buttonGroupValue(radiusGroup),
    monthRange: state.monthRange,
    hourFilter: state.timeFilter,
    district: selectedDistrict ? regional : null,
    districtName: selectedDistrict?.properties.name_en,
    selected: Array.from(state.selectedHotspotIds, id => eligibleById.get(id)),
    peer: peerId ? eligibleById.get(peerId) : null,
    nameOf
  }));
  const byId = new Map(visible.map(h => [h.id, h]));
  svg.selectAll("*").remove();
  const k = Number(buttonGroupValue(clusterCountGroup));
  const colorMode = mapColorValue();
  const clusterMode = colorMode === "cluster";
  mapLegend.property("hidden", !clusterMode);
  document.querySelector(".count-legend").hidden = clusterMode;
  const highlightMapLegend = clusterMode ?
    drawClusterLegend(mapLegend, current.data.cluster_names[k], visible, k, select) : null;
  const map = drawMap(
    svg, current.districts, visible, toggleSelection, selectedDistrict, previousDistrict, chooseDistrict, select, hover,
    colorMode, k, h => nameOf(h), current.data.cluster_names[k], beginBoxSelection, endBoxSelection
  );
  renderedDistrictId = selectedDistrict?.properties.id ?? "";
  const pca = drawPca(pcaSvg, legend, current.data, visible, k, toggleSelection, select, hover,
    beginBoxSelection, endBoxSelection);
  events.on("select.map", map.highlight).on("select.pca", pca.highlight)
    .on("select.mapLegend", highlightMapLegend);
  events.on("hover.map", map.hover).on("hover.pca", pca.hover);
  events.on("peers.map", map.peers).on("peers.pca", pca.peers);
  events.on("select.detail", ids => {
    updateIncidents({
      ids, radius: buttonGroupValue(radiusGroup), hotspots: byId, nameOf,
      monthRange: state.monthRange, hourFilter: state.timeFilter
    });
    const selected = Array.from(ids, id => byId.get(id)).filter(Boolean);
    const metricsFor = hotspots => ({
      accidents: d3.sum(hotspots, h => h.accident_count),
      deaths: d3.sum(hotspots, h => h.profile.death_count),
      injuries: d3.sum(hotspots, h => h.profile.injure_count)
    });
    const visibleMetrics = metricsFor(visible);
    const districtName = selectedDistrict?.properties.name_en
      .replace(/ District$/, "").replace(/ Dist\.$/, "");
    detailBadge.textContent = districtName ? districtName + " District" : "Taipei City";
    detailHotspotCount.textContent = visible.length.toLocaleString("en-US");
    detailTotalCount.textContent = visibleMetrics.accidents.toLocaleString("en-US");
    detailDeaths.textContent = visibleMetrics.deaths.toLocaleString("en-US");
    detailInjuries.textContent = visibleMetrics.injuries.toLocaleString("en-US");
    detailSelection.hidden = selected.length === 0;
    if (selected.length) {
      const selectedMetrics = metricsFor(selected);
      detailSelectionTitle.textContent = selected.length === 1
        ? nameOf(selected[0])
        : selected.length.toLocaleString("en-US") + " selected hotspots";
      detailSelectedAccidents.textContent = selectedMetrics.accidents.toLocaleString("en-US");
      detailSelectedDeaths.textContent = selectedMetrics.deaths.toLocaleString("en-US");
      detailSelectedInjuries.textContent = selectedMetrics.injuries.toLocaleString("en-US");
    }
    detailTargetInfo.textContent = selectedDistrict
      ? "▲ Click the district again to clear the filter."
      : "";
  });
  select(Array.from(state.selectedHotspotIds).filter(id => byId.has(id)));
  const cbiMode = colorMode === "cbi";
  document.querySelector("#legend-label").textContent = cbiMode ? "Estimated CBI" : "Accident count";
  document.querySelector(".count-gradient").classList.toggle("cbi-gradient", cbiMode);
  document.querySelector("#legend-max").textContent = cbiMode ? "2" :
    (d3.max(visible, h => h.accident_count) ?? 0).toLocaleString("en-US");
  status.textContent = visible.length.toLocaleString("en-US") + " of " +
    regional.length.toLocaleString("en-US") + " Hotspots";
}

async function loadRadius() {
  const version = ++request;
  const meters = buttonGroupValue(radiusGroup);
  events.on("select.time", null).on("select.ranking", null);
  events.on("peers.profile", null).on("peers.map", null).on("peers.pca", null);
  ranking.render([], new Set(), h => h.id);
  updateProfile({});
  current = null;
  updateIncidents(null);
  events.on("select.detail", null);
  select([]);
  updateHeatmap([], {}, state.timeFilter);
  timeStatus.textContent = "Loading accident counts…";
  svg.selectAll("*").remove();
  pcaSvg.selectAll("*").remove();
  legend.selectAll("*").remove();
  mapLegend.selectAll("*").remove();
  detailBadge.textContent = "Taipei City";
  detailHotspotCount.textContent = "—";
  detailTotalCount.textContent = "—";
  detailDeaths.textContent = "—";
  detailInjuries.textContent = "—";
  detailSelection.hidden = true;
  detailTargetInfo.textContent = "Loading accident statistics…";
  document.querySelector("#legend-max").textContent = "—";
  status.textContent = "Loading map…";
  try {
    const [topology, data, names, temporal, monthlyCounts] = await Promise.all([
      d3.json("./geo/hex_" + meters + ".json"),
      d3.json("./data/hotspots_" + meters + ".json"),
      d3.csv("./data/hex_grid_names_" + meters + ".csv"),
      d3.json("./data/temporal_" + meters + ".json"),
      updateTimeline ? null : d3.json("./data/monthly.json")
    ]);
    if (version !== request) return;
    const districts = topojson.feature(topology, topology.objects.map);
    const placeNames = new Map(names.map(row => [row.id, row.name_en.trim()]));
    current = { districts, data, hotspots: data.hotspots, placeNames, temporal };
    if (!updateTimeline) updateTimeline = drawTimeNavigation(d3.select(".month-panel"), monthlyCounts, setMonthRange);
    updateTimeline(state.monthRange);
    render();
  } catch (error) {
    if (version === request) {
      status.textContent = "Unable to load the map: " + error.message;
      timeStatus.textContent = "Accident counts unavailable.";
      if (!updateTimeline) document.querySelector(".month-range").textContent = "Monthly counts unavailable.";
      document.querySelector(".profile-summary").textContent = "Profiles unavailable.";
    }
  }
}

function chooseDistrict(id) {
  selectedDistrictId = selectedDistrictId === id ? "" : id;
  render();
}

function setBoxSelectActive(enabled) {
  svg.classed("box-select-active", enabled);
  pcaSvg.classed("box-select-active", enabled);
  if (enabled) hover(null);
}

let boxSelectionInProgress = false;
let shiftReleasePending = false;

window.addEventListener("keydown", event => {
  if (event.key === "Shift" && !event.repeat) setBoxSelectActive(true);
});
window.addEventListener("keyup", event => {
  if (event.key !== "Shift") return;
  if (boxSelectionInProgress) shiftReleasePending = true;
  else setBoxSelectActive(false);
});
window.addEventListener("blur", () => {
  boxSelectionInProgress = false;
  shiftReleasePending = false;
  setBoxSelectActive(false);
});

function beginBoxSelection() {
  boxSelectionInProgress = true;
  svg.classed("box-selection-in-progress", true);
  pcaSvg.classed("box-selection-in-progress", true);
}

function endBoxSelection(sourceEvent) {
  boxSelectionInProgress = false;
  svg.classed("box-selection-in-progress", false);
  pcaSvg.classed("box-selection-in-progress", false);
  if (shiftReleasePending || sourceEvent?.shiftKey === false) {
    shiftReleasePending = false;
    setBoxSelectActive(false);
  }
}

clearSelection.addEventListener("click", () => select([]));

document.querySelector("#reset").addEventListener("click", () => {
  const reload = buttonGroupValue(radiusGroup) !== "250" || !current;
  setButtonGroupValue(radiusGroup, "250");
  minimum.value = "50";
  updateRangeOutput(minimum, minimumOutput);
  minimumCbi.value = "0";
  updateRangeOutput(minimumCbi, minimumCbiOutput, 1);
  mapColorControl.querySelector('input[value="count"]').checked = true;
  state.monthRange = null;
  updateTimeline?.(null);
  ranking.reset();
  selectedDistrictId = "";
  setButtonGroupValue(clusterCountGroup, "4");
  select([]);
  setBoxSelectActive(false);
  if (reload) {
    state.timeFilter = null;
    clearTime.disabled = true;
    loadRadius();
  } else {
    setTimeFilter(null);
  }
});

radiusGroup.addEventListener("click", event => {
  const button = event.target instanceof Element ? event.target.closest("button[value]") : null;
  if (!button || buttonGroupValue(radiusGroup) === button.value) return;
  setButtonGroupValue(radiusGroup, button.value);
  loadRadius();
});
clusterCountGroup.addEventListener("click", event => {
  const button = event.target instanceof Element ? event.target.closest("button[value]") : null;
  if (!button || buttonGroupValue(clusterCountGroup) === button.value) return;
  setButtonGroupValue(clusterCountGroup, button.value);
  render();
});
// Sliders: the number updates at once, the views redraw at most every ~150 ms
// while dragging and once more when the slider stops, so dragging stays smooth.
let sliderTimer = null;
let lastSliderRender = 0;
function renderSoon() {
  clearTimeout(sliderTimer);
  const now = performance.now();
  if (now - lastSliderRender > 150) {
    lastSliderRender = now;
    render();
    return;
  }
  sliderTimer = setTimeout(() => {
    lastSliderRender = performance.now();
    render();
  }, 120);
}
minimum.addEventListener("input", () => {
  updateRangeOutput(minimum, minimumOutput);
  renderSoon();
});
minimumCbi.addEventListener("input", () => {
  updateRangeOutput(minimumCbi, minimumCbiOutput, 1);
  renderSoon();
});
const basemapToggle = document.querySelector("#basemap-toggle");
if (basemapToggle) {
  basemapToggle.checked = basemapEnabled();
  basemapToggle.addEventListener("change", () => setBasemapEnabled(basemapToggle.checked));
}
mapColorControl.addEventListener("change", event => {
  if (event.target.name === "map-color") render();
});
loadRadius();
