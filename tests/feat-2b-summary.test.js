// FEAT-2B: a month or year in review, and what may go on a shared picture.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
globalThis.document = { addEventListener() {}, getElementById: () => null, querySelector: () => ({ addEventListener() {} }), querySelectorAll: () => [], documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = globalThis;
globalThis.addEventListener ||= () => {};
const { periods, summarise, summaryName, viewingLog } = await import("../js/core/summary.js");
const { norm } = await import("../js/core/library.js");
const { parseRoute, summaryHash } = await import("../js/core/routes.js");
const { shareFacts } = await import("../js/features/share-image.js");

let id = 0;
const film = (title, watched, more) => norm({ id: "f" + ++id, title, kind: "film", tmdb: title.length * 100 + title.charCodeAt(0), year: 2000, runtime: 120, watched, ...more });
const show = (title, more) => norm({ id: "s" + ++id, title, kind: "tv", tmdb: 7, status: "watching", ...more });
const lists = (e) => (e.kind === "tv" ? { seasons: [{ n: 1, eps: [{ e: 1, m: 30 }, { e: 2, m: 30 }] }] } : null);
const rows = () => [
  film("Alpha", "2026-03-01", { rating: 4, genres: ["Drama"], cast: ["Ada"], place: "cinema" }), film("Alpha", "2026-03-20", { rating: 5, rewatch: true, genres: ["Drama"], cast: ["Ada"], place: "home" }),
  film("Beta", "2026-03-02", { rating: 3, genres: ["Drama"], cast: ["Ada"], runtime: 200 }), film("Gamma", "2026-05-31", { genres: ["Horror"] }), film("Delta", "2025-02-01", { rating: 2 }), film("Epsilon", "2025-11-01", {}),
  show("Show", { eps: { 1: [1, 2] }, epd: { "1.1": "2026-03-02", "1.2": "2026-03-03" }, genres: ["Drama"] }), film("Waiting", "", { wl: true }),
];

test("A year counts titles once, and episodes and hours as in Stats", () => {
  const s = summarise(viewingLog(rows(), lists), "2026", { now: "2027-02-01" });
  assert.deepEqual([s.films, s.shows, s.count, s.episodes.length, s.hours, s.days], [3, 1, 4, 2, 10, 5], "120 + 120 + 200 + 120 + 60 minutes");
  assert.equal(s.average, 4, "the latest rating of each title");
  assert.deepEqual([s.first, s.last, s.name, s.year], ["2026-03-01", "2026-05-31", "2026", true]);
  assert.deepEqual(s.bars.filter((b) => b.n).map((b) => [b.label, b.n]), [["Mar", 3], ["May", 1]]);
  assert.deepEqual([s.busiest.of, s.streak, s.genre.name, s.genre.n, s.actor, s.director, s.rewatches], ["2026-03", 3, "Drama", 3, { name: "Ada", n: 2 }, null, 1]);
  assert.deepEqual([s.again.e.title, s.again.n, s.longest.title, s.places], ["Alpha", 2, "Beta", [["Cinema", 1], ["Home", 1]]]);
  assert.deepEqual(s.best.map((e) => e.title), ["Alpha", "Beta"]);
});

test("A year in progress is compared with the same part of the year before", () => {
  const log = viewingLog(rows(), lists);
  assert.deepEqual(summarise(log, "2026", { now: "2027-02-01" }).was, { of: "2025", films: 2, shows: 0, episodes: 0, hours: 4, until: "" });
  assert.deepEqual(summarise(log, "2026", { now: "2026-06-01" }).was, { of: "2025", films: 1, shows: 0, episodes: 0, hours: 2, until: "2025-06-01" });
  assert.equal(summarise(log, "2025", { now: "2027-02-01" }).was, null, "nothing in 2024 to compare with");
  assert.equal(summarise(log, "2026-03", { now: "2027-02-01" }).was, null);
});

test("A month has its own weeks, busiest day and goals", () => {
  const goals = [{ id: "a", count: "film", target: 2, span: "month", of: "", genre: "", franchise: "", made: 0 }, { id: "b", count: "film", target: 3, span: "month", of: "", genre: "", franchise: "", made: 0 }, { id: "c", count: "film", target: 1, span: "month", of: "2026-04", genre: "", franchise: "", made: 0 }, { id: "d", count: "film", target: 1, span: "month", of: "", genre: "", franchise: "", made: Date.parse("2026-05-01") }, { id: "e", count: "film", target: 1, span: "year", of: "", genre: "", franchise: "", made: 0 }];
  const s = summarise(viewingLog(rows(), lists), "2026-03", { goals, now: "2027-02-01" });
  assert.deepEqual(s.bars.map((b) => [b.label, b.n]), [["1–7", 3], ["8–14", 0], ["15–21", 1], ["22–28", 0], ["29–31", 0]]);
  assert.deepEqual([s.busiest, s.name], [{ date: "2026-03-02", n: 2 }, "March 2026"]);
  assert.deepEqual(s.reached, ["2 films in March 2026"]);
  const feb = (of) => summarise(viewingLog([], lists), of).bars.map((b) => b.label).at(-1);
  assert.deepEqual([feb("2026-02"), feb("2028-02")], ["22–28", "29"]);
});

test("Periods only list what has something in it, and an empty one is harmless", () => {
  const log = viewingLog(rows(), lists), none = summarise(log, "2020-07");
  assert.deepEqual([periods(log), periods(log, true)], [["2025", "2026"], ["2025-02", "2025-11", "2026-03", "2026-05"]]);
  assert.deepEqual([none.count, none.first, none.busiest, none.genre, none.again, none.longest, none.best], [0, "", null, null, null, null, []]);
});

test("Private viewings count on the page but never reach a shared picture", () => {
  const all = [...rows(), film("Secret", "2026-03-04", { rating: 5, priv: true, runtime: 600 }), show("Hidden show", { tmdb: 9, priv: true, eps: { 1: [1] }, epd: { "1.1": "2026-03-05" } })];
  assert.equal(summarise(viewingLog(all, lists), "2026").films, 4);
  const f = shareFacts(all, lists, "2026");
  assert.deepEqual(f.numbers, [["3", "Films"], ["1", "Show"], ["2", "Episodes"], ["10", "Hours"]]);
  assert.deepEqual([f.best.map((b) => b.title), f.hidden, f.kicker], [["Alpha", "Beta"], 2, "My year in film and TV"]);
  assert.deepEqual(shareFacts(all.slice(-2), lists, "2026-03").count, 0);
  assert.deepEqual(Object.keys(f).sort(), ["best", "count", "hidden", "kicker", "name", "numbers"], "no reviews, people or places");
  assert.deepEqual(Object.keys(f.best[0]), ["title", "po"]);
});

test("Each year and month has an address", () => {
  assert.deepEqual(parseRoute(summaryHash("2026")), { view: "stats", summary: "2026" });
  assert.deepEqual(parseRoute(summaryHash("2026-10")), { view: "stats", summary: "2026-10" });
  assert.deepEqual([summaryHash(null), parseRoute("#/stats"), summaryName("2026-10")], ["#/stats", { view: "stats" }, "October 2026"]);
  for (const bad of ["#/stats/", "#/stats/26", "#/stats/2026-13", "#/stats/2026/10", "#/stats/2026-1"]) assert.equal(parseRoute(bad), null, bad);
  assert.ok(readFileSync(new URL("../index.html", import.meta.url), "utf8").includes("css/summary.css"));
});
