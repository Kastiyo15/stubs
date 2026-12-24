import { countryName, languageName, recordedLanguageName } from "./title-location.js";
// One search vocabulary for diary, watchlist and title-level collection history.
export function titleSearchText(e) {
  const fields = [e.title, e.year || "", e.kind === "tv" ? "TV show" : "Film",
    e.review, e.note, e.status, e.seasons, e.searchText,
    ...(e.tags || []), ...(e.genres || []), ...(e.cast || []),
    ...(e.directors || []), ...(e.languages || []), ...(e.countries || []),
    ...(e.languages || []).map(recordedLanguageName), ...(e.countries || []).map(countryName), languageName(e.originalLanguage),
    ...Object.values(e.srev || {}), ...Object.values(e.gp || {})];
  return fields.filter(Boolean).join(" ").toLowerCase();
}

export function matchesTitle(e, query) {
  return titleSearchText(e).includes(query.trim().toLowerCase());
}
