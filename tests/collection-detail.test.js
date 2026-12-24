import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCollection, collectionProgress, collectionIndex } from "../js/core/collection-model.js";
import { collectionAdditions, collectionTitleRecord, filterCollectionFilms } from "../js/core/collection-detail-model.js";
import { norm } from "../js/core/library.js";
import { createCollectionCache, COLLECTION_TTL } from "../js/services/collection-cache.js";
import { collectionDetail, loadCollectionDetails } from "../js/services/collections.js";

const part = (id, title, release_date) => ({ id, title, release_date, genre_ids: [28, 12], original_language: "en", overview: "Synopsis", vote_average: 7.4, poster_path: "/p.jpg" });
const data = { id: 510, name: "Test Collection", parts: [
  part(4, "Delta", ""), part(3, "Charlie", "2030-01-02"), part(2, "Bravo", "2020-01-01"),
  part(1, "Alpha", "2010-01-01"), part(5, "Echo", "2022-01-01"),
] };
const row = (id, tmdb, more = {}) => norm({ id, tmdb, kind: "film", title: "Title " + tmdb, ...more });
const rows = [row("old", 1, { rating: 3, watched: "2021-01-01" }),
  row("rated", 1, { rating: 4.5, watched: "2023-01-01" }),
  row("recent", 1, { watched: "2024-01-01" }), row("saved", 2, { wl: true }),
  row("tv", 5, { kind: "tv", wl: true }), row("legacy", 0, { title: "Echo", year: 2022 })];
const c = normalizeCollection(data);
const progress = (r = rows) => collectionProgress(c, r, "2026-12-24");
const ids = parts => parts.map(p => p.id);

test("Film filters, release and newest sort preserve unknown releases and unique items", () => {
  const p = progress().parts;
  assert.deepEqual(ids(filterCollectionFilms(p, "all")), [1, 2, 5, 3, 4]);
  assert.deepEqual(ids(filterCollectionFilms(p, "all", "newest")), [3, 5, 2, 1, 4]);
  assert.deepEqual(ids(filterCollectionFilms(p, "all", "title")), [1, 2, 3, 4, 5]);
  assert.deepEqual(ids(filterCollectionFilms(p, "watched")), [1]);
  assert.deepEqual(ids(filterCollectionFilms(p, "remaining")), [2, 5]);
  assert.deepEqual(ids(filterCollectionFilms(p, "watchlisted")), [2]);
  assert.deepEqual(ids(filterCollectionFilms(p, "upcoming")), [3]);
  assert.deepEqual(ids(filterCollectionFilms(p, "all", "rating")), [1, 2, 5, 3, 4]);
  assert.deepEqual(ids(p), [1, 2, 5, 3, 4]);
});
test("Details resolve latest rated log, including repeats, and exact watchlist records", () => {
  const index = collectionIndex(rows);
  assert.equal(index.get(1).record.id, "rated");
  assert.equal(index.get(2).record.id, "saved");
  assert.equal(index.has(5), false);
  assert.equal(progress().parts[0].viewCount, 3);
  assert.equal(progress().averageRating, 4.5);
});
test("Bulk additions skip existing exact film records and release-date unknown/future titles", () => {
  assert.deepEqual(ids(collectionAdditions(progress(), rows)), [5]);
  assert.deepEqual(ids(collectionAdditions(progress(), rows, 3)), [3]);
  assert.deepEqual(ids(collectionAdditions(progress(), rows, 4)), [4]);
  for (const id of [1, 2, 0, -1, 100, "bad"]) assert.deepEqual(collectionAdditions(progress(), rows, id), []);
  const saved = [...rows, collectionTitleRecord(c.parts.find(p => p.id === 5), { id: "new", added: 100 })];
  assert.deepEqual(collectionAdditions(progress(), saved), []);
  assert.equal(progress(saved).watched, 1);
  assert.equal(progress(saved).watchlisted, 2);
  assert.equal(progress(rows).watchlisted, 1); // undo
});
test("Collection records preserve known metadata, strict ID and type, and no fictional viewing", () => {
  assert.deepEqual(normalizeCollection(c), c);
  const p = c.parts[0];
  assert.deepEqual(p.genres, ["Action", "Adventure"]);
  assert.equal(p.originalLanguage, "en");
  const e = collectionTitleRecord(p, { id: "new", added: 5, metadata: { tmdb: 999, kind: "tv", rating: 5, watched: "2025-01-01", review: "unwanted", countries: ["GB"], runtime: 87 } });
  assert.equal(e.tmdb, 1);
  assert.equal(e.kind, "film");
  assert.equal(e.wl, true);
  assert.equal(e.rating, 0);
  assert.equal(e.watched, "");
  assert.equal(e.review, "");
  assert.equal(e.runtime, 87);
  assert.deepEqual(e.countries, ["United Kingdom"]);
  assert.equal(e.originalLanguage, "en");
});
test("Load pending metadata once, preserve cached facts during a failing refresh, and open after deletion", async () => {
  let clock = 100, n = 0;
  const records = new Map();
  const cache = createCollectionCache({ now: () => clock, storage: () => ({ getItem: k => records.get(k) || null, setItem: (k,v) => records.set(k,v) }) });
  cache.observe("/movie/1", { id: 1, belongs_to_collection: data });
  assert.equal(collectionDetail(510, rows, cache).parts, null);
  const request = async path => { assert.equal(path, "/collection/510"); n++; return data; };
  await loadCollectionDetails(510, { cache, request });
  await loadCollectionDetails(510, { cache, request });
  assert.equal(n, 1);
  assert.equal(collectionDetail(510, [], cache).watched, 0);
  clock += COLLECTION_TTL;
  await assert.rejects(loadCollectionDetails(510, { cache, request: async () => { throw Error("offline"); } }), /offline/);
  assert.equal(collectionDetail(510, rows, cache).parts.length, 5);
  assert.equal(collectionDetail(510, rows, cache).fresh, false);
});
