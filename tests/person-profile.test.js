import test from "node:test";
import assert from "node:assert/strict";
import { norm } from "../js/core/library.js";
import { matchPerson, personAge, personSummary, titleCredit } from "../js/core/person-profile.js";

const entry = (id, more = {}) => norm({ id, title: "Example", year: 2020, kind: "film", tmdb: 12, watched: "2025-01-01", rating: 4.5, cast: ["Rae Example"], directors: ["Pat Example"], ...more });

test("Person stats count unique titles, use latest rated viewing, and exclude unrated values", () => {
  const entries = [entry("old"), entry("new", { watched: "2026-01-01", rating: 0 }),
    entry("other", { tmdb: 13, title: "Other", rating: 3 }), entry("unrated", { tmdb: 14, title: "Unrated", rating: 0 }),
    entry("unrelated", { tmdb: 15, cast: [], rating: 5 })];
  const s = personSummary(entries, "rae example", "cast");
  assert.equal(s.titles.length, 3);
  assert.equal(s.ratedCount, 2);
  assert.equal(s.average, "3.8");
  assert.equal(s.best.id, "old");
  assert.equal(personSummary([], "Rae Example", "cast").average, null);
  assert.equal(personSummary(entries.filter(e => e.watched.startsWith("2026")), "Rae Example", "cast", entries).ratedCount, 0);
});

test("Person matching rejects near names and ambiguous exact names unless known credits resolve them", () => {
  const a = { id: 1, name: "Rae Example", known_for: [{ media_type: "movie", id: 12 }] };
  const b = { id: 2, name: "Rae Example", known_for: [{ media_type: "tv", id: 12 }] };
  assert.equal(matchPerson([a, b], "Rae Example", [entry("x")]), a);
  assert.equal(matchPerson([a, b], "Rae Example", []), null);
  assert.equal(matchPerson([a], "Rae Examples", []), null);
  assert.equal(matchPerson([a], "rae example", []), a);
});

test("Age uses actual birthday and death date and rejects malformed dates", () => {
  const now = new Date("2026-12-24T00:00:00Z");
  assert.equal(personAge("2000-12-25", "", now), 25);
  assert.equal(personAge("2000-12-24", "", now), 26);
  assert.equal(personAge("1950-01-01", "2000-01-01", now), 50);
  assert.equal(personAge("2000-02-30", "", now), null);
  assert.equal(personAge("2027-01-01", "", now), null);
});

test("Credit labels respect media identity, role, and ambiguity for legacy records", () => {
  const movie = { id: 12, media_type: "movie", title: "Example", release_date: "2020-01-01", character: "Hero" };
  const credits = { cast: [movie, { ...movie, media_type: "tv", character: "Incorrect" }], crew: [{ ...movie, job: "Director" }, { ...movie, job: "Producer" }] };
  assert.equal(titleCredit(entry("x"), credits, "cast"), "Hero");
  assert.equal(titleCredit(entry("x"), credits, "directors"), "Director");
  assert.equal(titleCredit(entry("x", { tmdb: 42 }), credits, "cast"), "");
  assert.equal(titleCredit(entry("x", { tmdb: 0 }), credits, "cast"), "Hero");
  credits.cast.push({ ...movie, id: 42, character: "Another" });
  assert.equal(titleCredit(entry("x", { tmdb: 0 }), credits, "cast"), "");
});
