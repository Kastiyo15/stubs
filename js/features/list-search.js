import { locationFromResult, locationText } from "../core/title-location.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { cleanName, yearOf } from "../core/format.js";
import { all, keyer, raw, titleKey, uniq, wlAll } from "../core/library.js";
import { normItem, handpickedLists } from "../core/lists.js";
import { appState, viewState } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { addToList, paintAddArea, paintListBody, showListNotice } from "./list-editor.js";
import { recSeeds } from "./recommendations.js";
import { tmdb } from "../services/tmdb.js";

let lSeq = 0;

function paintAddResults(q) {
  if (!viewState.list) return;
  const l = handpickedLists().find((x) => x.id === viewState.list.id);
  if (!l) return;
  const lc = q.trim().toLowerCase();
  viewState.lres = [];
  if (lc) {
    const pool = raw(),
      kf = keyer(pool.concat(l.items)),
      seen = new Set();
    for (const e of pool) {
      const k = kf(e);
      if (seen.has(k) || !e.title.toLowerCase().includes(lc)) continue;
      seen.add(k);
      viewState.lres.push(normItem(e));
      if (viewState.lres.length >= 6) break;
    }
  }
  drawAddResults("");
}

function drawAddResults(extra) {
  const box = $("#l-res");
  if (!box || !viewState.list) return;
  const l = handpickedLists().find((x) => x.id === viewState.list.id);
  if (!l) return;
  if (viewState.list.src === "paste") {
    box.innerHTML = "";
    return;
  }
  const kf = keyer(raw().concat(l.items, viewState.lres)),
    inList = new Set(l.items.map(kf)),
    todo = viewState.lres.filter((c) => !inList.has(kf(c)));
  box.innerHTML =
    viewState.lres
      .map((c, i) => {
        const added = inList.has(kf(c));
        return (
          '<button type="button" class="res' +
          (added ? " added" : "") +
          '" data-act="l-pick" data-i="' +
          i +
          '"' +
          (added ? " disabled" : "") +
          ">" +
          (c.po
            ? '<img alt="" loading="lazy" src="' + IMG + "w92" + c.po + '">'
            : '<span class="nopost"></span>') +
          '<span class="rmain"><b>' +
          esc(c.title) +
          "</b><small>" +
          (c.year || "Year unknown") +
          " · " +
          (c.kind === "tv" ? "TV" : "Film") +
          (locationText(c) ? " · " + esc(locationText(c)) : "") +
          (c.why && c.why.length ? " · similar to " + esc(c.why.slice(0, 2).join(" and ")) : "") +
          '</small></span><span class="rtag">' +
          (added ? "✓ Added" : "+ Add") +
          "</span></button>"
        );
      })
      .join("") +
    (["wl", "diary", "fav"].includes(viewState.list.src) && todo.length > 1
      ? '<div class="eprow"><button type="button" class="btn sm" data-act="l-addall">Add all ' +
        todo.length +
        "</button></div>"
      : "") +
    (extra ? '<p class="hint">' + esc(extra) + "</p>" : "");
}

function listPick(i) {
  const l = handpickedLists().find((x) => x.id === (viewState.list && viewState.list.id));
  if (!l) return;
  const c = viewState.lres[i];
  if (!c) return;
  const r = addToList(l.id, c);
  if (r === "failed") return;
  if (r === "full") return toast("A list can hold up to 500 titles.");
  paintListBody();
  if (r === "added") toast("Added “" + c.title + "”.");
}

async function loadSrc(sc) {
  const ctx = viewState.list;
  if (!ctx) return;
  lSeq++;
  clearTimeout(viewState.listTimer);
  if (ctx.src === sc) {
    ctx.src = "";
    viewState.lres = [];
    return paintAddArea();
  }
  ctx.src = sc;
  viewState.listQuery = "";
  const qi = $("#l-q");
  if (qi) qi.value = "";
  if (sc === "paste") {
    viewState.lres = [];
    paintAddArea();
    setTimeout(() => {
      const t = $("#l-paste-t");
      if (t) t.focus();
    }, 30);
    return;
  }
  if (sc === "wl") {
    viewState.lres = wlAll()
      .sort((a, b) => b.added - a.added)
      .slice(0, 60)
      .map((e) => normItem(e));
    return paintAddArea(viewState.lres.length ? "" : "Your watchlist is empty.");
  }
  if (sc === "diary") {
    viewState.lres = uniq(all(), "latest")
      .sort((a, b) => b.last.localeCompare(a.last))
      .slice(0, 60)
      .map((e) => normItem(e));
    return paintAddArea(viewState.lres.length ? "" : "Nothing logged yet.");
  }
  if (sc === "fav") {
    viewState.lres = uniq(all())
      .filter((e) => e.fav)
      .sort((a, b) => b.rating - a.rating || b.last.localeCompare(a.last))
      .slice(0, 60)
      .map((e) => normItem(e));
    return paintAddArea(
      viewState.lres.length ? "" : "No favourites yet. Use the ⋯ menu on a diary card to add some.",
    );
  }
  viewState.lres = [];
  paintAddArea("Finding suggestions…");
  await listSuggest(ctx);
}

async function listSuggest(ctx) {
  const my = ++lSeq;
  if (!appState.config.tmdb.trim())
    return drawAddResults("Add a TMDB API key in Settings to get suggestions.");
  const l = handpickedLists().find((x) => x.id === ctx.id);
  if (!l) return;
  let seeds = l.items
    .filter((x) => x.tmdb)
    .slice(0, 6)
    .map((x) => ({ kind: x.kind, tmdb: x.tmdb, title: x.title }));
  if (!seeds.length)
    seeds = recSeeds()
      .slice(0, 4)
      .map((x) => ({ kind: x.kind, tmdb: x.tmdb, title: x.title }));
  if (!seeds.length)
    return drawAddResults("Add a few titles first, and suggestions will build on them.");
  const res = await Promise.all(
    seeds.map((x) =>
      tmdb("/" + (x.kind === "tv" ? "tv" : "movie") + "/" + x.tmdb + "/recommendations", {})
        .then((j) => ({ x: x, j: j }))
        .catch(() => null),
    ),
  );
  if (viewState.list !== ctx || my !== lSeq) return;
  if (!res.some(Boolean)) return drawAddResults("Couldn’t reach TMDB. Check your API key in Settings.");
  const kf0 = keyer(raw().concat(l.items)),
    have = new Set(l.items.map(kf0)),
    m = new Map();
  for (const r of res) {
    if (!r) continue;
    for (const it of (r.j.results || []).slice(0, 12)) {
      const kind = r.x.kind,
        title = cleanName(it.title || it.name),
        c = normItem({
          title: title,
          kind: kind,
          year: yearOf(it),
          tmdb: it.id,
          po: safeImg(it.poster_path),
          releaseDate: it.release_date || it.first_air_date, genre_ids:it.genre_ids, adult:it.adult,
          ...locationFromResult(it),
        });
      if (!title || (it.vote_average || 0) < 5.5 || have.has(kf0(c))) continue;
      const o = m.get(kind + it.id) || Object.assign(c, { why: [], va: it.vote_average || 0 });
      if (!o.why.includes(r.x.title)) o.why.push(r.x.title);
      m.set(kind + it.id, o);
    }
  }
  viewState.lres = [...m.values()]
    .sort((a, b) => b.why.length - a.why.length || b.va - a.va)
    .slice(0, 16);
  drawAddResults(viewState.lres.length ? "" : "No suggestions right now.");
}

async function tmdbAddSearch(q) {
  const ctx = viewState.list,
    my = ++lSeq;
  if (!ctx || q.trim().length < 2 || !appState.config.tmdb.trim()) return;
  try {
    const j = await tmdb("/search/multi", { query: q.trim(), include_adult: "false" });
    if (viewState.list !== ctx || my !== lSeq || viewState.listQuery !== q || !$("#l-res")) return;
    const l = handpickedLists().find(x=>x.id === ctx.id);
    const have = new Set(viewState.lres.filter((x) => x.tmdb).map((x) => x.kind + x.tmdb)),
      tk = new Set(viewState.lres.map(titleKey));
    for (const r of (j.results || [])
      .filter((r) => !r.adult && (r.media_type === "movie" || r.media_type === "tv"))
      .slice(0, 8)) {
      const kind = r.media_type === "tv" ? "tv" : "film";
      if (have.has(kind + r.id)) continue;
      const c = normItem({
        title: r.title || r.name,
        kind: kind,
        year: yearOf(r),
        tmdb: r.id,
        po: safeImg(r.poster_path),
        releaseDate: r.release_date || r.first_air_date, genre_ids:r.genre_ids, adult:r.adult,
          ...locationFromResult(r),
      });
      if (!l?.franchise && tk.has(titleKey(c))) continue;
      if (l?.franchise) {
        const key = keyer([...raw(), ...l.items, ...viewState.lres, c]);
        if (viewState.lres.some(e => key(e) === key(c))) continue;
      }
      have.add(kind + r.id);
      viewState.lres.push(c);
    }
    drawAddResults(viewState.lres.length ? "" : "No matches.");
  } catch (e) {
    if (viewState.list === ctx && my === lSeq) drawAddResults((e && e.message) || "Search failed.");
  }
}

async function pasteAdd() {
  const ctx = viewState.list,
    ta = $("#l-paste-t"),
    btn = document.querySelector('[data-act="l-paste-go"]');
  if (!ctx || !ta) return;
  const lines = ta.value
    .split(/\r?\n/)
    .map((x) => cleanName(x.replace(/^\s*(?:\d+\s*[.):\-]|[-*•])\s*/, "")))
    .filter(Boolean)
    .slice(0, 40);
  if (!lines.length) return toast("Paste some titles first.");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Adding…";
  }
  const pool = raw(), franchise = handpickedLists().find(l=>l.id === ctx.id)?.franchise;
  let added = 0,
    dup = 0,
    miss = [],
    stop = "";
  for (let n = 0; n < lines.length; n++) {
    if (viewState.list !== ctx) return;
    const m = /^(.*?)\s*\((\d{4})\)\s*$/.exec(lines[n]),
      title = m ? m[1] : lines[n],
      yr = m ? +m[2] : 0,
      lc = title.toLowerCase();
    let c = null;
    const local = pool.filter(e => e.title.toLowerCase() === lc && (!yr || e.year === yr));
    const identify = keyer(pool), choices = new Set(local.map(identify));
    if (franchise && choices.size > 1) { miss.push(lines[n]); continue; }
    if (local.length) c = normItem(local[0]);
    else if (appState.config.tmdb.trim() && !stop) {
      try {
        const j = await tmdb("/search/multi", { query: title, include_adult: "false" }),
          rs = (j.results || []).filter((r) => !r.adult && (r.media_type === "movie" || r.media_type === "tv")),
          exact = rs.filter(r=>cleanName(r.title || r.name).toLowerCase() === lc && (!yr || yearOf(r) === yr)),
          b = franchise ? (new Set(exact.map(r=>r.media_type+"|"+r.id)).size === 1 ? exact[0] : null) : (yr && rs.find((r) => yearOf(r) === yr)) || rs[0];
        if (b)
          c = normItem({
            title: b.title || b.name,
            kind: b.media_type === "tv" ? "tv" : "film",
            year: yearOf(b),
            tmdb: b.id,
            po: safeImg(b.poster_path),
            releaseDate: b.release_date || b.first_air_date, genre_ids:b.genre_ids, adult:b.adult,
          ...locationFromResult(b),
          });
      } catch (e) {
        stop = (e && e.message) || "TMDB search failed.";
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    if (viewState.list !== ctx) return;
    if (!c) {
      miss.push(lines[n]);
      continue;
    }
    const r = addToList(ctx.id, c);
    if (r === "added") added++;
    else if (r === "dup") dup++;
    else if (r === "full") {
      miss.push(...lines.slice(n));
      stop = "This list is full (500 titles).";
      break;
    } else miss.push(lines[n]);
  }
  if (viewState.list !== ctx) return;
  const ta2 = $("#l-paste-t");
  if (ta2) ta2.value = miss.join("\n");
  const b2 = document.querySelector('[data-act="l-paste-go"]');
  if (b2) {
    b2.disabled = false;
    b2.textContent = "Find and add";
  }
  paintListBody();
  showListNotice(
    "<p>Added <b>" +
      added +
      "</b>" +
      (dup ? ", " + dup + " already in the list" : "") +
      "." +
      (miss.length
        ? " Couldn’t match " +
          miss.length +
          (stop ? " (" + esc(stop) + ")" : "") +
          "; they’re left in the box so you can fix them." +
          (!appState.config.tmdb.trim()
            ? " Add a TMDB key in Settings to look up titles that aren’t in your diary."
            : "")
        : "") +
      "</p>",
  );
}

export { drawAddResults, listPick, loadSrc, paintAddResults, pasteAdd, tmdbAddSearch };
