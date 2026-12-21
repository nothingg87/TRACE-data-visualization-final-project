const format = d3.format(".2f");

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

export function createRanking(root, select, hover, showPeers) {
  const mode = root.select("#rank-mode");
  const message = root.select(".ranking-message");
  const rows = root.select("#ranking-rows");
  const scoreHeading = root.select(".ranking-score-heading");
  const compareHeading = root.select(".ranking-compare-heading");
  const sortButtons = root.selectAll(".ranking-sort-group button");
  const findSimilar = d3.selectAll("#find-similar, #detail-similar");
  let metric = "cbi";
  let showSimilar = false;
  let comparison;
  let animateSimilar = false;
  let current = { hotspots: [], ids: new Set(), nameOf: h => h.id, districtOf: () => "" };

  function compare(key) {
    return (a, b) => d3.descending(a[key], b[key]) || d3.ascending(a.id, b.id);
  }

  function update() {
    const { hotspots, ids, nameOf, districtOf } = current;
    const byId = new Map(hotspots.map(h => [h.id, h]));
    const single = ids.size === 1 ? byId.get(ids.values().next().value) : null;
    findSimilar.property("disabled", !single);
    mode.select('button[value="similar"]').property("disabled", !single);
    if (!single) {
      showSimilar = false;
      mode.select('button[value="ranking"]').attr("aria-pressed", "true");
      mode.select('button[value="similar"]').attr("aria-pressed", "false");
      comparison = undefined;
    }

    const similar = mode.select('button[value="similar"]').attr("aria-pressed") === "true";
    findSimilar
      .attr("aria-pressed", String(showSimilar))
      .classed("is-active", showSimilar);
    mode.selectAll("button")
      .attr("aria-pressed", function () {
        return String(this.value === (similar ? "similar" : "ranking"));
      });

    const base = hotspots.slice().sort(compare("cbi"));
    const baseline = new Map(base.map((h, i) => [h.id, i + 1]));
    const ranked = metric === "cbi" ? base : hotspots.slice().sort(compare(metric));
    const similarCandidates = Object.entries(single?.nearest_neighbor_ids ?? {})
      .filter(([id]) => id !== single.id && byId.has(id))
      .sort((a, b) => a[1] - b[1])
      .slice(0, 5)
      .map(([id, distance]) => ({
        ...byId.get(id),
        distance
      }));
    const candidates = similar ? similarCandidates : ranked.slice(0, 15);
    const sortedRanks = new Map(ranked.map((h, i) => [h.id, i + 1]));
    const rankDifference = h => baseline.get(h.id) - sortedRanks.get(h.id);

    message.text(similar ? single ?
      nameOf(single) :
      "Select one hotspot to find similar hotspots." :
      (candidates.length ? "Top " + candidates.length + " visible hotspots." :
        "No hotspots match the current filters."));
    scoreHeading.select(".ranking-sort-group").property("hidden", similar);
    scoreHeading.select(".ranking-similarity-label").property("hidden", !similar);
    compareHeading.property("hidden", !similar);
    sortButtons.attr("aria-pressed", function () {
      return String(this.value === metric);
    });
    rows.selectAll(".rank-entry").data(candidates, h => h.id).join(enter => {
      const item = enter.append("tr").attr("class", "rank-entry");
      item.append("td").attr("class", "rank-number");
      const info = item.append("td").attr("class", "rank-info-cell");
      const button = info.append("button").attr("type", "button").attr("class", "rank-select");
      button.append("strong");
      const bar = button.append("span").attr("class", "rank-bar").attr("aria-hidden", "true");
      bar.append("span").attr("class", "rank-sri");
      bar.append("span").attr("class", "rank-ssi");
      button.append("span").attr("class", "rank-subtitle");
      const score = item.append("td").attr("class", "rank-score");
      const scoreLayout = score.append("span").attr("class", "rank-score-layout");
      scoreLayout.append("span").attr("class", "rank-score-value");
      scoreLayout.append("span").attr("class", "rank-change");
      const compareCell = item.append("td").attr("class", "rank-compare-cell");
      const compareButton = compareCell.append("button").attr("type", "button").attr("class", "rank-compare");
      compareButton.append("svg").attr("viewBox", "0 0 24 24").attr("aria-hidden", "true")
        .append("use").attr("href", "./assets/check.svg");
      compareButton.append("span").text("Compare");
      return item;
    });

    const entries = rows.selectAll(".rank-entry");
    entries
      .on("click", (event, h) => {
        if (event.target.closest(".rank-compare")) return;
        select(h.id);
      })
      .on("pointerenter", (_, h) => hover(h.id))
      .on("pointerleave", () => hover(null));
    entries.select(".rank-select")
      .attr("aria-pressed", h => ids.has(h.id))
      .on("focus", (_, h) => hover(h.id))
      .on("blur", () => hover(null));
    entries.select(".rank-number").text((_, i) => i + 1);
    entries.select(".rank-select strong").text(nameOf);
    entries.select(".rank-bar").property("hidden", similar);
    entries.select(".rank-sri").style("width", h => 50 * h.sri + "%");
    entries.select(".rank-ssi").style("width", h => 50 * h.ssi + "%");
    entries.select(".rank-subtitle")
      .property("hidden", !similar)
      .text(h => {
        if (!similar) return "";
        const district = districtOf(h);
        return district ? district + " District" : "Taipei City";
      });
    entries.select(".rank-score")
      .classed("rank-score-split", !similar && metric !== "cbi");
    entries.select(".rank-score-value")
      .text(h => format(similar ? h.distance : h.cbi))
      .attr("aria-label", h => similar ? "Profile distance" : "CBI");
    entries.select(".rank-change")
      .property("hidden", similar || metric === "cbi")
      .classed("rank-change-up", h => !similar && metric !== "cbi" && rankDifference(h) > 0)
      .classed("rank-change-down", h => !similar && metric !== "cbi" && rankDifference(h) < 0)
      .classed("rank-change-neutral", h => !similar && metric !== "cbi" && rankDifference(h) === 0)
      .text(h => {
        if (similar || metric === "cbi") return "";
        const change = rankDifference(h);
        return change > 0 ? "▲" + change : change < 0 ? "▼" + Math.abs(change) : "-";
      })
      .attr("aria-label", h => {
        if (similar || metric === "cbi") return "";
        const change = rankDifference(h);
        return change ? Math.abs(change) + " places " + (change > 0 ? "higher" : "lower") +
          " than its CBI rank" : "Same as CBI rank";
      });
    const peerIds = new Set(showSimilar ? similarCandidates.map(h => h.id) : []);
    if (!single || comparison?.anchor !== single.id || !peerIds.has(comparison.peer)) comparison = undefined;
    entries.select(".rank-compare-cell")
      .property("hidden", !similar);
    entries.select(".rank-compare")
      .attr("aria-label", h => "Compare with " + nameOf(h))
      .attr("aria-pressed", h => comparison?.peer === h.id)
      .on("click", (_, h) => {
        comparison = comparison?.peer === h.id ? undefined : { anchor: single.id, peer: h.id };
        update();
      });
    showPeers(peerIds, comparison?.peer, showSimilar, animateSimilar);
    animateSimilar = false;
  }

  mode.selectAll("button").on("click", function () {
    if (this.disabled) return;
    const selected = this.value;
    mode.selectAll("button").attr("aria-pressed", function () {
      return String(this.value === selected);
    });
    if (selected === "similar") {
      showSimilar = true;
      animateSimilar = true;
    } else {
      comparison = undefined;
      animateSimilar = false;
    }
    update();
  });
  sortButtons.on("click", function () {
    metric = this.value;
    update();
  });
  findSimilar.on("click", () => {
    showSimilar = !showSimilar;
    const selected = showSimilar ? "similar" : "ranking";
    mode.selectAll("button").attr("aria-pressed", function () {
      return String(this.value === selected);
    });
    if (!showSimilar) comparison = undefined;
    animateSimilar = showSimilar;
    update();
  });

  return {
    render(hotspots, ids, nameOf, districtOf) {
      current = { hotspots, ids, nameOf, districtOf };
      update();
    },
    hover(id) {
      rows.selectAll(".rank-entry").classed("rank-hovered", h => h.id === id);
    },
    reset() {
      mode.select('button[value="ranking"]').attr("aria-pressed", "true");
      mode.select('button[value="similar"]').attr("aria-pressed", "false");
      showSimilar = false;
      metric = "cbi";
      comparison = undefined;
      update();
    }
  };
}
