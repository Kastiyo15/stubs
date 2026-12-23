import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { cleanName, yearOf } from "../core/format.js";
import { all, raw, titleKey, uniq } from "../core/library.js";
import { appState, ui, viewState } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { nopeSet } from "../core/discovery-feedback.js";
import { RECS } from "../pages/home.js";
import { tmdb } from "../services/tmdb.js";

function recSeeds() {
  return uniq(all())
    .filter((e) => e.tmdb && e.rating >= 4)
    .sort((a, b) => b.rating - a.rating || b.last.localeCompare(a.last))
    .slice(0, 6);
}

function recCache() {
  try {
    return JSON.parse(localStorage.getItem(RECS) || "null");
  } catch (e) {
    return null;
  }
}

function paintRecsCached() {
  const box = $("#recs");
  if (!box) return;
  if (!appState.config.tmdb.trim()) {
    box.innerHTML =
      '<p class="hint">Add a TMDB API key in <button type="button" class="plink" data-act="goto-settings">Settings</button> to get recommendations.</p>';
    return;
  }
  const seeds = recSeeds();
  if (!seeds.length) {
    box.innerHTML =
      '<p class="hint">Rate a few titles 4★ or higher (looked up from TMDB) and recommendations appear here.</p>';
    return;
  }
  const c = recCache(),
    key = seeds.map((x) => x.kind + x.tmdb).join(",");
  if (c && c.k === key && Array.isArray(c.items) && Date.now() - c.t < 7 * 864e5) {
    paintRecs(c.items);
    return;
  }
  box.innerHTML =
    '<button type="button" class="btn" data-act="recs-load">Find recommendations</button><p class="hint">Based on your highest-rated titles, using TMDB.</p>';
}

function paintRecs(items) {
  const box = $("#recs");
  if (!box) return;
  const mine = new Set(
    raw()
      .filter((e) => e.tmdb)
      .map((e) => e.kind + e.tmdb),
  );
  const excluded = nopeSet(), titles = new Set(raw().map(titleKey));
  viewState.recommendations = items.filter((c) =>
    !mine.has(c.kind + c.id) && !excluded.has(c.kind + c.id) && !titles.has(titleKey(c)));
  box.innerHTML =
    (viewState.recommendations.length
      ? '<div class="rows">' +
        viewState.recommendations
          .map(
            (c, i) =>
              '<div class="res">' +
              (c.po
                ? '<img alt="" loading="lazy" src="' + IMG + "w92" + c.po + '">'
                : '<span class="nopost"></span>') +
              "<span><b>" +
              esc(c.title) +
              "</b><small>" +
              (c.year || "Year unknown") +
              " · " +
              (c.kind === "tv" ? "TV" : "Film") +
              (c.va ? " · TMDB " + c.va.toFixed(1) : "") +
              " · because you liked " +
              esc(c.why.slice(0, 2).join(" and ")) +
              '</small></span><button type="button" class="btn sm" style="margin-left:auto" data-act="rec-wl" data-i="' +
              i +
              '">+ Watchlist</button></div>',
          )
          .join("") +
        "</div>"
      : '<p class="hint">No new suggestions right now.</p>') +
    '<div class="eprow"><button type="button" class="btn sm" data-act="recs-load">Refresh</button></div>';
}

async function loadRecs() {
  const box = $("#recs");
  if (!box) return;
  const seeds = recSeeds();
  if (!seeds.length || !appState.config.tmdb.trim()) return paintRecsCached();
  const my = ++viewState.recommendationRequest;
  box.innerHTML =
    '<p class="hint loading">Finding recommendations…</p><div class="skel" aria-hidden="true"></div><div class="skel" aria-hidden="true"></div>';
  const res = await Promise.all(
    seeds.map((x) =>
      tmdb("/" + (x.kind === "tv" ? "tv" : "movie") + "/" + x.tmdb + "/recommendations", {})
        .then((j) => ({ x: x, j: j }))
        .catch(() => null),
    ),
  );
  if (my !== viewState.recommendationRequest || ui.view !== "home" || !$("#recs")) return;
  if (!res.some(Boolean)) {
    $("#recs").innerHTML =
      '<p class="hint err">Couldn’t reach TMDB. Check your API key in <button type="button" class="plink" data-act="goto-settings">Settings</button>.</p><button type="button" class="btn sm" data-act="recs-load">Try again</button>';
    return;
  }
  const pool = raw(),
    mine = new Set(pool.filter((e) => e.tmdb).map((e) => e.kind + e.tmdb)),
    tk = new Set(pool.map(titleKey)),
    excluded = nopeSet(),
    m = new Map();
  for (const r of res) {
    if (!r) continue;
    for (const it of (r.j.results || []).slice(0, 15)) {
      const kind = r.x.kind,
        id = kind + it.id,
        title = cleanName(it.title || it.name),
        year = yearOf(it);
      if (
        !title ||
        mine.has(id) ||
        excluded.has(id) ||
        tk.has(kind + "|" + title.toLowerCase() + "|" + year) ||
        (it.vote_average || 0) < 5.5
      )
        continue;
      const o = m.get(id) || {
        id: it.id,
        kind: kind,
        title: title,
        year: year,
        po: safeImg(it.poster_path),
        why: [],
        va: it.vote_average || 0,
      };
      if (!o.why.includes(r.x.title)) o.why.push(r.x.title);
      m.set(id, o);
    }
  }
  const items = [...m.values()].sort((a, b) => b.why.length - a.why.length || b.va - a.va).slice(0, 10);
  try {
    localStorage.setItem(
      RECS,
      JSON.stringify({ t: Date.now(), k: seeds.map((x) => x.kind + x.tmdb).join(","), items: items }),
    );
  } catch (e) {}
  paintRecs(items);
}

export { loadRecs, paintRecsCached, recSeeds };
