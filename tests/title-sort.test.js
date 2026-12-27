import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PAGE_SORTS, SORT_LABELS, compareTitles } from "../js/core/title-sort.js";

const ids = (rows, key, score) => rows.slice().sort(compareTitles(key, score)).map((e) => e.id);
const rows = [
  { id: "a", title: "Alpha", year: 2001, rating: 4, runtime: 100, tmdb: 1, last: "2024-02-01", firstSeen: "2020-01-01", added: 30, views: 1 },
  { id: "b", title: "Bravo", year: 2015, rating: 0, runtime: 0, tmdb: 2, last: "", firstSeen: "", added: 10, views: 0 },
  { id: "c", title: "Charlie", year: 0, rating: 2.5, runtime: 150, tmdb: 3, last: "2025-01-01", firstSeen: "2019-05-05", added: 20, views: 3 },
];
const score = (e) => ({ 1: 7, 2: undefined, 3: 8.1 })[e.tmdb];

test("Every key used by a page has a label and a comparator", () => {
  for (const keys of Object.values(PAGE_SORTS)) for (const k of keys) {
    assert.ok(SORT_LABELS[k], k);
    assert.notEqual(compareTitles(k).toString(), compareTitles("nope").toString(), k);
  }
});

test("Ascending and descending keys are true opposites for known values", () => {
  assert.deepEqual(ids(rows, "title"), ["a", "b", "c"]);
  assert.deepEqual(ids(rows, "title-desc"), ["c", "b", "a"]);
  assert.deepEqual(ids(rows, "runtime"), ["a", "c", "b"]);
  assert.deepEqual(ids(rows, "runtime-desc"), ["c", "a", "b"]);
  assert.deepEqual(ids(rows, "score", score), ["c", "a", "b"]);
  assert.deepEqual(ids(rows, "score-asc", score), ["a", "c", "b"]);
});

test("Unrated, unknown year and unlogged titles sort last in both directions", () => {
  assert.deepEqual(ids(rows, "rating"), ["a", "c", "b"]);
  assert.deepEqual(ids(rows, "rating-asc"), ["c", "a", "b"]);
  assert.deepEqual(ids(rows, "year"), ["b", "a", "c"]);
  assert.deepEqual(ids(rows, "year-asc"), ["a", "b", "c"]);
  assert.deepEqual(ids(rows, "recent"), ["c", "a", "b"]);
  assert.deepEqual(ids(rows, "first"), ["c", "a", "b"]);
});

test("Added and most-logged order", () => {
  assert.deepEqual(ids(rows, "added"), ["a", "c", "b"]);
  assert.deepEqual(ids(rows, "added-asc"), ["b", "c", "a"]);
  assert.deepEqual(ids(rows, "views"), ["c", "a", "b"]);
});

test("Diary entries sort by watched date when they have no log summary", () => {
  const d = [{ id: "x", watched: "2024-01-01" }, { id: "y", watched: "2025-01-01" }];
  assert.deepEqual(ids(d, "recent"), ["y", "x"]);
  assert.deepEqual(ids(d, "first"), ["x", "y"]);
});

test("Sort selects in index.html match the shared lists", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const read = (id) => {
    const block = html.match(new RegExp('<select id="' + id + '"[^>]*>([\\s\\S]*?)</select\\s*>'))[1];
    return [...block.matchAll(/<option value="([^"]+)"([^>]*)>([^<]*)</g)].filter((m) => m[1] !== "manual");
  };
  for (const [id, page] of [["sort", "diary"], ["wsort", "watch"], ["seensort", "watched"], ["smart-sort", "list"]]) {
    const options = read(id);
    assert.deepEqual(options.map((m) => m[1]), PAGE_SORTS[page], id);
    assert.deepEqual(options.map((m) => m[3]), PAGE_SORTS[page].map((k) => SORT_LABELS[k]), id);
  }
});
