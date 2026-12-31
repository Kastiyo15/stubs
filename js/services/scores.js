import { popup, tool } from "../components/dialog.js";
import { $ } from "../core/dom.js";
import { diaryEntries, savedRows, watchedRows } from "../core/library.js";
import { ui, viewState } from "../core/state.js";
import { render } from "../core/navigation.js";
import { tmdb } from "./tmdb.js";
import { canLookUp, lookupHelp, lookupPause } from "./film-access.js";

// Fetch only nearby titles. Share pending requests across duplicate cards and detail sheets.
const scoreJobs = new Map(),
  scoreQueue = [],
  scoreTTL = 86400000;

let scoreBusy = 0;

function scorePath(e) {
  return (e.kind === "tv" ? "/tv/" : "/movie/") + e.tmdb;
}

function cachedScore(path) {
  try {
    const v = JSON.parse(localStorage.getItem("stubs:vote:" + path));
    if (v && Date.now() - v.time < scoreTTL && Number.isFinite(v.vote_average)) return v;
  } catch {}
}

function runScores() {
  while (scoreBusy < 3 && scoreQueue.length) {
    const job = scoreQueue.shift();
    if (!job.detail && !job.nodes.some((n) => n.isConnected && n.getClientRects().length)) {
      scoreJobs.delete(job.path);
      job.resolve(null);
      continue;
    }
    scoreBusy++;
    tmdb(job.path, {})
      .then((d) => {
        const v = { time: Date.now(), vote_average: d.vote_average, vote_count: d.vote_count };
        try {
          localStorage.setItem("stubs:vote:" + job.path, JSON.stringify(v));
        } catch {}
        job.resolve(v);
      })
      .catch(() => job.resolve(null))
      .finally(() => {
        scoreJobs.delete(job.path);
        scoreBusy--;
        runScores();
      });
  }
}

function requestScore(path, node) {
  const cached = node && cachedScore(path);
  if (cached) return Promise.resolve(cached);
  let job = scoreJobs.get(path);
  if (!job) {
    job = { path, nodes: [] };
    job.promise = new Promise((resolve) => (job.resolve = resolve));
    scoreJobs.set(path, job);
    scoreQueue.push(job);
  }
  if (node) job.nodes.push(node);
  else {
    job.detail = true;
    const i = scoreQueue.indexOf(job);
    if (i > 0) scoreQueue.unshift(scoreQueue.splice(i, 1)[0]);
  }
  runScores();
  return job.promise;
}

function tileScore(e) {
  if (!canLookUp() || !Number.isSafeInteger(e.tmdb) || e.tmdb <= 0) return "";
  return (
    '<span class="tile-score" data-score="' +
    scorePath(e) +
    '" aria-label="Loading TMDB rating">…</span>'
  );
}

async function fillScore(node) {
  const started = performance.now();
  const v = await requestScore(node.dataset.score, node);
  if (!node.isConnected) return;
  const score =
    v && v.vote_count !== 0 && v.vote_average > 0 && v.vote_average <= 10
      ? v.vote_average.toFixed(1)
      : "";
  node.textContent = score || "–";
  node.title = score ? "TMDB " + score + "/10" : v ? "Not yet rated on TMDB" : "TMDB unavailable";
  node.setAttribute("aria-label", node.title);
  if (performance.now() - started > 80) node.classList.add("score-ready");
}

const scoreObserver =
  typeof IntersectionObserver === "undefined"
    ? null
    : new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            if (entry.isIntersecting) {
              scoreObserver.unobserve(entry.target);
              fillScore(entry.target);
            }
        },
        { rootMargin: "180px" },
      );

function observeScores() {
  scoreObserver?.disconnect();
  document.querySelectorAll("#" + ui.view + " [data-score],#sheet.on [data-score],#tools[open] [data-score]").forEach((n) => {
    if (n.textContent !== "…") return;
    if (scoreObserver) scoreObserver.observe(n);
    else fillScore(n);
  });
}

async function showPublicScore(e, box, data) {
  if (!e.tmdb || !canLookUp()) return;
  try {
    const d = data || (await requestScore(scorePath(e)));
    if (!d) {
      box.textContent = "TMDB · Unavailable";
      return;
    }
    const score = d.vote_average;
    if (!Number.isFinite(score) || score <= 0 || score > 10 || d.vote_count === 0) {
      box.textContent = "TMDB · Not yet rated";
      return;
    }
    const value = document.createElement("strong");
    value.textContent = score.toFixed(1) + "/10";
    box.replaceChildren("TMDB ", value);
    if (d.vote_count) box.title = Number(d.vote_count).toLocaleString("en-GB") + " votes";
  } catch {
    box.textContent = "TMDB · Unavailable";
  }
}

async function loadScores() {
  const origin = ui.view;
  const rows = origin === "watch" ? savedRows() : origin === "lists" && viewState.smartDetail ? viewState.smartDetail.pool || [] : origin === "diary" ? diaryEntries() : watchedRows();
  const paths = [...new Set(rows.filter(e => Number.isSafeInteger(e.tmdb) && e.tmdb > 0).map(scorePath))];
  const todo = paths.filter(path => !cachedScore(path));
  popup(
    "TMDB scores",
    canLookUp()
      ? "<p>" +
          todo.length +
          ' linked titles need scores. Scores are cached for one day.</p><div class="act-row"><button id="score-start" class="btn pri">Load scores</button></div>'
      : "<p>" + lookupHelp("load scores") + "</p>",
  );
  const b = $("#score-start");
  if (!b) return;
  b.onclick = async () => {
    b.disabled = true;
    let ok = 0,
      fail = 0;
    for (const path of todo) {
      if (!b.isConnected || !tool.open || fail >= 3) break;
      b.textContent = "Checking " + (ok + fail + 1) + " of " + todo.length;
      if (await requestScore(path)) ok++;
      else fail++;
      await lookupPause(100);
    }
    b.textContent = "Loaded " + ok + " of " + todo.length;
    if (ui.view === origin && ["diary","watched","watch","lists"].includes(origin)) render();
  };
}

export { cachedScore, loadScores, observeScores, requestScore, scorePath, showPublicScore, tileScore };
