import { availableFranchises } from "./franchise-library.js";
import { countryName, languageCode, originalLanguageLabel, recordedLanguageName } from "./title-location.js";
import { STATUS } from "./validation.js";
import { today } from "./format.js";

// Keep the saved flat rule schema and AND semantics used by existing Smart Lists.
const distinct = (values) => [...new Set(values.filter(Boolean).map(String))].sort((a, b) => a.localeCompare(b));
const locationChoices = values => [...new Map(distinct(values).map(v => [v.toLowerCase(), v])).values()];
const pairs = (values, label = String) => values.map((v) => [String(v), label(v)]);

function ruleFields(data, saved = {}, franchises = availableFranchises(data)) {
  const fields = {
    source: { label: "Library source", choices: [["diary", "Diary"], ["watch", "Watchlist"]] },
    kind: { label: "Type", choices: [["film", "Film"], ["tv", "TV"]] },
    genre: { label: "Genre", choices: pairs(distinct(data.flatMap((e) => e.genres))) },
    country: { label: "Country", choices: [...pairs(locationChoices([countryName("GB"), countryName("US"), ...data.flatMap(e => (e.countries || []).map(countryName))])), ["unknown", "Unknown / not recorded"]] },
    originalLanguage: { label: "Original language", choices: [...pairs(distinct(["en", ...data.map(e => languageCode(e.originalLanguage))]), originalLanguageLabel).sort((a,b) => a[1].localeCompare(b[1])), ["non-en", "Non-English"], ["unknown", "Unknown / not recorded"]] },
    language: { label: "Recorded language tag", choices: pairs(locationChoices(data.flatMap(e => (e.languages || []).map(recordedLanguageName)))) },
    tag: { label: "Tag", choices: pairs(distinct(data.flatMap((e) => e.tags))) },
    rating: { label: "Rating", choices: pairs([0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5], (v) => v + " ★ or higher") },
    length: { label: "Runtime", choices: pairs([90, 120, 150, 180], (v) => v + " min or less") },
    year: { label: "Release year", choices: pairs(distinct(data.map((e) => e.year)).sort((a, b) => +b - +a)) },
    fav: { label: "Favourites", choices: [["yes", "Favourites only"]] },
    liked: { label: "Liked", choices: [["yes", "Liked viewings only"]] },
    decade: { label: "Release decade", choices: pairs(distinct(data.map((e) => Math.floor(e.year / 10) * 10)).sort((a, b) => +b - +a), (v) => v + "s") },
    watchedYear: { label: "Year logged", choices: pairs(distinct([today().slice(0, 4), ...data.filter((e) => !e.wl && e.watched).map((e) => e.watched.slice(0, 4))]).sort().reverse()) },
    seen: { label: "Diary status", choices: [["yes", "Logged"], ["no", "Not logged"]] },
    collectionStatus: { label: "Film collection", choices: [["any", "Part of a known collection"], ["in-progress", "Collection in progress"], ["completed", "Completed collection"], ["not-started", "Collection not started"]] },
    franchiseId: { label: "Specific franchise", choices: franchises.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(l=>[String(l.id),l.name+(l.catalogue ? " · Catalogue" : "")]) },
    franchiseStatus: { label: "Franchise status", choices: [["any","Part of a franchise"],["in-progress","Franchise in progress"],["completed","Completed franchise"],["not-started","Franchise not started"]] },
    franchiseTitleStatus: { label: "Franchise title status", choices: [["remaining","Remaining"],["next","Next in watch order"],["completed","Completed"],["upcoming","Upcoming"]] },
    completion: { label: "Completion", choices: [["yes", "Completed"], ["no", "Unfinished"]] },
    viewCount: { label: "Diary logs", choices: pairs([2, 3, 5, 10], (v) => v + " or more") },
    tvStatus: { label: "TV status", choices: Object.entries(STATUS) },
  };
  // Retain imported or older filter values, even if not currently in the library.
  for (const [key, field] of Object.entries(fields)) {
    if (saved[key] && !field.choices.some(([v]) => v === String(saved[key]))) {
      const label = key === "franchiseId" ? "Unavailable franchise" : key === "country" ? countryName(saved[key]) : key === "originalLanguage" ? originalLanguageLabel(saved[key]) : key === "language" ? recordedLanguageName(saved[key]) : String(saved[key]);
      field.choices.push([String(saved[key]), label || String(saved[key])]);
    }
  }
  return fields;
}

function activeRules(fields, saved) {
  return Object.keys(fields).filter((key) => saved[key]).map((field) => ({ field, value: String(saved[field]) }));
}

function availableFields(fields, rows, row) {
  return Object.keys(fields).filter((key) =>
    fields[key].choices.length && !rows.some((other) => other !== row && other.field === key));
}

function completeRule(fields, row) {
  return !!row.field && !!fields[row.field]?.choices.some(([v]) => v === row.value);
}

function buildRule(fields, rows, saved = {}) {
  // Retain unknown keys for compatibility, clearing only the known removed rules.
  const rule = { ...saved };
  for (const key of Object.keys(fields)) rule[key] = "";
  for (const row of rows) if (completeRule(fields, row)) rule[row.field] = row.value;
  return rule;
}

function smartTemplates() {
  const year = today().slice(0, 4);
  return [
    { id: "favourites", name: "Favourite films", rule: { kind: "film", fav: "yes" } },
    { id: "top", name: "Top rated", rule: { rating: "4.5" } },
    { id: "short", name: "Short films to watch", rule: { source: "watch", kind: "film", length: "90", seen: "no" } },
    { id: "unwatched", name: "Unwatched watchlist", rule: { source: "watch", seen: "no" } },
    { id: "rewatches", name: "Most rewatched films", rule: { kind: "film", viewCount: "2" } },
    { id: "year", name: "Logged in " + year, rule: { watchedYear: year } },
    { id: "tv", name: "Currently watching", rule: { kind: "tv", tvStatus: "watching" } },
    { id: "international", name: "Non-English watchlist", rule: { source: "watch", originalLanguage: "non-en" } },
    { id: "collection-watchlist", name: "Collection films to watch", rule: { source: "watch", kind: "film", seen: "no", collectionStatus: "in-progress" } },
    { id: "franchise-watchlist", name: "Franchise titles to watch", rule: { source:"watch", franchiseTitleStatus:"remaining" } },
    { id: "franchise-next", name: "Next in franchise watch order", rule: { franchiseTitleStatus:"next" } },
    { id: "english", name: "English-language watchlist", rule: { source: "watch", originalLanguage: "en" } },
  ];
}

export { smartTemplates, ruleFields, activeRules, availableFields, completeRule, buildRule };
