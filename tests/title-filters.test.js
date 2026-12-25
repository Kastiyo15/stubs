import test from "node:test";
import assert from "node:assert/strict";
import { FILTERS, TITLE_FILTERS, activeFilters, filterOptions, matchesFilter, matchesFilters } from "../js/core/title-filters.js";

const film = (more = {}) => ({ kind: "film", year: 2019, runtime: 100, tmdb: 5, countries: [], languages: [], originalLanguage: "", genres: [], tags: [], review: "", ...more });

test("Title filters are a subset of the shared filter list", () => {
  for (const k of TITLE_FILTERS) assert.ok(FILTERS[k], k);
});

test("Runtime bands apply to films only and ignore unknown runtimes", () => {
  assert.ok(matchesFilter(film({ runtime: 89 }), "runtime", "short"));
  assert.ok(matchesFilter(film({ runtime: 90 }), "runtime", "medium"));
  assert.ok(matchesFilter(film({ runtime: 120 }), "runtime", "long"));
  assert.ok(!matchesFilter(film({ runtime: 0 }), "runtime", "short"));
  assert.ok(!matchesFilter(film({ kind: "tv", runtime: 45 }), "runtime", "short"));
});

test("TMDB score uses the supplied cache and never matches unknown scores", () => {
  const score = (e) => ({ 5: 7.4, 6: 5.1 })[e.tmdb];
  assert.ok(matchesFilter(film({ tmdb: 5 }), "score", "7", score));
  assert.ok(!matchesFilter(film({ tmdb: 5 }), "score", "8", score));
  assert.ok(!matchesFilter(film({ tmdb: 9 }), "score", "6", score));
  assert.ok(!matchesFilter(film({ tmdb: 0 }), "score", "6", () => 9));
  assert.ok(!matchesFilter(film(), "score", "6"));
});

test("Country, language, release year and review filters", () => {
  const e = film({ countries: ["United Kingdom"], languages: ["French"], originalLanguage: "fr", review: " Great " });
  assert.ok(matchesFilter(e, "countries", "United Kingdom"));
  assert.ok(matchesFilter(e, "countries", "GB"));
  assert.ok(!matchesFilter(e, "countries", "unknown"));
  assert.ok(matchesFilter(e, "languages", "French"));
  assert.ok(matchesFilter(e, "originalLanguage", "fr"));
  assert.ok(matchesFilter(e, "originalLanguage", "non-en"));
  assert.ok(matchesFilter(film(), "originalLanguage", "unknown"));
  assert.ok(matchesFilter(e, "release", "2019"));
  assert.ok(matchesFilter(e, "review", "yes"));
  assert.ok(matchesFilter(film(), "review", "no"));
});

test("Rows missing optional fields do not throw", () => {
  const bare = { kind: "film", year: 2000 };
  for (const k of Object.keys(FILTERS)) assert.doesNotThrow(() => matchesFilter(bare, k, "x"));
  for (const k of Object.keys(FILTERS)) assert.doesNotThrow(() => filterOptions(k, [bare]));
});

test("All active filters must match", () => {
  const e = film({ countries: ["France"], runtime: 130 });
  assert.ok(matchesFilters(e, { countries: "France", runtime: "long" }));
  assert.ok(!matchesFilters(e, { countries: "France", runtime: "short" }));
  assert.ok(matchesFilters(e, {}));
});

test("Options: release years newest first, countries unique and sorted, presets fixed", () => {
  const rows = [film({ year: 2001, countries: ["France", "Italy"] }), film({ year: 2020, countries: ["France"] }), film({ year: 0 })];
  assert.deepEqual(filterOptions("release", rows).map((o) => o[0]), ["2020", "2001"]);
  assert.deepEqual(filterOptions("countries", rows).map((o) => o[0]), ["France", "Italy"]);
  assert.equal(filterOptions("runtime", rows).length, 3);
  const langs = filterOptions("originalLanguage", [film({ originalLanguage: "fr" }), film({ originalLanguage: "ja" })]);
  assert.deepEqual(langs.slice(-2).map((o) => o[0]), ["non-en", "unknown"]);
});

test("Active filter labels use friendly preset names", () => {
  assert.deepEqual(activeFilters({ runtime: "long", countries: "France" }), [["runtime", "120+ min"], ["countries", "France"]]);
});
