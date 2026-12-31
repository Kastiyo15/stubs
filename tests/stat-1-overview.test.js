// STAT-1: the redesigned Stats Overview.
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
const { biggestChange, busiestMonth, filmLengths, genreFacts } = await import("../js/stats/overview.js");
const { numericLabel } = await import("../js/core/feedback.js");

const film = (id, more = {}) => ({ id, title: "Film " + id, kind: "film", year: 2020, rating: 4, watched: "2020-01-01", genres: ["Drama"], runtime: 100, liked: false, bd: "", po: "", tmdb: 0, ...more });
const text = (html) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const lead = (more) => leadSection({ kind: "all", year: "all", films: 2, tv: 1, completed: 3, average: "4.00", filmMinutes: 200, tvMinutes: 100, art: null, ...more });

test("Watch time is described in days only once there is a day of it", () => {
  assert.equal(lengthInDays(1439), "");
  assert.match(lengthInDays(1440), /That’s 1 day without/);
  assert.match(lengthInDays(1440 * 20.3), /more than 20 days/);
  assert.match(lengthInDays(1361 * 60), /nearly 57 days/);
});
test("The big number falls back to a count when no lengths are known", () => {
  assert.match(text(lead()), /5 hours/);
  assert.match(lead(), /ov-split/);
  assert.match(text(lead({ filmMinutes: 0, tvMinutes: 0 })), /3 titles/);
  assert.doesNotMatch(lead({ kind: "film", tv: 0, tvMinutes: 0 }), /ov-split/);
});
test("A changed rating compares the first and latest viewing", () => {
  const rows = [film("a", { tmdb: 5, rating: 5 }), film("b", { tmdb: 6 }), film("c", { tmdb: 5, title: "Film a", rating: 4.5, watched: "2023-01-01" })];
  const change = biggestChange(rows, rows);
  assert.equal(change.first.rating, 5);
  assert.equal(change.e.rating, 4.5);
  assert.match(text(changePart(change)), /slipped half a star/);
  assert.equal(changePart(biggestChange(rows.slice(0, 2), rows)), "");
  assert.equal(starGap(1.5), "one and a half stars");
});
test("The busiest month needs three viewings and never draws a wall of tickets", () => {
  const tickets = (n) => (monthPart(["2019-02", n], "all").match(/<svg/g) || []).length;
  assert.deepEqual(busiestMonth([film("a"), film("b"), film("c", { watched: "2021-05-01" })]), ["2020-01", 2]);
  assert.equal(tickets(2), 0);
  assert.equal(tickets(14), 14);
  assert.ok(tickets(90) <= 28);
});
test("Long and short films are compared only with five of each", () => {
  const some = (n, runtime, rating) => Array.from({ length: n }, (_, i) => film(runtime + "-" + i, { runtime, rating }));
  const rows = [...some(5, 150, 5), ...some(5, 90, 3)];
  assert.match(text(lengthPart(filmLengths(rows, rows))), /You like them long.*150 minutes/);
  assert.equal(lengthPart(filmLengths(rows.slice(1), rows)), "");
});
test("A best genre appears only when it is clearly ahead", () => {
  const some = (n, genre, rating) => Array.from({ length: n }, (_, i) => film(genre + i, { title: genre + i, genres: [genre], rating }));
  assert.equal(genreFacts([...some(8, "Action", 3), ...some(5, "History", 5)]).best.name, "History");
  // 4.05 against 4 is too close to call.
  assert.equal(genreFacts([...some(12, "Action", 4), ...some(9, "History", 4), film("h", { genres: ["History"], rating: 4.5 })]).best, null);
  const tied = genreFacts([...some(8, "Action", 4), ...some(5, "History", 4)]);
  assert.equal(tied.best.name, tied.most.name);
});
test("Titles are escaped, and what follows a title stays attached to it", () => {
  const odd = film("x", { title: '<img src=x onerror="1">', runtime: 200 });
  const html = [startPart(odd, "all", "all"), lead({ art: odd }), favouritesSection([odd], 1, 1, "all"), smallPrint([titleFact("Oldest title", odd, ", 1969")]),
    lengthPart({ long: { n: 5, average: 5 }, short: { n: 5, average: 3 }, longest: odd }), changePart({ e: odd, first: { ...odd, rating: 5 } })].join("");
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(smallPrint([titleFact("Oldest title", film("a"), ", 1969")]), /<u>Film a<\/u>, 1969<\/button>/);
});
test("Counting up understands thousands written with commas", () => {
  assert.equal(numericLabel("1,361"), 1361);
  assert.ok(Number.isNaN(numericLabel("1,36")));
});
test("The Overview's style names are its own", async () => {
  const css = await readFile(new URL("../css/stats-overview.css", import.meta.url), "utf8");
  const names = [...css.replace(/\/\*[^]*?\*\//g, "").matchAll(/([^{}]+)\{/g)].filter(([, r]) => !r.trim().startsWith("@")).flatMap(([, r]) => r.split(","))
    .filter((r) => !/#stats|\.ov-|\.overview/.test(r) && /\.[a-z]/i.test(r));
  assert.deepEqual(names, []);
});
