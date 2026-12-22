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
    else if (v.vote_count !== 0 && v.vote_average > 0 && v.vote_average <= 10) {
      const pub = +v.vote_average.toFixed(1);
      pairs.push({ e, pub, mine: e.rating * 2, diff: +(e.rating * 2 - pub).toFixed(1) });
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
    h += statGrid(statPanel("You rated higher", side(1)) + statPanel("You rated lower", side(-1)));
    h +=
      "<h3>How your scores compare</h3>" +
      statNote(
        "TMDB runs left to right. Your score runs bottom to top. Dots above the diagonal are titles you rated higher.",
      ) +
      '<div class="stat-plot">' +
      pairs
        .map(({ e, pub, mine, diff }) => {
          const label = esc(e.title) + " · You " + mine + " / TMDB " + pub;
          return (
            '<button title="' +
            label +
            '" aria-label="' +
            label +
            '" data-detail="' +
            esc(e.id) +
            '" style="left:' +
            pub * 10 +
            "%;bottom:" +
            mine * 10 +
            "%;background:" +
            (diff > 0 ? "var(--tv)" : diff < 0 ? "#ff968e" : "var(--accent)") +
            '"></button>'
          );
        })
        .join("") +
      "<span>0</span><span>10</span><span>10</span></div>";
  }
  return statPanel("You vs TMDB", h, true);
}

function bindCompare(rated) {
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
