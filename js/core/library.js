import { keyer, titleKey, newestFirst, isCompleted } from "./title-identity.js";
import { buildLibraryDomains } from "./library-domains.js";
import { languageCode, locationSummary } from "./title-location.js";
import { cleanName, union } from "./format.js";
import { personal } from "./review-data.js";
import { seasonIds } from "./season-data.js";
import { appState } from "./state.js";
import { contextOf, planOf } from "./viewing-context.js";
import { EPISODE_KEY, okDates } from "./episode-dates.js";
import { STATUS, okDate, okEps, okMap, okRating, okYear, safeImg, strs } from "./validation.js";

function norm(e) {
  const tv = e.kind === "tv",
    st = tv && !e.wl ? (STATUS[e.status] ? e.status : e.ongoing ? "watching" : "completed") : "";
  const wl = !!e.wl,
    rv = String(e.review || ""),
    nt = String(e.note || "") || (wl ? rv : "");
  return {
    ...personal(e),
    ...(e.lbTitle && okYear(e.lbYear) ? { lbTitle: cleanName(e.lbTitle), lbYear: okYear(e.lbYear) } : {}),
    id: String(e.id),
    title: String(e.title || ""),
    kind: e.kind === "tv" ? "tv" : "film",
    year: okYear(e.year),
    watched: okDate(e.watched),
    rating: okRating(e.rating),
    review: wl ? "" : rv,
    note: nt,
    genres: strs(e.genres),
    cast: strs(e.cast),
    castSource: String(e.castSource || ""),
    directors: strs(e.directors),
    countries: strs(e.countries),
    languages: strs(e.languages),
    originalLanguage: languageCode(e.originalLanguage),
    liked: !!e.liked,
    fav: !wl && !!e.fav,
    // Never shared, whatever the profile says. Only present once it has been used,
    // and only ever cleared with an explicit false (see writes.js).
    ...(typeof e.priv === "boolean" ? { priv: e.priv } : {}),
    rewatch: !!e.rewatch,
    seasons: String(e.seasons || ""),
    status: st,
    ongoing: st === "watching",
    eps: tv ? okEps(e.eps) : {},
    sn: tv
      ? okMap(e.sn, /^\d{1,2}$/, (v) => {
          v = Math.floor(Number(v));
          return v >= 1 && v <= 500 ? v : 0;
        })
      : {},
    epr: tv ? okMap(e.epr, /^\d{1,2}\.\d{1,3}$/, okRating) : {},
    ...(tv ? { epd: okMap(e.epd, EPISODE_KEY, okDates), eprev: okMap(e.eprev, EPISODE_KEY, v => typeof v === "string" ? v.trim().slice(0, 2000) : "") } : {}),
    sr: tv ? okMap(e.sr, /^\d{1,2}$/, okRating) : {},
    gp: wl
      ? {}
      : okMap(e.gp, /^(theme|character|ending|feel|scene|again)$/, (v) =>
          String(v || "")
            .trim()
            .slice(0, 1000),
        ),
    srev: tv
      ? okMap(e.srev, /^\d{1,2}$/, (v) =>
          String(v || "")
            .trim()
            .slice(0, 2000),
        )
      : {},
    runtime: Math.max(0, Math.min(1000, Number(e.runtime) || 0)),
    wl: wl,
    ...(wl ? planOf(e) : contextOf(e)),
    focus: Math.min(100, Math.max(0, Number(e.focus ?? 22) || 0)),
    added: Number(e.added) || 0,
    bd: safeImg(e.bd),
    po: safeImg(e.po),
    tmdb: Number(e.tmdb) || 0,
    imdb: /^tt\d+$/.test(e.imdb || "") ? e.imdb : "",
    availableSeasons: tv ? seasonIds(e.availableSeasons) : [],
    ns: Math.max(0, Math.min(60, Math.floor(Number(e.ns)) || 0)),
    u: Number(e.u) || 0,
  };
}

// Checking an entry is slow, and one page needs the library many times. Each saved
// entry keeps its checked row until it is replaced or its revision changes.
const checked = new WeakMap();
function rowOf(e) {
  const old = checked.get(e);
  if (old && old.u === e.u) return old.row;
  const row = norm(e);
  checked.set(e, { u: e.u, row });
  return row;
}

// Checked rows for entries other than the saved ones, such as those before a change.
const rowsOf = (entries) => entries.map(rowOf);

// The shared rows themselves: quickest, and strictly for reading.
let shared = { refs: [], revs: [], rows: [] };
function libraryRows() {
  const source = appState.store.entries;
  if (source.length !== shared.refs.length || !source.every((e, i) => e === shared.refs[i] && e.u === shared.revs[i]))
    shared = { refs: source.slice(), revs: source.map((e) => e.u), rows: source.map(rowOf) };
  return shared.rows;
}

const watchedRows = () => libraryRows().filter((e) => !e.wl);
const savedRows = () => libraryRows().filter((e) => e.wl);

// Rows whose own fields may be changed. Their lists and maps are still shared.
function raw() {
  return libraryRows().map((e) => ({ ...e }));
}

// One entry to edit, sharing nothing.
function entryById(id, watchlist) {
  const e = appState.store.entries.find((x) => String(x.id) === String(id) && (watchlist === undefined || !!x.wl === watchlist));
  return e && norm(e);
}

function all() {
  return raw().filter((e) => !e.wl);
}

// Viewing logs have a valid watched date; undated records remain in the library.
function diaryEntries(list = watchedRows()) {
  return list.filter(e => !e.wl && !!okDate(e.watched));
}

function watchedTitles(list = watchedRows()) {
  const pool = list.filter(e => !e.wl);
  return uniq(pool, "rated", pool);
}

function wlAll() {
  return raw().filter((e) => e.wl);
}

// Read-only cached projection. Every write replaces an entry or updates its
// revision, including imports and sync. Never hand these rows to an editor.
let domainCache;
function libraryDomains(records,identityPool=records) {
  if (records) return buildLibraryDomains(records,identityPool);
  const source=libraryRows();
  if (domainCache?.source!==source) domainCache={source,value:buildLibraryDomains(source)};
  return domainCache.value;
}

function titleGroups(list, identityPool = list) {
  const key = keyer(identityPool.concat(list)), groups = new Map();
  for (const e of list) {
    const k = key(e);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  for (const group of groups.values()) group.sort(newestFirst);
  return groups;
}

function latestRated(list) {
  return list.find((e) => e.rating > 0) || list[0];
}

function tally(list, field) {
  const m = new Map();
  for (const e of list)
    for (const r of e[field]) {
      const k = r.toLowerCase();
      let o = m.get(k);
      if (!o) {
        o = { name: r, n: 0, sum: 0, r: 0 };
        m.set(k, o);
      }
      o.n++;
      if (e.rating > 0) {
        o.sum += e.rating;
        o.r++;
      }
    }
  return [...m.values()].sort(
    (a, b) =>
      b.n - a.n || (b.r ? b.sum / b.r : 0) - (a.r ? a.sum / a.r : 0) || a.name.localeCompare(b.name),
  );
}

const avgOf = (o) => (o.r ? (o.sum / o.r).toFixed(1) : "");

// Title-level summaries keep the selected viewing's id, date and rating intact.
// "latest" is for chronological activity; "rated" is for title-level ratings.
function uniq(list, mode = "rated", identityPool = list) {
  return [...titleGroups(list, identityPool).values()].map((grp) => {
    const latest = grp[0];
    const rep = { ...(mode === "latest" ? latest : latestRated(grp)) };
    for (const f of ["genres", "cast", "directors", "tags"])
      rep[f] = grp.reduce((a, x) => union(a, x[f] || []), []);
    Object.assign(rep, locationSummary(grp, rep));
    rep.liked = grp.some((x) => x.liked);
    rep.fav = grp.some((x) => x.fav);
    const logs = diaryEntries(grp);
    rep.views = logs.length;
    rep.firstSeen = logs.at(-1)?.watched || "";
    rep.po ||= grp.find(e => e.po)?.po || "";
    rep.bd ||= grp.find(e => e.bd)?.bd || "";
    rep.last = latest.watched;
    rep.latestId = latest.id;
    rep.latestStatus = latest.status;
    rep.completed = isCompleted(latest);
    return rep;
  });
}

export { entryById, libraryRows, rowsOf, savedRows, watchedRows, libraryDomains, all, diaryEntries, watchedTitles, avgOf, isCompleted, keyer, latestRated, newestFirst, norm, raw, tally, titleGroups, titleKey, uniq, wlAll };
