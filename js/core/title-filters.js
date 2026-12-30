// Shared title filters. One definition of each filter's label, options and
// matching rule, used by the Diary, Watchlist and Custom / Smart Lists.
import { countryName, languageCode, matchesCountry, matchesOriginalLanguage, matchesRecordedLanguage, originalLanguageLabel, recordedLanguageName } from "./title-location.js";
import { STATUS } from "./validation.js";

const FILTERS = {
  tags: "Tag",
  genres: "Genre",
  cast: "Actor",
  directors: "Director / creator",
  release: "Release year",
  runtime: "Runtime",
  countries: "Country",
  languages: "Recorded language",
  originalLanguage: "Original language",
  score: "TMDB score",
  review: "Review",
  rating: "Personal rating",
  liked: "Liked viewings",
  fav: "Favourites",
  status: "TV status",
  prio: "Priority",
};
// Filters that describe the title itself and work on every title page.
const TITLE_FILTERS = ["release", "runtime", "countries", "languages", "originalLanguage", "score"];

const PRESETS = {
  runtime: [["short", "Under 90 min"], ["medium", "90–119 min"], ["long", "120+ min"]],
  score: [["6", "6+ / 10"], ["7", "7+ / 10"], ["8", "8+ / 10"], ["9", "9+ / 10"]],
  review: [["yes", "Reviewed"], ["no", "Unreviewed"]],
  rating: [["4","4★ and up"],["3","3★ and up"],["un","Unrated"]],
  liked: [["yes","Has a liked viewing"],["no","No liked viewings"]],
  fav: [["yes","Favourite titles"],["no","Not favourites"]],
  status: Object.entries(STATUS),
  prio: [["high","High priority"],["normal","Normal priority"],["low","Low priority"]],
};

function filterOptions(key, rows) {
  if (key === "originalLanguage")
    return [...new Set(rows.map((e) => languageCode(e.originalLanguage)).filter(Boolean))]
      .sort((a, b) => originalLanguageLabel(a).localeCompare(originalLanguageLabel(b)))
      .map((v) => [v, originalLanguageLabel(v)])
      .concat([["non-en", "Non-English"], ["unknown", "Unknown"]]);
  if (PRESETS[key]) return PRESETS[key];
  const values = rows.flatMap((e) =>
    key === "release" ? (e.year ? [String(e.year)] : [])
      : key === "countries" ? (e.countries || []).map(countryName).filter(Boolean)
        : key === "languages" ? (e.languages || []).map(recordedLanguageName).filter(Boolean)
          : e[key] || []);
  return [...new Set(values)]
    .sort((a, b) => (key === "release" ? b - a : a.localeCompare(b)))
    .map((v) => [v, v]);
}

function filterLabel(key, value) {
  if (key === "originalLanguage") return originalLanguageLabel(value) || value;
  return PRESETS[key]?.find((a) => a[0] === value)?.[1] || value;
}

// score(e) returns the cached TMDB vote average, or undefined when unknown.
function matchesFilter(e, key, v, score = () => undefined) {
  if (key === "runtime")
    return e.kind === "film" && e.runtime > 0 &&
      (v === "short" ? e.runtime < 90 : v === "medium" ? e.runtime >= 90 && e.runtime < 120 : e.runtime >= 120);
  if (key === "score") return !!e.tmdb && score(e) >= +v;
  if (key === "rating") return v === "un" ? !e.rating : e.rating >= +v;
  if (key === "prio") return (e.prio || "normal") === v;
  if (key === "liked" || key === "fav") return !!e[key] === (v === "yes");
  if (key === "review") return !!(e.review || "").trim() === (v === "yes");
  if (key === "release") return +v === e.year;
  if (key === "status") return (e.latestStatus ?? e.status) === v;
  if (key === "countries") return matchesCountry(e, v);
  if (key === "languages") return matchesRecordedLanguage(e, v);
  if (key === "originalLanguage") return matchesOriginalLanguage(e, v);
  return (e[key] || []).includes(v);
}

function matchesFilters(e, values, score) {
  return Object.entries(values).every(([k, v]) => matchesFilter(e, k, v, score));
}

function activeFilters(values) {
  return Object.entries(values).map(([k, v]) => [k, filterLabel(k, v)]);
}

// What a folded group holds, or what is chosen in it. fields: [key, label],
// chosen: key -> its value in words.
function sectionNote(fields, chosen) {
  const picked = fields.filter(([k]) => chosen.has(k));
  if (picked.length) return picked.map(([k, label]) => label + ": " + chosen.get(k)).join(" · ");
  return fields.map(([, label], i) => (i && !/^[A-Z]{2}/.test(label) ? label[0].toLowerCase() + label.slice(1) : label)).join(", ");
}

export { FILTERS, TITLE_FILTERS, activeFilters, filterLabel, filterOptions, matchesFilter, matchesFilters, sectionNote };
