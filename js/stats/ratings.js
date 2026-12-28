import { popup } from "../components/dialog.js";
import { comparisonPair, comparisonGroup, comparisonSummary, comparisonPoints, signedDifference } from "./score-comparison.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { appState, ui } from "../core/state.js";
import { cachedScore, requestScore, scorePath } from "../services/scores.js";
import { statBars, statGrid, statMetrics, statNote, statPanel, statPct, tl } from "./charts.js";

function statCompare(rated) {
  const linked = rated.filter((e) => e.tmdb > 0),
    pairs = [],
    pending = [];
  for (const e of linked) {
    const v = cachedScore(scorePath(e));
    if (!v) pending.push(e);
    else {
      const pair = comparisonPair(e, v);
      if (pair) pairs.push(pair);
    }
  }
  let h = statNote(
    pairs.length +
      " of " +
      rated.length +
      " rated titles compared. Both scores use a 10-point scale. Only linked titles with public votes count.",
  );
  if (!appState.config.tmdb.trim())
    h += statNote("Add your TMDB key in Settings to load public ratings.");
  else if (pending.length)
    h +=
      '<button class="btn sm" id="compare-load">Load ' +
      pending.length +
      ' missing scores</button><span id="compare-progress" role="status"></span>';
  if (pairs.length) {
    const mean = (k) => (pairs.reduce((s, p) => s + p[k], 0) / pairs.length).toFixed(1);
    h += statMetrics([
      ["Your average", mean("mine"), "Out of 10", 3],
      ["TMDB average", mean("pub"), "Same titles", 2],
      [
        "Within one point",
        statPct(pairs.filter((p) => Math.abs(p.diff) <= 1).length, pairs.length),
        "Of compared titles",
        0,
      ],
    ]);
    const side = (sign) =>
      pairs
        .filter((p) => p.diff * sign > 0)
        .sort((a, b) => sign * (b.diff - a.diff))
        .slice(0, 5)
        .map(
          ({ e, pub, mine, diff }) =>
            '<button class="stat-pair" data-detail="' +
            esc(e.id) +
            '">' +
            (e.po ? '<img loading="lazy" alt="" src="' + IMG + "w92" + e.po + '">' : "") +
            "<span><b>" +
            esc(e.title) +
            "</b><small>You " +
            mine +
            " · TMDB " +
            pub.toFixed(1) +
            '</small></span><strong style="color:' +
            (sign > 0 ? "var(--tv)" : "#ff968e") +
            '">' +
            (sign > 0 ? "+" : "") +
            diff.toFixed(1) +
            "</strong></button>",
        )
        .join("") || statNote("No titles in this group.");
    h += comparisonChart(pairs);
    h += statGrid(statPanel("You rated higher", side(1)) + statPanel("You rated lower", side(-1)));
  }
  return statPanel("You vs TMDB", h, true);
}

function comparisonChart(pairs) {
  const counts = comparisonSummary(pairs);
  const legend = [["higher", "Rated higher"], ["equal", "Same score"], ["lower", "Rated lower"]]
    .map(([key, label]) =>
      '<div class="comparison-key ' + key + '"><span><i aria-hidden="true"></i>' + label +
      '</span><strong>' + statPct(counts[key], pairs.length) + '</strong><small>' +
      counts[key] + (counts[key] === 1 ? " title" : " titles") + '</small></div>').join("");
  const ticks = [0, 2, 4, 6, 8, 10];
  const dots = comparisonPoints(pairs).map(({ entries, pub, mine, diff }) => {
    const shared = entries.length > 1;
    const score = "You " + mine.toFixed(1) + "/10 · TMDB " + pub.toFixed(1) + "/10 · Difference " + signedDifference(diff);
    const names = entries.slice(0, 2).map(e => e.title).join(", ") +
      (entries.length > 2 ? " +" + (entries.length - 2) + " more" : "");
    const label = (shared ? entries.length + " titles: " : "") + names + " · " + score;
    return '<button type="button" class="comparison-point ' + comparisonGroup(diff) + (shared ? " shared" : "") +
      '" title="' + esc(label) + '" aria-label="' + esc(label + (shared ? ". Select to see all titles." : ". Open title.")) + '"' +
      (shared ? ' data-comparison-ids="' + esc(JSON.stringify(entries.map(e => e.id))) + '" data-comparison-score="' + esc(score) + '"' :
        ' data-detail="' + esc(entries[0].id) + '"') +
      ' style="left:' + (pub * 10) + '%;bottom:' + (mine * 10) + '%"></button>';
  }).join("");
  return '<section class="comparison-chart"><h3>How your scores compare</h3>' +
    statNote("Your ratings are converted to /10. The dashed line marks equal ratings; dots above it are titles you rated higher, and dots below it are titles you rated lower.") +
    '<div class="comparison-keys">' + legend + '</div>' +
    '<div class="comparison-frame" role="group" aria-label="Your ratings compared with TMDB from zero to ten">' +
    '<span class="comparison-y-label">Your rating /10</span><div class="stat-plot">' +
    '<svg class="comparison-diagonal" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
    '<path d="M0 100 L100 0" vector-effect="non-scaling-stroke"/></svg>' +
    dots + '</div>' +
    '<div class="comparison-y-ticks" aria-hidden="true">' + ticks.map(v => '<span style="bottom:' + v * 10 + '%">' + v + '</span>').join("") + '</div>' +
    '<div class="comparison-x-ticks" aria-hidden="true">' + ticks.map(v => '<span style="left:' + v * 10 + '%">' + v + '</span>').join("") + '</div>' +
    '<span class="comparison-x-label">TMDB rating /10</span></div>' +
    '<div class="comparison-caption"><span><i aria-hidden="true"></i> Equal ratings</span><span>Hover for scores; select to view titles. Ringed dots contain multiple titles.</span></div></section>';
}

function bindCompare(rated) {
  const entries = new Map(rated.map(e => [e.id, e]));
  for (const point of document.querySelectorAll("#stats [data-comparison-ids]")) {
    point.onclick = () => {
      const rows = JSON.parse(point.dataset.comparisonIds).map(id => entries.get(id)).filter(Boolean);
      popup(rows.length + " titles with these ratings",
        statNote(esc(point.dataset.comparisonScore)) + rows.map(e =>
          '<button type="button" class="tool-row" data-open-entry="' + esc(e.id) + '">' +
          (e.po ? '<img class="tiny" loading="lazy" alt="" src="' + IMG + "w92" + e.po + '">' : "") +
          '<span>' + esc(e.title) + '<small>' + esc(e.year || "") + '</small></span></button>').join(""));
    };
  }
  const btn = $("#compare-load");
  if (!btn) return;
  btn.onclick = async () => {
    const queue = rated.filter((e) => e.tmdb && !cachedScore(scorePath(e)));
    const progress = $("#compare-progress");
    let done = 0,
      fail = 0;
    btn.disabled = true;
    async function worker() {
      while (btn.isConnected && ui.view === "stats" && queue.length && fail < 3) {
        const e = queue.shift(),
          v = await requestScore(scorePath(e), btn);
        if (!v) fail++;
        progress.textContent = " " + ++done + " checked";
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    if (btn.isConnected && ui.view === "stats") {
      btn.closest(".panel").outerHTML = statCompare(rated);
      if (fail && $("#compare-progress"))
        $("#compare-progress").textContent = " Some scores could not be loaded. Try again later.";
      bindCompare(rated);
    }
  };
}

function statRatings({ rated, u }) {
  if (!rated.length) return statNote("Rate a title to see your ratings breakdown.");
  const bins = Array(10).fill(0);
  rated.forEach((e) => bins[Math.round(e.rating * 2) - 1]++);
  const low = [...rated].sort((a, b) => a.rating - b.rating)[0];
  return (
    statMetrics([
      [
        "Most common",
        (bins.indexOf(Math.max(...bins)) + 1) / 2 + " ★",
        Math.max(...bins) + " titles",
        3,
      ],
      ["Five stars", statPct(bins[9], rated.length), bins[9] + " titles", 1],
      [
        "Four stars or more",
        statPct(
          bins.slice(7).reduce((a, b) => a + b),
          rated.length,
        ),
        "Of rated titles",
        2,
      ],
      ["Unrated", u.length - rated.length, "Of " + u.length + " titles", 0],
    ]) +
    statGrid(
      statPanel(
        "Rating distribution",
        '<div class="stat-bins">' +
          statBars(
            bins,
            bins.map((v, i) => String((i + 1) / 2)),
            (i) => 'data-fx="rating" data-fv="' + (i + 1) / 2 + '"',
          ) +
          '</div><p class="hint">Lowest rated · ' +
          tl(low) +
          " · " +
          low.rating +
          "★</p>",
        true,
      ) + statCompare(rated),
    )
  );
}

export { bindCompare, statRatings };
