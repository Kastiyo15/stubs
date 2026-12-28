import test from "node:test";
import assert from "node:assert/strict";
import { suggestionPreview } from "../js/core/suggestion-preview.js";
import { libraryMatch } from "../js/core/title-candidates.js";
import { norm } from "../js/core/library.js";

test("an unsaved title preview only copies public metadata", () => {
  const candidate = { id: 1987, kind: "film", title: "Example", year: 1987,
    po: "/poster.jpg", backdrop: "/backdrop.jpg", genres: ["Action"], lang: "en",
    watched: "2026-12-25", rating: 5, liked: true, review: "Private", wl: true };
  const before = structuredClone(candidate);
  const preview = suggestionPreview(candidate, { runtime: 107, cast: ["Actor"], directors: ["Director"], countries: ["United States"] });
  assert.equal(preview.id, "preview:film:1987");
  assert.equal(preview.tmdb, 1987);
  assert.equal(preview.bd, "/backdrop.jpg");
  assert.equal(preview.po, "/poster.jpg");
  assert.equal(preview.runtime, 107);
  assert.deepEqual(preview.cast, ["Actor"]);
  assert.deepEqual(preview.directors, ["Director"]);
  assert.deepEqual(preview.genres, ["Action"]);
  assert.equal(preview.watched, "");
  assert.equal(preview.rating, 0);
  assert.equal(preview.review, "");
  assert.equal(preview.liked, false);
  assert.equal(preview.wl, false);
  assert.deepEqual(candidate, before);
});

test("film and TV previews use separate identities and match real library entries", () => {
  const film = { id: 42, kind: "film", title: "Example", year: 2020 };
  const tv = { ...film, kind: "tv" };
  assert.notEqual(suggestionPreview(film).id, suggestionPreview(tv).id);
  const saved = norm({ id: "saved", tmdb: 42, kind: "film", title: "Example", year: 2020, rating: 4, watched: "2025-01-01" });
  assert.equal(libraryMatch(film, [saved]).id, "saved");
  assert.equal(libraryMatch(tv, [saved]), undefined);
});
