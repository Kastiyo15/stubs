import test from "node:test";
import assert from "node:assert/strict";
import { normList } from "../js/core/lists.js";
import {
  matchingRows, ruleSummary, ruleIcon, listArtwork, matchesSearch, compareLists, copyName,
} from "../js/core/smart-list-model.js";

const entry = (id, extra = {}) => ({
  id, title: id, kind: "film", year: 2025, watched: "2026-12-20", rating: 4.5,
  runtime: 85, genres: ["Sci-Fi"], tags: ["Comfort"], fav: true, wl: false, ...extra,
});
const entries = [
  entry("a", { tmdb: 1, po: "/a.jpg", bd: "/a-b.jpg" }),
  entry("a-rewatch", { tmdb: 1, po: "/a.jpg", watched: "2025-01-01" }),
  entry("b", { tmdb: 2, po: "/b.jpg", wl: true, rating: 0, fav: false }),
  entry("c", { runtime: 0, rating: 3, fav: false }),
  entry("d", { kind: "tv", year: 2020, genres: ["Drama"], tags: [] }),
];

test("Existing Smart List rules preserve AND matching and watchlist/diary sources", () => {
  assert.deepEqual(matchingRows({ source: "diary", kind: "film", genre: "Sci-Fi", tag: "Comfort",
    rating: "4.5", length: "90", fav: "yes", year: "2025" }, entries).map(e => e.id), ["a", "a-rewatch"]);
  assert.deepEqual(matchingRows({ source: "watch", length: "90" }, entries).map(e => e.id), ["b"]);
  assert.equal(matchingRows({ length: "90" }, entries).some(e => e.id === "c"), false);
  assert.equal(entries[1].id, "a-rewatch"); // Input is not mutated by sort.
});

test("Artwork does not duplicate rewatched titles and uses backdrop for single match", () => {
  assert.deepEqual(listArtwork(entries), [
    { path: "/a.jpg", backdrop: false }, { path: "/b.jpg", backdrop: false },
  ]);
  assert.deepEqual(listArtwork(entries.slice(0, 2)), [{ path: "/a-b.jpg", backdrop: true }]);
  assert.deepEqual(listArtwork([entries[3]]), []);
  assert.deepEqual(listArtwork([entry("x", { bd: "/x.jpg" })]), [{ path: "/x.jpg", backdrop: true }]);
});

test("Rule summaries describe active rules and are searchable", () => {
  const l = { name: "Short evening picks", rule: { source: "watch", length: 90, tag: "Comfort" } };
  assert.equal(ruleSummary(l.rule), "Watchlist · Tag: Comfort · Up to 90 min");
  assert.equal(ruleSummary({}), "All diary and watchlist entries");
  assert.equal(ruleIcon(l.rule), "clock");
  assert.ok(matchesSearch(l, entries, "comfort"));
  assert.ok(matchesSearch(l, entries, "short evening"));
  assert.ok(matchesSearch(l, entries, "a-rewatch"));
  assert.equal(matchesSearch(l, entries, "missing"), false);
});

test("Pinned Smart Lists sort first; remaining lists honor sort choice", () => {
  const rows = [
    { l: { name: "A", u: 3 }, size: 9, progress: 20 },
    { l: { name: "B", u: 1 }, size: 2, progress: 100 },
    { l: { name: "Z", u: 2, pinned: true }, size: 0, progress: 0 },
  ];
  assert.deepEqual([...rows].sort((a,b) => compareLists(a,b,"name")).map(r => r.l.name), ["Z","A","B"]);
  assert.deepEqual([...rows].sort((a,b) => compareLists(a,b,"size")).map(r => r.l.name), ["Z","A","B"]);
  assert.deepEqual([...rows].sort((a,b) => compareLists(a,b,"progress")).map(r => r.l.name), ["Z","B","A"]);
  assert.deepEqual([...rows].sort((a,b) => compareLists(a,b,"recent")).map(r => r.l.name), ["Z","A","B"]);
});

test("Pin survives list normalization, while unpinned and custom lists preserve their format", () => {
  const l = { id: "s", name: "Smart", rule: { year: "1970" }, pinned: true };
  const normalized = normList(l);
  assert.equal(normalized.pinned, true);
  assert.deepEqual(normalized.rule, l.rule);
  assert.equal(Object.hasOwn(normList({ ...l, pinned: false }), "pinned"), false);
  assert.equal(Object.hasOwn(normList({ id: "c", name: "Custom", pinned: true }), "pinned"), false);
});

test("Duplicate names are unique, case insensitive and bounded to 80 characters", () => {
  assert.equal(copyName("Favorites", [{ name: "favorites (COPY)" }]), "Favorites (copy 2)");
  assert.equal(copyName("x".repeat(80), []).length, 80);
});
