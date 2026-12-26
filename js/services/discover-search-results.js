import { fallbackQueries, rankSearchRows, searchRelevance } from "../core/discover-search-ranking.js";
import { raw } from "../core/library.js";
import { request } from "./discovery-requests.js";

const multi = q => request("/search/multi", { query: q, include_adult: false });
const company = q => request("/search/company", { query: q });
const mediaRows = data => Array.isArray(data?.results) ? data.results : [];
const companies = data => mediaRows(data).map(r => ({ ...r, media_type: "company" }));
const fromLocal = e => ({
  id: Number(e.tmdb), media_type: e.kind === "tv" ? "tv" : "movie",
  ...(e.kind === "tv" ? {name: e.title, first_air_date: e.year ? e.year + "-01-01" : ""} :
    {title: e.title, release_date: e.year ? e.year + "-01-01" : ""}),
  poster_path: e.po, backdrop_path: e.bd, overview: e.ov || "",
  original_language: e.originalLanguage || "", origin_country: e.countries || [],
});

// Direct results always take precedence over an equivalent local/fallback
// record. Local library matches also work when TMDB misses the spelling.
export async function loadDiscoverSearch(query, kind, stillCurrent = () => true) {
  const [m, c] = await Promise.allSettled([multi(query), company(query)]);
  if (!stillCurrent()) return {rows: [], failed: false};
  const direct = [...(m.status === "fulfilled" ? mediaRows(m.value) : []),
    ...(c.status === "fulfilled" ? companies(c.value) : [])];
  const directRanked = rankSearchRows(query, direct, kind);
  const strong = directRanked.some(r => searchRelevance(query, r) >= 2);
  const local = rankSearchRows(query, raw().filter(e => Number(e.tmdb) > 0).map(fromLocal)
    .filter(r => searchRelevance(query, r, !strong) >= (strong ? 2 : 1)), kind, true);
  let rows = rankSearchRows(query, [...direct, ...local], kind);
  const failed = m.status === "rejected" && c.status === "rejected";
  // Exact/partial matches need no extra traffic. On a miss, try a maximum
  // of two broader lookups; only close matches are merged back in.
  if (!failed && stillCurrent() && !rows.some(r => searchRelevance(query, r) >= 2)) {
    const variants = fallbackQueries(query);
    for (const variant of variants) {
      if (!stillCurrent()) break;
      const attempts = await Promise.allSettled([
        m.status === "fulfilled" ? multi(variant) : Promise.resolve(null),
        // Only broaden studio search on the first attempt when it had no hit.
        variant === variants[0] && c.status === "fulfilled" && !rows.some(r => r.media_type === "company")
          ? company(variant) : Promise.resolve(null),
      ]);
      if (!stillCurrent()) break;
      const widened = rankSearchRows(query, [
        ...mediaRows(attempts[0].value), ...companies(attempts[1].value),
      ], kind, true);
      rows = rankSearchRows(query, [...rows, ...widened], kind);
      if (widened.length) break;
    }
  }
  return {rows, failed, approximate: rows.some(r => searchRelevance(query, r) >= 1) && !rows.some(r => searchRelevance(query, r) >= 2)};
}
