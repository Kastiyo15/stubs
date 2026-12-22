import test from "node:test";
import assert from "node:assert/strict";
import { merge, sig } from "../js/core/merge.js";
import { diaryJSON, readDiary } from "../js/core/diary-file.js";
import { creditsFor, updateCast, needsCast } from "../js/core/credits.js";
import { seasonInfo } from "../js/core/season-data.js";

test("Large Unicode diaries preserve lists, deletion dates and review text", () => {
  const data = {
    entries: Array.from({ length: 410 }, (_, i) => ({
      id: String(i),
      title: "电影 " + i,
      review: "★".repeat(1024),
    })),
    lists: [{ id: "favourites" }],
    tomb: { removed: 5 },
  };
  const json = diaryJSON(data);
  assert.ok(Buffer.byteLength(json) > 1024 * 1024);
  assert.deepEqual(readDiary(json), data);
});

test("Earlier diaries can omit lists and deletions", () => {
  assert.deepEqual(readDiary('{"entries":[]}'), { entries: [], lists: [], tomb: {} });
});

test("Malformed remote data stops sync before merging", () => {
  const entry = { id: "1", title: "A" };
  for (const data of [
    { entries: [entry, entry] },
    { entries: [{ id: "2" }] },
    { entries: [], lists: [{}] },
    { entries: [], tomb: { deleted: "yesterday" } },
  ])
    assert.throws(() => readDiary(JSON.stringify(data)), /invalid diary/);
  assert.throws(() => readDiary("{"), /invalid diary/);
});

test("Merge preserves ties, newer changes and later deletions", () => {
  const first = {
    entries: [
      { id: "a", u: 5, title: "Original" },
      { id: "b", u: 1 },
    ],
    lists: [{ id: "c", u: 3 }],
    tomb: { a: 5, b: 2 },
  };
  const second = {
    entries: [
      { id: "a", u: 5, title: "Other" },
      { id: "b", u: 4 },
    ],
    lists: [],
    tomb: { a: 3, c: 4 },
  };
  const result = merge(first, second);
  assert.deepEqual(result, {
    entries: [first.entries[0], second.entries[1]],
    lists: [],
    tomb: { a: 5, b: 2, c: 4 },
  });
  assert.deepEqual(first.tomb, { a: 5, b: 2 });
  assert.deepEqual(merge(result, second), result);
  assert.equal(sig(result), sig({ ...result, entries: [...result.entries].reverse() }));
});

test("Season picker uses known season numbers without specials or invented gaps", () => {
  const show = {};
  const seasons = [3, 0, 1, 3].map((season_number) => ({ season_number }));
  assert.ok(seasonInfo(show, { seasons, number_of_seasons: 8 }));
  assert.deepEqual(show.availableSeasons, [1, 3]);
  assert.ok(seasonInfo(show, { number_of_seasons: 1 }));
  assert.equal(seasonInfo(show, {}), false);
  assert.deepEqual(show.availableSeasons, [1]);
});

test("Partial TV credits remain eligible for a full cast refresh", () => {
  const entry = { kind: "tv", tmdb: 10, cast: [] };
  const show = { credits: { cast: [{ name: "A" }] } };
  updateCast(entry, creditsFor(show, true));
  assert.equal(needsCast(entry), true);
  show.aggregate_credits = { cast: [{ name: "A" }, { name: "B" }] };
  updateCast(entry, creditsFor(show, true));
  assert.deepEqual(entry.cast, ["A", "B"]);
  assert.equal(needsCast(entry), false);
});
