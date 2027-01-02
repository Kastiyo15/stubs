import test from "node:test";
import assert from "node:assert/strict";
import { freshTvProgress, logTvEpisode, nextLogEpisode } from "../js/core/tv-log.js";
import { episodeHistory } from "../js/core/episode-dates.js";
import { completedSeasonProgress } from "../js/features/progress.js";

const tv = () => ({ id: "show", kind: "tv", watched: "", rating: 0, ...freshTvProgress(), ns: 2 });
const catalog = { seasons: [
  { n: 1, eps: [{ e: 1, d: "2020-01-01" }, { e: 2, d: "2020-01-02" }] },
  { n: 2, eps: [{ e: 1, d: "2099-01-01" }] },
] };
const request = { season: 1, episode: 1, date: "2025-01-01", rating: 4.5 };

test("Starting a show has no viewing date, season marks or ratings", () => {
  const e = tv();
  assert.equal(e.status, "watching");
  assert.equal(e.seasons, "");
  assert.deepEqual(episodeHistory(e), []);
  assert.equal(e.rating, 0);
  assert.deepEqual(nextLogEpisode(e, catalog), { season: 1, episode: 1 });
});

test("First episode is logged without rating the show or ticking its entire season", () => {
  const e = tv(), { entry } = logTvEpisode(e, request, catalog);
  assert.equal(entry.rating, 0);
  assert.equal(entry.watched, "");
  assert.equal(entry.seasons, "");
  assert.deepEqual(entry.eps, { 1: [1] });
  assert.deepEqual(entry.epr, { "1.1": 4.5 });
  assert.deepEqual(episodeHistory(entry), [{ s: 1, n: 1, date: request.date, again: false }]);
  assert.deepEqual(e.eps, {});
  assert.deepEqual(nextLogEpisode(entry, catalog), { season: 1, episode: 2 });
});

test("Manual episode numbers work offline without guessing season completion", () => {
  const { entry } = logTvEpisode(tv(), { ...request, episode: 3, rating: 0 });
  assert.deepEqual(entry.eps, { 1: [3] });
  assert.deepEqual(entry.epr, {});
  assert.equal(entry.seasons, "");
});
test("Completing the final known episode marks only its season; future episodes are rejected", () => {
  const first = logTvEpisode(tv(), request, catalog).entry;
  const final = logTvEpisode(first, { ...request, episode: 2, rating: 0 }, catalog).entry;
  assert.equal(final.seasons, "S1");
  assert.equal(final.status, "watching");
  assert.equal(nextLogEpisode(final, catalog), null);
  assert.ok(logTvEpisode(final, { ...request, season: 2 }, catalog).error);
  assert.ok(logTvEpisode(final, { ...request, episode: 99 }, catalog).error);
  assert.ok(logTvEpisode(final, { ...request, date: "2010-01-01" }, catalog).error);
});
test("Logging the same episode keeps its mark, rating, and unique dates", () => {
  const first = logTvEpisode(tv(), request, catalog).entry;
  const second = logTvEpisode(first, { ...request, rating: 0 }, catalog).entry;
  assert.deepEqual(second.eps, first.eps);
  assert.deepEqual(second.epr, first.epr);
  assert.deepEqual(second.epd, first.epd);
});
test("Explicit Completed preserves its auto-season functionality without creating episode dates", () => {
  const e = { ...tv(), status: "completed" };
  const patch = completedSeasonProgress(e, catalog);
  assert.equal(patch.seasons, "S1");
  assert.deepEqual(e.epd, {});
});
