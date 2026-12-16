const format = d3.format(".3f");

export function scoreHotspots(hotspots) {
  const epdo = h => h.accident_count + 9.5 * h.profile.death_count + 3.5 * h.profile.injure_count;
  const maxCount = d3.max(hotspots, h => h.accident_count) || 1;
  const maxEpdo = d3.max(hotspots, epdo) || 1;
  return hotspots.map(h => {
    const sri = h.accident_count / maxCount;
    const ssi = epdo(h) / maxEpdo;
    return { ...h, sri, ssi, cbi: sri + ssi };
  });
}

export function createRanking(root, select, hover) {
  const metric = root.select("#rank-metric");
  const mode = root.select("#rank-mode");
  const message = root.select(".ranking-message");
  const rows = root.select("#ranking-rows");
  const findSimilar = d3.select("#find-similar");
  let current = { hotspots: [], ids: new Set(), nameOf: h => h.id };

  function compare(key) {
    return (a, b) => d3.descending(a[key], b[key]) || d3.ascending(a.id, b.id);
  }

  function update() {
    const { hotspots, ids, nameOf } = current;
    const byId = new Map(hotspots.map(h => [h.id, h]));
    const single = ids.size === 1 ? byId.get(ids.values().next().value) : null;
    findSimilar.property("disabled", !single);
    const similar = mode.property("value") === "similar";
    metric.property("disabled", similar);
    const key = metric.property("value");
    const base = hotspots.slice().sort(compare("cbi"));
    const baseline = new Map(base.map((h, i) => [h.id, i + 1]));
    const candidates = similar ? Object.entries(single?.nearest_neighbor_ids ?? {})
      .filter(([id]) => id !== single.id && byId.has(id))
      .sort((a, b) => a[1] - b[1])
      .slice(0, 5)
      .map(([id, distance]) => ({ ...byId.get(id), distance })) :
      (key === "cbi" ? base : hotspots.slice().sort(compare(key))).slice(0, 15);

    message.text(similar ? single ?
      (candidates.length ? "Closest visible matches to " + nameOf(single) + "." : "No precomputed neighbors match the current filters.") :
      "Select one hotspot to find similar hotspots." :
      (candidates.length ? "Top " + candidates.length + " visible hotspots." : "No hotspots match the current filters."));

    const entries = rows.selectAll(".rank-entry").data(candidates, h => h.id).join(enter => {
      const item = enter.append("li").attr("class", "rank-entry");
      const button = item.append("button").attr("type", "button");
      button.append("span").attr("class", "rank-number");
      const info = button.append("span").attr("class", "rank-info");
      info.append("strong");
      const bar = info.append("span").attr("class", "rank-bar").attr("aria-hidden", "true");
      bar.append("span").attr("class", "rank-sri");
      bar.append("span").attr("class", "rank-ssi");
      info.append("span").attr("class", "rank-components");
      button.append("span").attr("class", "rank-score");
      return item;
    });
    entries.select("button")
      .attr("aria-pressed", h => ids.has(h.id))
      .on("click", (_, h) => select(h.id))
      .on("pointerenter focus", (_, h) => hover(h.id))
      .on("pointerleave blur", () => hover(null));
    entries.select(".rank-number").text((_, i) => i + 1);
    entries.select("strong").text(nameOf);
    entries.select(".rank-bar").property("hidden", similar);
    entries.select(".rank-sri").style("width", h => 50 * h.sri + "%");
    entries.select(".rank-ssi").style("width", h => 50 * h.ssi + "%");
    entries.select(".rank-components").text((h, i) => {
      if (similar) return "Profile distance";
      const change = baseline.get(h.id) - i - 1;
      return "SRI " + format(h.sri) + " · SSI " + format(h.ssi) +
        (key === "cbi" ? "" : " · vs. CBI " + (change > 0 ? "+" : "") + change);
    });
    entries.select(".rank-score").text(h => format(similar ? h.distance : h[key]));
  }

  root.selectAll("#rank-mode, #rank-metric").on("change", update);
  findSimilar.on("click", () => {
    mode.property("value", "similar");
    update();
    mode.node().focus();
  });

  return {
    render(hotspots, ids, nameOf) {
      current = { hotspots, ids, nameOf };
      update();
    },
    hover(id) {
      rows.selectAll(".rank-entry").classed("rank-hovered", h => h.id === id);
    },
    reset() {
      mode.property("value", "ranking");
      metric.property("value", "cbi");
    }
  };
}
