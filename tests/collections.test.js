import test from "node:test";
import assert from "node:assert/strict";
import { collectionId, collectionProgress, linkedMovieIds, normalizeCollection } from "../js/core/collection-model.js";
import { norm } from "../js/core/library.js";
import { createCollectionCache, COLLECTION_TTL, MEMBERSHIP_TTL } from "../js/services/collection-cache.js";
import { collectionSnapshot, scanCollectionMetadata } from "../js/services/collections.js";
import { appState } from "../js/core/state.js";
import { tmdb } from "../js/services/tmdb.js";

const ref = { id: 999, name: "Example Collection", poster_path: "/cover.jpg", backdrop_path: "/wide.jpg" };
const part = (id, release_date, title = "Film " + id) => ({ id, release_date, title, media_type: "movie", poster_path: "/poster.jpg" });
const data = { ...ref, overview: "The overview", parts: [
  part(4, "2030-01-01"), part(3, ""), part(2, "2021-01-01"), part(1, "2019-01-01"),
  part(2, "2021-01-01"), { id: 5, title: "Wrong type", media_type: "tv" },
  { id: 0, title: "Invalid" },
] };
const collection = normalizeCollection(data);
const row = (id, tmdb, extra = {}) => norm({ id, tmdb, kind: "film", title: "Film " + tmdb, ...extra });
function storageFixture() {
  const records = new Map();
  return { records, getItem: key => records.get(key) ?? null, setItem: (key, value) => records.set(key, value) };
}
function fixture() {
  const storage = storageFixture();
  let clock = 100;
  const cache = createCollectionCache({ storage: () => storage, now: () => clock });
  return { storage, cache, advance: ms => { clock += ms; } };
}

test("Normalize movie-only members; deduplicate by TMDB ID and sort by release date", () => {
  assert.deepEqual(collection.parts.map(p => p.id), [1, 2, 4, 3]);
  assert.equal(collection.parts[0].year, 2019);
  assert.equal(collection.po, "/cover.jpg");
  assert.deepEqual(normalizeCollection(collection), collection);
  assert.equal(normalizeCollection({ ...ref, parts: null }), null);
  assert.equal(collectionId(true), 0);
  assert.equal(collectionId(-3), 0);
  assert.equal(collectionId("123"), 123);
});

test("Progress is based on unique movie IDs, latest rated viewing, and released films only", () => {
  const rows = [
    row("a", 1, { watched: "2020-01-01", rating: 4 }),
    row("b", 1, { watched: "2024-01-01", rating: 2 }),
    row("c", 1, { watched: "2025-01-01", rating: 0 }),
    row("d", 2, { wl: true }),
    row("e", 4, { rating: 5, watched: "2025-01-01" }),
    row("tv", 2, { kind: "tv", rating: 5 }),
    row("legacy", 0, { title: "Film 2", year: 2021, rating: 5 }),
  ];
  const before = JSON.stringify(rows);
  const s = collectionProgress(collection, rows, "2026-12-24");
  assert.equal(s.watched, 1);
  assert.equal(s.total, 2);
  assert.equal(s.percent, 50);
  assert.equal(s.averageRating, 2);
  assert.equal(s.watchlisted, 1);
  assert.equal(s.unknown, 1);
  assert.equal(s.upcoming, 1);
  assert.equal(s.next.id, 2);
  assert.equal(s.status, "in-progress");
  assert.deepEqual(s.addable, []);
  assert.equal(JSON.stringify(rows), before);
  const next = collectionProgress(collection, [...rows, row("log", 2, { watched: "2026-12-24", rating: 5 })], "2026-12-24");
  assert.equal(next.percent, 100);
  assert.equal(next.averageRating, 3.5);
  assert.equal(next.status, "completed");
  assert.equal(next.watchlisted, 0);
  const deleted = collectionProgress(collection, rows.filter(e => e.tmdb !== 1), "2026-12-24");
  assert.equal(deleted.watched, 0);
  assert.equal(deleted.status, "not-started");
});

test("An undated release counts only when a diary entry establishes availability; no zero-part completion", () => {
  const onlyUnknown = normalizeCollection({ ...ref, parts: [part(3, "")] });
  assert.equal(collectionProgress(onlyUnknown, []).total, 0);
  assert.equal(collectionProgress(onlyUnknown, []).status, "not-started");
  assert.equal(collectionProgress(onlyUnknown, [row("w", 3, { wl: true })]).total, 0);
  assert.equal(collectionProgress(onlyUnknown, [row("log", 3)]).percent, 100);
});

test("Track only unique linked movie IDs; TV and unlinked titles do not enter collection scan", () => {
  assert.deepEqual(linkedMovieIds([row("one", 2), row("rewatch", 2), row("wl", 3, { wl: true }),
    row("tv", 1, { kind: "tv" }), row("legacy", 0)]), [2, 3]);
});

test("Cache distinguishes unknown, explicit no-collection and positive membership; never cache partial data", () => {
  const { cache } = fixture();
  assert.equal(cache.membership(1), undefined);
  assert.equal(cache.observe("/movie/1", { id: 1 }), false);
  assert.equal(cache.observe("/movie/1", { id: 9, belongs_to_collection: ref }), false);
  assert.equal(cache.observe("/tv/1", { id: 1, belongs_to_collection: ref }), false);
  assert.equal(cache.observe("/movie/1", { id: 1, belongs_to_collection: {} }), false);
  assert.equal(cache.observe("/movie/1", { id: 1, belongs_to_collection: null }), true);
  assert.equal(cache.membership(1).value, null);
  assert.equal(cache.membership(1).fresh, true);
  assert.equal(cache.observe("/movie/2", { id: 2, belongs_to_collection: ref }), true);
  assert.equal(cache.membership(2).value.id, ref.id);
  assert.equal(cache.observe("/collection/999", data), true);
  // Collection parts can fill missing memberships but cannot replace fresh movie checks.
  assert.equal(cache.membership(1).value, null);
  assert.equal(cache.membership(3).value.id, ref.id);
  assert.equal(cache.collection(999).value.parts.length, 4);
});

test("Cache persists across reload; stale facts remain available but require refresh", () => {
  const { cache, storage, advance } = fixture();
  cache.observe("/movie/1", { id: 1, belongs_to_collection: ref });
  cache.observe("/collection/999", data);
  const reloaded = createCollectionCache({ storage: () => storage, now: () => 101 });
  assert.equal(reloaded.membership(1).value.id, 999);
  assert.equal(reloaded.collection(999).fresh, true);
  advance(COLLECTION_TTL);
  assert.equal(cache.collection(999).fresh, false);
  assert.equal(cache.membership(1).fresh, true);
  advance(MEMBERSHIP_TTL);
  assert.equal(cache.membership(1).fresh, false);
  assert.equal(cache.collection(999).value.name, ref.name);
  storage.setItem("stubs:collection:v1:movie:9", "not json");
  assert.equal(cache.membership(9), undefined);
});

test("Quota failure leaves a usable session cache without touching diary storage", () => {
  const cache = createCollectionCache({ storage: () => ({getItem: () => null, setItem: () => { throw Error("quota"); }}) });
  assert.equal(cache.observe("/movie/1", { id: 1, belongs_to_collection: ref }), true);
  assert.equal(cache.membership(1).value.id, 999);
  assert.equal(cache.persistent, false);
});

test("Snapshot derives collections from the current library even without network access", () => {
  const { cache } = fixture();
  cache.observe("/movie/1", { id: 1, belongs_to_collection: ref });
  let s = collectionSnapshot([row("log", 1)], cache);
  assert.equal(s.found, 1);
  assert.equal(s.ready, 0);
  assert.equal(s.collections[0].parts, null);
  cache.observe("/collection/999", data);
  s = collectionSnapshot([row("log", 1), row("watch", 2, { wl: true }), row("legacy", 0)], cache);
  assert.equal(s.ready, 1);
  assert.equal(s.checked, 2);
  assert.equal(s.collections[0].watched, 1);
  assert.equal(s.unlinked, 1);
  assert.equal(collectionSnapshot([], cache).found, 0);
});

test("Scan resolves members once, loads one collection, skips TV/rewatches and makes no repeat calls", async () => {
  const { cache } = fixture(), calls = [];
  const rows = [row("1", 1), row("rewatch", 1), row("watch", 2, { wl: true }), row("no", 6),
    row("tv", 8, { kind: "tv" })];
  const request = async path => {
    calls.push(path);
    if (path === "/movie/1") return { id: 1, belongs_to_collection: ref };
    if (path === "/collection/999") return data;
    if (path === "/movie/6") return { id: 6, belongs_to_collection: null };
    throw Error("Unexpected request");
  };
  const result = await scanCollectionMetadata(rows, { cache, request, pause: async () => {} });
  assert.deepEqual(calls, ["/movie/1", "/collection/999", "/movie/6"]);
  assert.equal(result.succeeded, 3);
  assert.equal(collectionSnapshot(rows, cache).pending, 0);
  await scanCollectionMetadata(rows, { cache, request, pause: async () => {} });
  assert.equal(calls.length, 3);
});

test("Scan respects request cap, can resume, and stops on repeated errors without recording false negatives", async () => {
  const rows = [1, 2, 3, 4].map(id => row("r" + id, id));
  const { cache } = fixture();
  const noop = async () => {};
  let n = 0;
  const request = async path => { n++; return { id: Number(path.split("/").at(-1)), belongs_to_collection: null }; };
  const first = await scanCollectionMetadata(rows, { cache, request, limit: 2, pause: noop });
  assert.equal(first.capped, true);
  assert.equal(first.succeeded, 2);
  const second = await scanCollectionMetadata(rows, { cache, request, pause: noop });
  assert.equal(second.succeeded, 2);
  assert.equal(n, 4);
  const fresh = fixture().cache;
  const failed = await scanCollectionMetadata(rows, { cache: fresh, request: async () => { throw Error("network"); }, pause: noop });
  assert.equal(failed.attempted, 3);
  assert.equal(failed.errorLimit, true);
  assert.equal(fresh.membership(1), undefined);
  let stop = false;
  const stopped = await scanCollectionMetadata(rows, { cache: fresh, request, pause: noop, onProgress: () => { stop = true; }, shouldStop: () => stop });
  assert.equal(stopped.stopped, true);
  assert.equal(stopped.attempted, 1);
});

test("Successful ordinary TMDB movie detail calls capture membership; failed requests do not", async () => {
  const storage = storageFixture();
  const originalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;
  const originalConfig = appState.config;
  try {
    globalThis.localStorage = storage;
    appState.config = { tmdb: "fixture" };
    globalThis.fetch = async url => {
      const id = Number(new URL(url).pathname.split("/").at(-1));
      if (id === 12345) return { ok: true, json: async () => ({ id, belongs_to_collection: ref }) };
      return { ok: false, status: 503 };
    };
    await tmdb("/movie/12345", {});
    assert.equal(JSON.parse(storage.getItem("stubs:collection:v1:movie:12345")).value.id, 999);
    await assert.rejects(tmdb("/movie/12346", {}), /503/);
    assert.equal(storage.getItem("stubs:collection:v1:movie:12346"), null);
  } finally {
    globalThis.localStorage = originalStorage;
    globalThis.fetch = originalFetch;
    appState.config = originalConfig;
  }
});
