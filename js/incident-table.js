import { inMonthRange, weekdayHour } from "./time-navigation.js";
import { matchesTime } from "./time-heatmap.js";
import { loadRecordIndex } from "./record-index.js";

export function createIncidentTable(panel) {
  const summary = panel.querySelector(".incident-status");
  const table = panel.querySelector("table");
  const body = d3.select(table.tBodies[0]);
  const pages = panel.querySelector(".incident-pages");
  const previous = pages.querySelector(".incident-previous");
  const next = pages.querySelector(".incident-next");
  const label = pages.querySelector(".incident-page");
  const pageSize = 25;
  let records;
  let context;
  let token = 0;
  let page = 0;
  let results = [];

  function drawPage() {
    const pageCount = Math.ceil(results.length / pageSize);
    const start = page * pageSize;
    const entries = results.slice(start, start + pageSize);
    body.selectAll("tr").data(entries).join("tr")
      .selectAll("td").data(entry => entry).join("td").text(value => value);
    table.hidden = !entries.length;
    pages.hidden = pageCount < 2;
    previous.disabled = page === 0;
    next.disabled = page + 1 >= pageCount;
    label.textContent = "Page " + (page + 1) + " of " + pageCount;
  }

  async function load() {
    const version = ++token;
    results = [];
    page = 0;
    drawPage();
    if (!panel.open || !context?.ids.size) return;
    const { ids, radius, monthRange, hourFilter, hotspots, nameOf } = context;
    summary.textContent = "Loading incident records…";

    try {
      records ??= d3.json("./data/incident_records.json").catch(error => {
        records = undefined;
        throw error;
      });
      const [data, index] = await Promise.all([records, loadRecordIndex(radius)]);
      if (version !== token) return;
      for (const id of ids) {
        const name = nameOf(hotspots.get(id));
        for (const rowIndex of index[id]) {
          const [date, time, slot, category, type, deaths, injuries] = data.records[rowIndex];
          if (inMonthRange(slot, monthRange) && (!hourFilter || matchesTime(weekdayHour(slot), hourFilter))) {
            results.push({ rowIndex, cells: [date, time, name, category, data.types[type] || "Unspecified", deaths, injuries] });
          }
        }
      }
      results.sort((a, b) => a.rowIndex - b.rowIndex);
      results = results.map(result => result.cells);
      summary.textContent = results.length ?
        results.length.toLocaleString("en-US") + " incident records · Taipei local time" :
        "No incident records match the current filters.";
      drawPage();
    } catch {
      if (version === token) summary.textContent = "Unable to load incident records.";
    }
  }

  panel.addEventListener("toggle", load);
  previous.addEventListener("click", () => { page--; drawPage(); });
  next.addEventListener("click", () => { page++; drawPage(); });

  return function update(nextContext) {
    context = nextContext;
    panel.hidden = !context?.ids.size;
    if (panel.hidden) panel.open = false;
    load();
  };
}
