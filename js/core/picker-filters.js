// Shared matching for recommendation pickers. TMDB combines some TV genres;
// use its genre IDs when available, and canonical recorded tags otherwise.
import { matchesCountry, matchesOriginalLanguage, matchesRecordedLanguage } from "./title-location.js";
import { GM, GT } from "./genre-ids.js";
export function genreIds(kind, names = []) {
  const map = kind === "tv" ? GT : GM;
  return [...new Set(names.map(g => map[g]).filter(Boolean))];
}
export function matchesGenres(c, included = [], excluded = []) {
  const map = c.kind === "tv" ? GT : GM;
  const has = g => c.genres?.includes(g) || !!(map[g] && c.gids?.includes(map[g]));
  return included.every(has) && !excluded.some(has);
}
export function streamingAvailable(providers) {
  return !!providers && ["flatrate", "free", "rent", "buy"].some(k => providers[k]?.length);
}
export function matchesAvailability(mode, providers, inCinema = false) {
  if (!mode) return true;
  // A failed provider request is unknown, not evidence of cinema exclusivity.
  if (!providers) return false;
  return mode === "stream" ? streamingAvailable(providers) :
    mode === "cinema" && inCinema && !streamingAvailable(providers);
}
export function interleavePicks(saved, fresh, limit = 5) {
  const result = [], keys = new Set();
  for (let i = 0; i < Math.max(saved.length, fresh.length) && result.length < limit; i++)
    for (const c of [saved[i], fresh[i]]) {
      if (!c || result.length >= limit) continue;
      const key = c.kind + ":" + (c.tmdb || c.id);
      if (!keys.has(key)) { keys.add(key); result.push(c); }
    }
  return result;
}

const nameMatches = (names, name) => !name || (names || []).some(n => n.trim().toLowerCase() === name.trim().toLowerCase());
export function matchesTonightFilters(c, f, {score, today, hidden = new Set()} = {}) {
  return (f.kind === "both" || c.kind === f.kind) &&
    !c.adult && !(c.date && c.date > today) && !(c.releaseDate && c.releaseDate > today) &&
    !(c.year > Number(today?.slice(0,4))) && !hidden.has(c.kind+(c.tmdb||c.id)) &&
    (!f.year || c.year === +f.year) && matchesGenres(c, f.mood ? [f.mood] : []) &&
    (!f.time || c.kind === "film" && c.runtime > 0 && (f.time === "long" ? c.runtime >= 120 : c.runtime <= +f.time)) &&
    (!f.country || matchesCountry(c,f.country)) && (!f.lang || matchesOriginalLanguage(c,f.lang)) &&
    (!f.recorded || matchesRecordedLanguage(c,f.recorded)) &&
    (!f.score || score >= +f.score) && (!f.tag || !!c.tags?.includes(f.tag)) &&
    nameMatches(c.cast,f.actor) && nameMatches(c.directors,f.director);
}
