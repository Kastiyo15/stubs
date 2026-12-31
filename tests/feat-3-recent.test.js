// FEAT-3: the Recent activity strip on the Diary page, and its full timeline.
import test from "node:test";
import assert from "node:assert/strict";

globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = globalThis;
globalThis.localStorage = { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} };
const { norm } = await import("../js/core/library.js");
const { episodeText, recentActivity } = await import("../js/core/recent-activity.js");
const { stripHtml, timelineDays } = await import("../js/components/recent-activity.js");

const film = (id, watched, more) => norm({ id, title: id, kind: "film", watched, ...more });
const show = (id, more) => norm({ id, title: id, kind: "tv", status: "watching", ...more });
const lines = (rows, kind) => recentActivity(rows, kind).map((x) => [x.watched, x.e.title, episodeText(x.eps)].join(" ").trim());

const arcane = show("Arcane", { watched: "2026-12-20", eps: { 2: [1, 2, 3, 4] }, epd: { "2.1": "2026-12-26", "2.2": "2026-12-26", "2.3": "2026-12-28" } });

test("Films and episodes come together, newest first, with a day's episodes on one row", () => {
  assert.deepEqual(lines([film("Heat", "2026-12-25"), arcane, film("The Rock", "2026-12-27")]),
    ["2026-12-28 Arcane S2 E3", "2026-12-27 The Rock", "2026-12-26 Arcane S2 E1–E2", "2026-12-25 Heat", "2026-12-20 Arcane"]);
});
test("Nothing without a date appears, and neither does the watchlist or an unticked episode", () => {
  assert.deepEqual(lines([film("Undated", ""), film("Saved", "", { wl: true }), show("Bones", { eps: { 1: [1] }, epd: { "1.2": "2026-12-28" } })]), []);
});
test("Two shows on one day keep their own rows, and a rewatched episode shows on both days", () => {
  const bones = show("Bones", { eps: { 1: [1] }, epd: { "1.1": "2026-12-01 2026-12-26" } });
  assert.deepEqual(lines([arcane, bones]).filter((x) => /12-26|12-01/.test(x)).sort(), ["2026-12-01 Bones S1 E1", "2026-12-26 Arcane S2 E1–E2", "2026-12-26 Bones S1 E1"]);
});
test("Films and TV can be shown on their own", () => {
  const rows = [arcane, film("The Rock", "2026-12-27")];
  assert.deepEqual(lines(rows, "film"), ["2026-12-27 The Rock"]);
  assert.ok(lines(rows, "tv").every((x) => x.includes("Arcane")));
});
test("Runs of episodes are shortened, and gaps and seasons are kept", () => {
  const eps = (...keys) => keys.map((k) => ({ s: Math.floor(k), n: Math.round((k % 1) * 100) }));
  assert.equal(episodeText(eps(1.01)), "S1 E1");
  assert.equal(episodeText(eps(1.03, 1.01, 1.02, 1.05)), "S1 E1–E3, E5");
  assert.equal(episodeText(eps(2.01, 1.08)), "S1 E8 · S2 E1");
});

const many = Array.from({ length: 8 }, (_, i) => film("Film " + i, "2026-12-0" + (i + 1), { rating: 4 }));
test("The strip has five rows that open their titles, and names the latest one when closed", () => {
  const html = stripHtml(recentActivity(many), false);
  assert.equal(html.match(/data-detail=/g).length, 5);
  assert.match(html, /^<details(?![^>]* open)[^>]*><summary>.*Film 7.*<\/summary>/s);
  assert.match(stripHtml(recentActivity(many), true), /^<details[^>]* open>/);
  assert.match(html, /4 out of 5/);
  assert.match(html, /See all/);
});
test("See all is only offered when there is more, and an empty strip isn't shown", () => {
  assert.doesNotMatch(stripHtml(recentActivity(many.slice(0, 5)), true), /See all/);
  assert.equal(stripHtml([], true), "");
});
test("The timeline has one heading for each day", () => {
  const html = timelineDays(recentActivity([...many, film("Extra", "2026-12-08")]));
  assert.equal(html.match(/<h3/g).length, 8);
  assert.equal(html.match(/data-open-entry=/g).length, 9);
  assert.match(html, /Tuesday 8 Dec 2026/);
});
test("Titles are escaped", () => {
  const items = recentActivity([film("<img src=x>", "2026-12-08")]);
  assert.doesNotMatch(stripHtml(items, true) + timelineDays(items), /<img src=x>/);
});
