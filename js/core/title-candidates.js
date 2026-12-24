import { knownLocation, locationFromResult } from "./title-location.js";
import { cleanName, today, yearOf } from "./format.js";
import { GNAME } from "./genre-ids.js";
import { keyer, latestRated, newestFirst } from "./library.js";
import { safeImg, okYear } from "./validation.js";

export const candidateKey = (c) => c.kind + c.id;
export function fromResult(r, kind) {
  const gids = Array.isArray(r.genre_ids) ? r.genre_ids : [];
  return {
    id: Number(r.id), kind: kind === "tv" ? "tv" : "film",
    title: cleanName(r.title || r.name), year: yearOf(r),
    po: safeImg(r.poster_path), backdrop: safeImg(r.backdrop_path),
    va: Number(r.vote_average) || 0, vc: Number(r.vote_count) || 0,
    pop: Number(r.popularity) || 0, gids, genres: gids.map(i => GNAME[i]).filter(Boolean),
    ov: String(r.overview || ""), lang: r.original_language || "",
    ...locationFromResult(r),
    originCountries: Array.isArray(r.origin_country) ? r.origin_country.filter(c => /^[A-Z]{2}$/.test(c)) : [],
    date: r.release_date || r.first_air_date || "", adult: !!r.adult,
  };
}
export function candidateTitle(c) {
  return { title: cleanName(c.title), kind: c.kind === "tv" ? "tv" : "film",
    year: okYear(c.year), tmdb: Number(c.id) || 0, po: safeImg(c.po), ...knownLocation(c) };
}
export function candidateFromItem(item) {
  return { ...item, id: Number(item.tmdb) || 0, genres: item.genres || [], ov: item.ov || "", lang: item.originalLanguage || "" };
}
export function libraryMatch(c, library) {
  const item = candidateTitle(c), key = keyer(library.concat(item));
  const rows = library.filter(e => key(e) === key(item)).sort(newestFirst);
  return latestRated(rows.filter(e => !e.wl)) || rows[0];
}
// Shared eligibility for fresh recommendations. Similar titles may intentionally
// include existing library records, but never hidden or future suggestions.
export function eligibleCandidates(rows, library, hidden = new Set(), opts = {}) {
  const seen = new Set(opts.seen || []), items = rows.map(candidateTitle),
    key = keyer(library.concat(items)), mine = new Set(library.map(key));
  return rows.filter((c,i) => {
    const k = candidateKey(c), identity = key(items[i]);
    if (!Number.isSafeInteger(c.id) || c.id <= 0 || !items[i].title ||
        !["film","tv"].includes(c.kind) || c.adult || (c.date && c.date > (opts.today || today())) ||
        hidden.has(k) || seen.has(k) || (!opts.allowLibrary && mine.has(identity))) return false;
    seen.add(k);
    return true;
  });
}

// Shared ranked seed set; explicit "More like this" is prioritized.
export function recommendationSeeds(titles, choices, max = 6) {
  const positives = choices.filter(e => e.action === "more" && e.tmdb && e.title);
  const rated = [...titles].filter(e => e.tmdb && e.rating >= 4)
    .sort((a,b) => b.rating - a.rating || (b.last || "").localeCompare(a.last || ""));
  const seen = new Set();
  return [...positives, ...rated].filter(e => {
    const key = e.kind + e.tmdb;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0,max);
}
export function combineSeedResults(results) {
  const rows = new Map();
  for (const { seed, items } of results) {
    for (const c of items) {
      const k = candidateKey(c), o = rows.get(k) || { ...c, why: [], reasons: [] };
      if (!o.why.includes(seed.title)) o.why.push(seed.title);
      const reason = (seed.action === "more" ? "More like " : "Because you loved ") + seed.title;
      if (!o.reasons.includes(reason)) o.reasons.push(reason);
      rows.set(k,o);
    }
  }
  return [...rows.values()];
}
