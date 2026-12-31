// STAT-2: the redesigned Activity, Ratings, Taste, People, TV, Watchlist and Goals tabs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const map = new Map();
globalThis.localStorage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, String(v)), removeItem: (k) => void map.delete(k) };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.document = { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } } };
globalThis.addEventListener = () => {};
globalThis.location = { protocol: "https:", hostname: "test.example" };
globalThis.window = globalThis;
const { changePart, favouritesSection, genrePart, leadSection, lengthInDays, lengthPart, monthPart, smallPrint, starGap, startPart, titleFact } = await import("../js/stats/overview-parts.js");
const { inDays, perMark, placeLabels, roomAbove, signed, starWords } = await import("../js/stats/kit.js");
const { activitySeries, biggestPeriod, favouriteDay } = await import("../js/stats/activity.js");
const { comfortZone, kinder } = await import("../js/stats/ratings.js");
const { decadeHeadline, genreHeadline, languageHeadline, lovedGenres } = await import("../js/stats/taste.js");
const { directorSpots, neverMiss, titleBars } = await import("../js/stats/people.js");
const { bestSeasons, biggestShift, loggedHeadline } = await import("../js/stats/television.js");
const { flowHeadline, hours } = await import("../js/stats/watchlist.js");
const { goalRange, goalRate, goalTrail } = await import("../js/core/goals.js");
const { languageName } = await import("../js/core/title-location.js");

const film = (id, more = {}) => ({ id, title: "Film " + id, kind: "film", year: 2020, rating: 4, watched: "2020-01-01", genres: ["Drama"], runtime: 100, liked: false, bd: "", po: "", tmdb: 0, ...more });
const years = (...rows) => rows.map(([k, n]) => ({ k: String(k), n }));

test("The Activity headline follows the biggest year or month", () => {
  assert.equal(biggestPeriod(years([2025, 50], [2026, 85]), "2026-12-31").headline, "2026 is your biggest year yet.");
  assert.equal(biggestPeriod(years([2025, 90], [2026, 85]), "2026-12-31").headline, "2025 was your biggest year.");
  assert.match(biggestPeriod(years([2025, 90], [2026, 85]), "2026-12-31").against, /^five more than 2026$/);
  assert.match(biggestPeriod(years([2025, 9], [2026, 9]), "2026-12-31").against, /same as 2025/);
  assert.equal(biggestPeriod(years([2026, 1]), "2026-12-31").headline, "2026 is where it starts.");
  assert.equal(biggestPeriod(years(["2026-09", 3], ["2026-10", 0]), "2026-12-31").headline, "It all happened in September.");
  assert.equal(biggestPeriod([], "2026-12-31").headline, "");
});
test("A chosen year always shows its twelve months", () => {
  const rows = [film("a"), film("b", { watched: "2020-03-02", rating: 2 })];
  const months = activitySeries(rows, rows, "2020");
  assert.equal(months.length, 12);
  assert.deepEqual([months[0].n, months[1].n, months[2].v], [1, 0, 2]);
  assert.equal(activitySeries(rows, rows, "all").length, 1);
});
test("A favourite day needs enough viewings and no more than one tie", () => {
  assert.equal(favouriteDay([1, 2, 3, 9, 1, 1, 1]), "Thursday is your night.");
  assert.equal(favouriteDay([1, 9, 3, 9, 1, 1, 1], true), "Tuesday and Thursday were your nights.");
  assert.equal(favouriteDay([3, 3, 3, 1, 1, 1, 1]), "Any night will do.");
  assert.equal(favouriteDay([1, 0, 0, 0, 0, 0, 0]), "The days you watch");
});
test("Rating headlines describe the most common score and the gap to TMDB", () => {
  assert.equal(comfortZone([1, 3, 4, 4, 15, 41, 121, 73, 36, 85]).headline, "Three and a half is your comfort zone.");
  assert.equal(comfortZone([0, 0, 0, 0, 0, 0, 0, 0, 0, 2]).headline, "Your ratings so far");
  assert.equal(comfortZone([0, 0, 0, 0, 0, 5, 0, 5, 0, 0]).tied, 3);
  assert.match(kinder(1), /kinder/);
  assert.match(kinder(-1), /tougher/);
  assert.equal(signed(-4), "−4");
  assert.equal(signed("-4.0"), "−4.0");
  assert.equal(starWords(4.5), "four and a half stars");
});
test("Taste headlines have wording for small and one-sided libraries", () => {
  assert.equal(genreHeadline([{ name: "Action", n: 9 }, { name: "Comedy", n: 5 }]), "Action, with a laugh.");
  assert.equal(genreHeadline([{ name: "Action", n: 1 }]), "Action comes first.");
  assert.equal(genreHeadline([{ name: "War", n: 1 }], true), "War gets your best scores.");
  assert.equal(languageHeadline(341, 43), "One in nine isn’t in English.");
  assert.equal(languageHeadline(3, 0), "All of it is in English.");
  assert.equal(languageHeadline(0, 3), "None of it is in English.");
  assert.equal(languageHeadline(1, 4), "Most of it isn’t in English.");
  assert.equal(decadeHeadline([[2010, Array(5)], [2020, Array(5)]]), "Half of it came out in the 2010s.");
  const genre = (name, n, average) => ({ name, n, r: n, sum: n * average });
  assert.deepEqual(lovedGenres([genre("Action", 50, 3.5), genre("Drama", 30, 4.1), genre("Crime", 20, 3)]).loved.map((g) => g.name), ["Drama"]);
  assert.equal(lovedGenres([genre("Action", 50, 3.5)]), null);
});
test("Cantonese is named, not shown as a code", () => assert.equal(languageName("cn"), "Cantonese"));
test("Chart labels never cover each other or run off the edge", () => {
  const size = { w: 300, h: 200 };
  assert.deepEqual(placeLabels([{ x: 50, y: 50, text: "One" }], size), ["r"]);
  assert.deepEqual(placeLabels([{ x: 97, y: 50, text: "Edge" }], size), ["l"]);
  const same = placeLabels(Array.from({ length: 6 }, () => ({ x: 50, y: 50, text: "Same" })), size);
  assert.equal(new Set(same.filter(Boolean)).size, same.filter(Boolean).length);
  assert.ok(same.includes(""));
});
test("A headline only sits over a chart whose first columns are low", () => {
  assert.equal(roomAbove([1, 2, 1, 11, 20, 9, 53, 85], 0.41, 0.3), true);
  assert.equal(roomAbove([80, 2, 1, 11, 20, 9, 53, 85], 0.41, 0.3), false);
  assert.equal(roomAbove([1, 85], 0.41, 0.3), false);
});
test("Large libraries draw one mark for several titles", () => {
  assert.equal(perMark(40, 60), 1);
  assert.ok(5000 / perMark(5000, 60) <= 60);
});
test("Directors in the chart are kept apart", () => {
  const people = Array.from({ length: 8 }, (_, i) => ({ name: "D" + i, n: 3 + (i % 3), r: 3, sum: 15 }));
  const { placed, ticks } = directorSpots(people);
  for (const p of placed) for (const q of placed) if (p !== q) assert.ok(Math.abs(p.x - q.x) >= (100 * 205) / 860 || Math.abs(p.y - q.y) >= 13);
  assert.equal(ticks[0][0], 3);
  const top = placed.filter((p) => p.x === placed[0].x);
  assert.ok(top.every((p) => p.y <= 8 + 16.1), "nobody sits far from their rating");
  assert.equal(neverMiss([{ name: "A", r: 3, sum: 15 }, { name: "B", r: 3, sum: 15 }]), "These two never miss.");
  assert.equal(neverMiss([{ name: "A", r: 3, sum: 9 }]), "A comes out on top.");
});
test("Each title gets one bar, best first, up to forty", () => {
  const html = titleBars([film("a", { rating: 2 }), film("b", { rating: 5 }), film("c", { rating: 0 })], 15);
  assert.match(html, /--of:15/);
  assert.deepEqual(html.match(/--r:[\d.]+|none/g), ["--r:1.00", "--r:0.40", "none"]);
  assert.equal((titleBars(Array.from({ length: 90 }, (_, i) => film("x" + i)), 90).match(/<i/g) || []).length, 40);
});
test("TV works out the biggest change and the best seasons", () => {
  const e = film("t", { kind: "tv" });
  assert.deepEqual(biggestShift(new Map([[1, { r: 5 }], [2, { r: 5 }], [3, { r: 4 }]])), { s: 3, by: -1 });
  assert.equal(biggestShift(new Map([[1, { r: 5 }]])), null);
  assert.equal(bestSeasons([{ e, s: 2, r: 5 }, { e, s: 1, r: 5 }, { e, s: 3, r: 4 }])[0].label, "Seasons 1 and 2");
  assert.equal(loggedHeadline([{ watched: "2026-01-01" }], "all"), "One episode logged in 2026");
});
test("Watchlist headlines compare titles added with titles watched", () => {
  assert.equal(flowHeadline(50, 5), "Ten in, one out.");
  assert.equal(flowHeadline(5, 0), "Plenty in, none out.");
  assert.equal(flowHeadline(2, 5), "More out than in.");
  assert.equal(flowHeadline(3, 3), "One in, one out.");
  assert.deepEqual([hours(4680), hours(95), hours(40), hours(0)], ["78h", "1h 35m", "40m", "–"]);
  assert.equal(inDays(1000), "");
});
test("A goal's line starts at nothing and stops today", () => {
  const goal = { count: "film", target: 50, span: "year", of: "2020", genre: "" }, range = goalRange(goal, "2020-07-01");
  assert.deepEqual(goalRate(goal, range), [1, "week"]);
  assert.deepEqual(goalRate({ ...goal, target: 1000 }, range), [3, "day"]);
  const trail = goalTrail(goal, range, [film("a"), film("b", { watched: "2020-06-30" }), film("c", { watched: "2020-09-01" })], () => null, "2020-07-01");
  assert.deepEqual(trail[0], [0, 0]);
  assert.equal(trail.at(-1)[1], 2);
  assert.ok(trail.at(-1)[0] < 0.51);
  assert.deepEqual(goalTrail(goal, range, [], () => null, "2019-12-31"), []);
});
test("Every class in the tabs is styled, and old Stats styles are gone", async () => {
  const files = await Promise.all(["kit", "activity", "ratings", "taste", "people", "television", "watchlist"].map((f) => readFile(new URL("../js/stats/" + f + ".js", import.meta.url), "utf8")));
  const css = await readFile(new URL("../css/stats-tabs.css", import.meta.url), "utf8"), old = await readFile(new URL("../css/stats.css", import.meta.url), "utf8");
  assert.ok(files.every((f) => f.includes("sx-") || f.includes("tab(")));
  assert.match(css, /\.sx-bars/);
  assert.doesNotMatch(old, /stat-kpi|comparison-|rank-line/);
});

test("Saved goals render in Stats and on Home, including future and past goals", async () => {
  const { goalsHtml, homeGoals } = await import("../js/pages/goals.js");
  const { today } = await import("../js/core/format.js");
  const year = Number(today().slice(0, 4));
  const goal = (id, of) => ({ id, count: "film", target: 100, span: "year", of, made: 1 });
  const { appState } = await import("../js/core/state.js");
  const previous = map.get("stubs:goals"), previousStore = appState.store;
  const create = document.createElement;
  try {
    appState.store = { entries: [], lists: [], tomb: {} };
    map.set("stubs:goals", JSON.stringify([]));
    assert.match(goalsHtml(), /No goals yet/);
    map.set("stubs:goals", JSON.stringify([goal("current", String(year)), goal("future", String(year + 1)), goal("past", String(year - 1))]));
    const html = goalsHtml();
    assert.match(html, /Your goal for/);
    assert.match(html, /of 100/);
    assert.match(html, /Past goals/);
    assert.match(html, /#\/friends\/challenges/);
    document.createElement = () => ({});
    assert.match(homeGoals().innerHTML, /of 100/);
    map.set("stubs:goals", JSON.stringify([goal("future", String(year + 1))]));
    assert.match(goalsHtml(), /Starts/);
    assert.equal(homeGoals(), null);
  } finally {
    if (previous === undefined) map.delete("stubs:goals"); else map.set("stubs:goals", previous);
    appState.store = previousStore;
    document.createElement = create;
  }
});
