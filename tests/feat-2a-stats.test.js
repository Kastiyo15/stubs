// FEAT-2A: episodes in the statistics, and the watchlist's own.
import test from "node:test";
import assert from "node:assert/strict";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
const { allEpisodeTime, dayEvents, episodeViewings, watchlistInsights } = await import("../js/core/viewing-log.js");
const { norm } = await import("../js/core/library.js");

const show = (id, more) => norm({ id, title: "Show", kind: "tv", tmdb: 1, status: "watching", ...more });
const film = (id, more) => norm({ id, title: id, kind: "film", runtime: 100, ...more });
const lists = () => ({ seasons: [{ n: 1, eps: [{ e: 1, m: 50, d: "2020-01-01" }, { e: 2, m: 40, d: "2020-01-08" }, { e: 3, d: "2020-01-15" }, { e: 4, m: 60, d: "2099-01-01" }] }] });
const at = (d) => new Date(d + "T12:00:00").getTime();

test("Dated episodes become viewings once each, whichever entry holds them", () => {
  const epd = { "1.1": "2026-05-01 2026-06-01", "1.2": "2026-05-01", "1.3": "", "1.9": "2026-05-02" };
  const rows = [show("a", { eps: { 1: [1, 2, 3] }, epd, watched: "2026-05-01" }), show("b", { eps: { 1: [1, 2] }, epd, watched: "2026-06-02" }), film("f", { watched: "2026-05-01" })];
  const eps = episodeViewings(rows, lists);
  assert.deepEqual(eps.map((x) => [x.s, x.n, x.watched, x.again, x.m, x.e.id]), [[1, 1, "2026-05-01", false, 50, "b"], [1, 2, "2026-05-01", false, 40, "b"], [1, 1, "2026-06-01", true, 50, "b"]]);
  const events = dayEvents(rows, eps);
  assert.deepEqual(events.map((x) => [x.watched, x.n ? "episode" : x.e.id]), [["2026-05-01", "f"], ["2026-05-01", "episode"], ["2026-05-01", "episode"], ["2026-06-01", "episode"], ["2026-06-02", "b"]],
    "the entry logged on a day with its own episodes isn't counted again");
  assert.deepEqual(dayEvents(rows.slice(2), []).length, 1);
});

test("All-time TV hours include undated episodes, and only real lengths", () => {
  const rows = [show("a", { seasons: "S1", epd: { "1.1": "2026-05-01 2026-06-01" } })];
  assert.deepEqual(allEpisodeTime(rows, episodeViewings(rows, lists), lists), { minutes: 140, unknown: 1, watched: 3, undated: 2 }, "50 twice and 40, with no length for the third and the unaired one left out");
  const bare = [show("a", { eps: { 2: [1, 2] } }), show("b", { eps: { 2: [2, 3] } })];
  assert.deepEqual(allEpisodeTime(bare, episodeViewings(bare)), { minutes: 0, unknown: 3, watched: 3, undated: 3 });
});

test("Watchlist insights count what waits, for how long, and what was watched from it", () => {
  const rows = [film("old", { wl: true, added: at("2026-01-01"), genres: ["Drama", "Horror"], runtime: 80 }), film("new", { wl: true, added: at("2026-12-19"), genres: ["Drama"], runtime: 125 }), film("bare", { wl: true, runtime: 0 }), show("s", { wl: true, added: at("2026-12-01"), genres: ["Drama"] }),
    film("came", { added: at("2026-11-01"), watched: "2026-12-01" }), film("direct", { added: at("2026-12-05"), watched: "2026-12-05" }), film("import", { added: at("2026-12-05"), watched: "2020-01-01" }), film("again", { added: at("2026-11-01"), watched: "2026-12-02", rewatch: true })];
  const w = watchlistInsights(rows, "2026-12-29");
  assert.deepEqual([w.titles, w.films, w.shows, w.minutes, w.untimed, w.watched, w.took], [4, 3, 1, 205, 1, 1, 30]);
  assert.deepEqual(w.aged.map((x) => [x.e.id, x.days]), [["old", 362], ["s", 28], ["new", 10]]);
  assert.equal(w.wait, 28);
  assert.deepEqual(w.genres, [{ name: "Drama", n: 3 }, { name: "Horror", n: 1 }]);
  assert.deepEqual(w.lengths.map((x) => x[2]), [1, 0, 1]);
  assert.equal(w.months.length, 12);
  assert.deepEqual([w.months[0].k, w.months.at(-1), w.months.at(-2)], ["2026-01", { k: "2026-12", added: 2, watched: 1 }, { k: "2026-11", added: 1, watched: 0 }]);
  assert.deepEqual([watchlistInsights([], "2026-12-29").wait, watchlistInsights([], "2026-12-29").took], [null, null]);
});
