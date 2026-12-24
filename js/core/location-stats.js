import { tally } from "./library.js";
import { locationSummary, originalLanguageLabel } from "./title-location.js";

// Receives unique titles from the currently selected statistics scope.
// Canonicalize aliases before tallying and count each title only once per value.
export function locationStats(titles) {
  const rows = titles.map(e => ({ ...e, ...locationSummary([e], e) }));
  const countries = tally(rows, "countries");
  const languages = tally(rows, "languages");
  const originalLanguages = tally(rows.map(e => ({
    ...e, original: [e.originalLanguage || "unknown"],
  })), "original").map(r => ({ ...r, value: r.name, name: originalLanguageLabel(r.name) }));
  return {
    countries, languages, originalLanguages,
    countryKnown: rows.filter(e => e.countries.length).length,
    originalKnown: rows.filter(e => e.originalLanguage).length,
    total: rows.length,
  };
}
