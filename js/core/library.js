import { union } from "./format.js";
import { personal } from "./review-data.js";
import { seasonIds } from "./season-data.js";
import { appState } from "./state.js";
import { STATUS, okDate, okEps, okMap, okRating, okYear, safeImg, strs } from "./validation.js";

function norm(e) {
  const tv = e.kind === "tv",
    st = tv && !e.wl ? (STATUS[e.status] ? e.status : e.ongoing ? "watching" : "completed") : "";
  const wl = !!e.wl,
    rv = String(e.review || ""),
    nt = String(e.note || "") || (wl ? rv : "");
  return {
    ...personal(e),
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
    liked: !!e.liked,
    fav: !wl && !!e.fav,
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

function raw() {
  return appState.store.entries.map(norm);
}

function all() {
  return raw().filter((e) => !e.wl);
}

function wlAll() {
  return raw().filter((e) => e.wl);
}

const titleKey = (e) => e.kind + "|" + e.title.trim().toLowerCase() + "|" + (e.year || 0);

/* Same title = same TMDB id when known; entries without one fall back to title+year and join a TMDB group if that title matches. */
function keyer(list) {
  const m = new Map();
  for (const e of list) if (e.tmdb) m.set(titleKey(e), e.tmdb);
  return (e) =>
    e.tmdb
      ? e.kind + "|#" + e.tmdb
      : m.has(titleKey(e))
        ? e.kind + "|#" + m.get(titleKey(e))
        : titleKey(e);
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

function uniq(list) {
  const g = new Map();
  const kf = keyer(list);
  for (const e of list) {
    const k = kf(e);
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(e);
  }
  return [...g.values()].map((grp) => {
    grp.sort((a, b) => b.watched.localeCompare(a.watched));
    const rep = Object.assign({}, grp.find((x) => x.rating > 0) || grp[0]);
    for (const f of ["genres", "cast", "directors", "countries", "languages"])
      rep[f] = grp.reduce((a, x) => union(a, x[f]), []);
    rep.liked = grp.some((x) => x.liked);
    rep.fav = grp.some((x) => x.fav);
    rep.views = grp.length;
    rep.last = grp[0].watched;
    return rep;
  });
}

export { all, avgOf, keyer, norm, raw, tally, titleKey, uniq, wlAll };
