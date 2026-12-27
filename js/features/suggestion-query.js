import { today } from "../core/format.js";
import { GM, GT } from "../core/genres.js";
import { genreIds } from "../core/picker-filters.js";
import { sug } from "./suggestions.js";

function sugKinds() {
  const ks = sug.kind === "all" ? ["film", "tv"] : [sug.kind];
  return ks.filter((k) => (sug.availability !== "cinema" || k === "film") && sug.genres.every((g) => (k === "tv" ? GT : GM)[g]));
}

function sugGenreIds(kind) {
  return [...new Set(sug.genres.map((g) => (kind === "tv" ? GT : GM)[g]).filter(Boolean))];
}

function sugParams(kind, page) {
  const tv = kind === "tv",
    so = sug.sort,
    df = tv ? "first_air_date" : "primary_release_date",
    p = { include_adult: "false", page: String(page) };
  p.sort_by =
    so === "new" ? df + ".desc" : so === "top" || so === "gem" ? "vote_average.desc" : "popularity.desc";
  const ids = sugGenreIds(kind);
  if (ids.length) p.with_genres = ids.join(",");
  const excluded = genreIds(kind, sug.excludedGenres);
  if (excluded.length) p.without_genres = excluded.join(",");
  if (sug.dec === "pre") p[df + ".lte"] = "1979-12-31";
  else if (sug.dec) {
    p[df + ".gte"] = sug.dec + "-01-01";
    p[df + ".lte"] = +sug.dec + 9 + "-12-31";
  }
  if (so === "new") {
    const t = today();
    if (!p[df + ".lte"] || p[df + ".lte"] > t) p[df + ".lte"] = t;
  }
  const minr = sug.rate ? +sug.rate : so === "top" || so === "gem" ? 7 : 0;
  if (minr) p["vote_average.gte"] = String(minr);
  p["vote_count.gte"] = so === "top" ? "500" : so === "gem" ? "150" : so === "new" ? "20" : "100";
  if (so === "gem") p["vote_count.lte"] = "2000";
  if (sug.len && !tv) p["with_runtime.lte"] = sug.len;
  if (sug.lang) p.with_original_language = sug.lang;
  return p;
}

export { sugKinds, sugParams };
