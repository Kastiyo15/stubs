import test from "node:test";
import assert from "node:assert/strict";
import { fillLocation, knownLocation, locationFromResult, locationText } from "../js/core/title-location.js";
import { candidateTitle, candidateFromItem, fromResult } from "../js/core/title-candidates.js";
import { norm, uniq } from "../js/core/library.js";
import { normItem } from "../js/core/lists.js";

test("Movie search results display original language without guessing country", () => {
  const c = fromResult({ id: 1, title: "Example", original_language: "hi" }, "film");
  assert.equal(locationText(c), "Hindi");
  assert.deepEqual(c.countries, []);
  const saved = norm({ ...candidateTitle(c), id: "x", wl: true });
  assert.equal(saved.originalLanguage, "hi");
  assert.deepEqual(saved.languages, ["Hindi"]);
  assert.deepEqual(saved.countries, []);
});

test("TV country codes become names; production/origin duplicates are removed", () => {
  const m = locationFromResult({ origin_country: ["GB", "US"],
    production_countries: [{ iso_3166_1: "US", name: "United States of America" }],
    original_language: "en" });
  assert.deepEqual(m.countries, ["United States", "United Kingdom"]);
  assert.equal(locationText(m), "United States, United Kingdom · English");
  assert.equal(locationText(m, true), "United States +1 · English");
});

test("Original language is not inferred from country or other spoken languages", () => {
  assert.equal(locationText(locationFromResult({origin_country: ["JP"], original_language:"xx", spoken_languages:[{iso_639_1:"en"}]})), "Japan");
  assert.deepEqual(knownLocation({}), {});
});

test("Backfill preserves personal tags and viewing data; new metadata fills only missing fields", () => {
  const entry = norm({ id: "old", title: "Title", rating: 4, watched: "2026-12-01", countries: ["Canada"], languages: ["French"] });
  assert.ok(fillLocation(entry, locationFromResult({ origin_country: ["US"], original_language: "en" })));
  assert.deepEqual(entry.countries, ["Canada"]);
  assert.deepEqual(entry.languages, ["French"]);
  assert.equal(entry.originalLanguage, "en");
  assert.equal(entry.rating, 4);
  assert.equal(entry.watched, "2026-12-01");
  assert.equal(fillLocation(entry, {countries:["United States"],originalLanguage:"en"}), false);
});

test("Country and language survive custom-list and candidate conversion", () => {
  const c = fromResult({ id: 8, name: "Example", origin_country: ["KR"], original_language: "ko" }, "tv");
  const item = normItem(candidateTitle(c));
  assert.equal(locationText(candidateFromItem(item)), "South Korea · Korean");
  assert.equal(norm({ ...item, id:"log" }).originalLanguage, "ko");
});
