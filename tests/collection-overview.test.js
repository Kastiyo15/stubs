import test from "node:test";
import assert from "node:assert/strict";
import { collectionDisplayStatus, filterCollections, hasCollectionWatchlist, hiddenCollectionIds } from "../js/core/collection-overview.js";
import { collectionIndex, collectionProgress, normalizeCollection } from "../js/core/collection-model.js";
import { collectionSnapshot } from "../js/services/collections.js";
import { createCollectionCache } from "../js/services/collection-cache.js";
import { norm } from "../js/core/library.js";

const progress = { id: 1, name: "Éclipse Collection", status: "in-progress", total: 4, watched: 3, remaining: 1, percent: 75, averageRating: 4.5, parts: [
  { title: "The Beginning", watched: true }, { title: "Part Two", watchlisted: true }, { title: "Future Film", release: "upcoming" }, { title: "Film Four" }, { title: "Film Five" },
] };
const completed = { id: 2, name: "Aftermath Collection", status: "completed", total: 2, watched: 2, remaining: 0, percent: 100, averageRating: 3.5, parts: [{ title: "Aftermath" }, { title: "Aftermath Two" }] };
const notStarted = { id: 3, name: "Voyage Collection", status: "not-started", total: 2, watched: 0, remaining: 2, percent: 0, averageRating: null, parts: [{ title: "A Voyage" }, { title: "Future Voyage", watchlisted: true, release: "upcoming" }] };
const pending = { id: 4, name: "Beta Collection", parts: null, watchlistedSeed: true };
const close = { id: 5, name: "Closer Collection", status: "in-progress", total: 3, watched: 2, remaining: 1, percent: 67, averageRating: 5, parts: [{ title: "Closer" }, { title: "Closer Two" }, { title: "Closer Three" }] };
const rows = [notStarted, close, completed, pending, progress];
const ids = result => result.map(c => c.id);

test("Collection filtering differentiates status, pending details and watchlist intent including future films", () => {
  assert.deepEqual(ids(filterCollections(rows, { filter: "in-progress" })), [1, 5]);
  assert.deepEqual(ids(filterCollections(rows, { filter: "completed" })), [2]);
  assert.deepEqual(ids(filterCollections(rows, { filter: "not-started" })), [3]);
  assert.deepEqual(ids(filterCollections(rows, { filter: "watchlisted" })), [1, 3, 4]);
  assert.equal(collectionDisplayStatus(pending), "pending");
  assert.equal(hasCollectionWatchlist({ parts: [{ watched: true, watchlisted: true }] }), false);
  assert.equal(collectionDisplayStatus({ ...completed, total: 0 }), "not-started");
});

test("Search matches collection names and constituent films, including accents; no title matching for progress", () => {
  assert.deepEqual(ids(filterCollections(rows, { query: "eclipse" })), [1]);
  assert.deepEqual(ids(filterCollections(rows, { query: "part two" })), [1]);
  assert.deepEqual(ids(filterCollections(rows, { query: " FUTURE " })), [1, 3]);
  assert.deepEqual(filterCollections(rows, { query: "unknown" }), []);
});

test("Sort orders keep unloaded or unrated items from being treated as real zeroes", () => {
  assert.deepEqual(ids(filterCollections(rows)), [1, 5, 3, 2, 4]);
  assert.deepEqual(ids(filterCollections(rows, { sort: "name" })), [2, 4, 5, 1, 3]);
  assert.deepEqual(ids(filterCollections(rows, { sort: "progress" })), [2, 1, 5, 3, 4]);
  assert.deepEqual(ids(filterCollections(rows, { sort: "rating" })), [5, 1, 2, 4, 3]);
  assert.deepEqual(ids(filterCollections(rows, { sort: "remaining" })), [2, 5, 1, 3, 4]);
  assert.deepEqual(ids(filterCollections(rows, { sort: "size" })), [1, 5, 2, 3, 4]);
});

test("Hidden collections are excluded even from search/status filters and can be restored from Hidden", () => {
  const hidden = hiddenCollectionIds([1, "2", -4, 1, null, true]);
  assert.deepEqual([...hidden], [1, 2]);
  assert.deepEqual(ids(filterCollections(rows, { hidden })), [5, 3, 4]);
  assert.deepEqual(ids(filterCollections(rows, { hidden, filter: "hidden" })), [1, 2]);
  assert.deepEqual(filterCollections(rows, { hidden, query: "eclipse" }), []);
  hidden.delete(1);
  assert.deepEqual(ids(filterCollections(rows, { hidden, query: "eclipse" })), [1]);
  assert.deepEqual(ids(rows), [3, 5, 2, 4, 1]); // no mutation
});

test("Collection progress accepts a shared index and remains identical with rewatches", () => {
  const model = normalizeCollection({ id: 42, name: "Collection", parts: [{ id: 11, title: "One", release_date: "2020-01-01" }, { id: 12, title: "Two", release_date: "2021-02-01" }] });
  const logs = [
    norm({ id: "1", kind: "film", tmdb: 11, title: "One", rating: 5, watched: "2023-01-01" }),
    norm({ id: "2", kind: "film", tmdb: 11, title: "One", rating: 3, watched: "2024-01-01" }),
    norm({ id: "3", kind: "film", tmdb: 12, title: "Two", wl: true }),
  ];
  assert.deepEqual(collectionProgress(model, collectionIndex(logs)), collectionProgress(model, logs));
  assert.equal(collectionProgress(model, logs).averageRating, 3);
});

test("An unresolved collection retains watchlist intent but not fictional progress", () => {
  const records = new Map(), storage = { getItem: k => records.get(k) ?? null, setItem: (k, v) => records.set(k, v) };
  const cache = createCollectionCache({ storage: () => storage });
  cache.observe("/movie/11", { id: 11, belongs_to_collection: { id: 42, name: "Pending Collection" } });
  const wl = norm({ id: "w", kind: "film", tmdb: 11, title: "One", wl: true });
  const s = collectionSnapshot([wl], cache);
  assert.equal(s.collections[0].parts, null);
  assert.equal(s.collections[0].watchlistedSeed, true);
  assert.equal(s.collections[0].watched, undefined);
  assert.equal(hasCollectionWatchlist(s.collections[0]), true);
  const v = norm({ id: "v", kind: "film", tmdb: 11, title: "One" });
  assert.equal(collectionSnapshot([wl, v], cache).collections[0].watchlistedSeed, false);
});
