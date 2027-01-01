// BADGE-1: what earns a badge, when it was earned, and how badges are shown.
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
globalThis.document = { documentElement: { dataset: {} }, querySelector: () => null, addEventListener() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { norm } = await import("../js/core/library.js");
const { badgeName, earnedBadges, newBadges, reachedOn, shownBadges, workOutBadges } = await import("../js/core/badges.js");
const part = (all) => badgePart(earnedBadges(all));
const { badgePart, badgesPage, wonMessage } = await import("../js/components/badges.js");
const { franchiseProgress } = await import("../js/core/franchise-model.js");
const { normList } = await import("../js/core/lists.js");

let id = 0;
const day = (n, from = "2025-01-01") => new Date(Date.parse(from) + n * 864e5).toISOString().slice(0, 10);
const film = (more) => norm({ id: "f" + ++id, title: "Film " + id, kind: "film", tmdb: id, year: 2020, runtime: 100, ...more });
const show = (more) => norm({ id: "s" + ++id, title: "Show " + id, kind: "tv", tmdb: id, year: 2020, status: "completed", ...more });
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const family = (all, name) => all.families.find((f) => f.id === name), one = (all, name) => all.ones.find((b) => b.id === name);
const got = (all) => earnedBadges(all).map((b) => b.id);

test("An empty library has no badges and every page still draws", () => {
  const all = workOutBadges([]);
  assert.deepEqual([got(all), shownBadges(earnedBadges(all))], [[], []]);
  assert.match(part(all), /Watch 10 films/);
  assert.match(badgesPage(all), /<b>0<\/b> earned/);
  assert.doesNotMatch(badgesPage(all), /NaN|undefined|Infinity/);
});

test("A milestone counts each title once and dates the day it was reached", () => {
  const rows = many(12, (i) => film({ watched: day(i * 3) }));
  const all = workOutBadges([...rows, norm({ ...rows[0], id: "again", watched: day(200), rewatch: true }), film({ wl: true })]);
  const f = family(all, "films");
  assert.deepEqual([f.have, f.progress, f.levels[0].earned, f.levels[0].date, f.levels[1].earned], [12, "12 of 50", true, day(27), false]);
  assert.deepEqual(got(workOutBadges(rows.slice(0, 9))), []);
});

test("Undated entries count first, and never invent a date", () => {
  assert.deepEqual([reachedOn(["", "2025-02-02", "2025-01-01"], 2), reachedOn(["", "", "2025-01-01"], 2), reachedOn(["2025-01-01"], 2)], ["2025-01-01", "", ""]);
  assert.equal(family(workOutBadges(many(10, () => film({ watched: "" }))), "films").levels[0].date, "");
});

test("Shows need finishing, and episodes and hours agree with Stats", () => {
  const rows = [...many(5, (i) => show({ watched: day(i) })), show({ status: "watching", watched: day(9) }), ...many(60, (i) => film({ watched: day(i) })), film({ watched: "" }),
    show({ status: "watching", eps: { 1: many(99, (i) => i + 1) }, epd: { "1.1": "2025-03-01 2025-04-01" } }), show({ status: "watching", eps: { 1: [1] }, epd: { "1.1": "2025-05-01" } })];
  const all = workOutBadges(rows);
  assert.deepEqual([family(all, "shows").have, family(all, "shows").levels[0].date], [5, day(4)]);
  assert.deepEqual([family(all, "episodes").have, family(all, "episodes").levels[0].date], [100, "2025-05-01"], "a rewatched episode counts once");
  assert.deepEqual([family(all, "hours").have, family(all, "hours").levels[0].date], [100, day(59)], "the undated film has no hours, as in Stats");
});

test("A streak needs days in a row, across a clock change", () => {
  const s = family(workOutBadges([...many(7, (i) => film({ watched: day(i, "2026-03-26") })), film({ watched: "2026-03-26" }), film({ watched: "2026-06-01" })]), "streak");
  assert.deepEqual([s.have, s.levels.map((x) => x.date)], [7, ["2026-03-28", "2026-04-01", "", ""]]);
});

test("Each one-off badge at its edge", () => {
  const t = (rows, name) => { const b = one(workOutBadges(rows), name); return [b.earned, b.date]; };
  assert.deepEqual(t([film({ runtime: 179, watched: day(0) })], "long"), [false, ""]);
  assert.deepEqual(t([film({ runtime: 180, watched: day(1) }), film({ runtime: 200, watched: day(0) })], "long"), [true, day(0)]);
  const same = film({ watched: day(0) }), logs = (n) => many(n, (i) => norm({ ...same, id: "r" + i, watched: day(i) }));
  assert.deepEqual([t(logs(4), "again"), t(logs(5), "again")], [[false, ""], [true, day(4)]]);
  assert.deepEqual(t([...logs(1), norm({ ...same, id: "x" }), film({ watched: day(0) })], "triple"), [false, ""], "the same film twice is one film");
  assert.deepEqual(t(many(3, () => film({ watched: day(0) })), "triple"), [true, day(0)]);
  assert.deepEqual(t(many(3, () => show({ watched: day(0) })), "triple"), [false, ""]);
  const years = (n) => many(n, (i) => film({ year: 1940 + i * 10, watched: day(i) }));
  assert.deepEqual([t(years(7), "decades"), t(years(8), "decades")], [[false, ""], [true, day(7)]]);
  const months = (n) => many(n, (i) => film({ watched: "2025-" + String(i + 1).padStart(2, "0") + "-05" }));
  assert.deepEqual([t(months(11), "months"), t([...months(11), film({ watched: "2026-12-05" })], "months"), t(months(12), "months")], [[false, ""], [false, ""], [true, "2025-12-05"]]);
  const by = (name, n, from) => many(n, (i) => film({ directors: [name], watched: day(from + i) }));
  const two = one(workOutBadges([...by("Late", 12, 100), ...by("Early", 10, 0)]), "director");
  assert.deepEqual([two.earned, two.say, two.date], [true, "10 titles by Early", day(9)]);
  const genre = (n) => workOutBadges(many(n, (i) => film({ genres: ["Crime"], watched: day(i) })));
  assert.deepEqual([one(genre(24), "genre-Crime").earned, one(genre(25), "genre-Crime").earned, one(genre(25), "genre-Crime").date], [false, true, day(24)]);
});

test("A franchise needs every released title, and is dated by the last one", () => {
  const a = film({ watched: day(3) }), b = film({ watched: day(8) }), item = (e) => ({ title: e.title, kind: e.kind, year: e.year, tmdb: e.tmdb });
  const list = normList({ id: "fr", name: "Mine", franchise: true, items: [item(a), item(b), { title: "Later", kind: "film", year: new Date().getFullYear() + 1, tmdb: 99999 }] });
  const run = (rows) => one(workOutBadges(rows, () => null, [{ l: list, progress: franchiseProgress(list, rows) }]), "franchise-fr");
  assert.deepEqual([run([a, b]).earned, run([a, b]).date, run([a]).earned, run([a]).progress], [true, day(8), false, "1 of 2"]);
});

test("The profile shows six, newest first, with the highest level of each milestone", () => {
  const all = workOutBadges(many(60, (i) => film({ watched: day(i), year: 1940 + (i % 8) * 10, genres: ["Crime"], directors: ["Ann"], countries: ["C" + i % 10], runtime: 181 })));
  const shown = shownBadges(earnedBadges(all));
  assert.equal(shown.length, 6);
  assert.deepEqual(shown.map((b) => b.date), shown.map((b) => b.date).sort().reverse());
  assert.equal(shown.filter((b) => b.family === "streak").length, 1);
  assert.ok(earnedBadges(all).length > 6);
  const page = badgesPage(all);
  assert.match(page, new RegExp("<b>" + earnedBadges(all).length + "</b> earned"));
  assert.doesNotMatch(page, /NaN|undefined|Infinity/);
});

test("Only what was just earned is announced, once for each milestone", () => {
  const before = many(9, (i) => film({ watched: day(i * 2), runtime: 90 })), now = [...before, film({ watched: day(40) })];
  const won = newBadges(workOutBadges(before), workOutBadges(now));
  assert.deepEqual(won.map(badgeName), ["10 films"]);
  assert.deepEqual(newBadges(workOutBadges(now), workOutBadges(before)), [], "removing an entry says nothing");
  assert.match(wonMessage(won, true), /^<button.*New badge: 10 films/);
  const many100 = newBadges(workOutBadges([]), workOutBadges(many(100, (i) => film({ watched: day(i), genres: ["Crime"] }))));
  assert.equal(many100.filter((b) => b.family === "films").length, 1);
  assert.match(wonMessage(many100, false), /^<div.* new badges.* and \d+ more/);
});

test("Names from a list are escaped", () => {
  const nasty = { id: "franchise-x", n: "All", name: "<img onerror=1>", look: "pale", say: "<i>", earned: true, date: "", share: 1, progress: "" };
  const all = { ...workOutBadges([]), ones: [nasty] };
  for (const html of [part(all), badgesPage(all), wonMessage([nasty], true)]) assert.doesNotMatch(html, /<img|<i>/);
});

test("Saving tells the badges what the library was before, and a failed save doesn't", async () => {
  const { Browser } = await import("./support/browser.js");
  const tab = await new Browser().open();
  const { app } = tab, calls = [];
  app.appState.store = await tab.openStore();
  app.writes.initWrites(() => {}, (entries) => calls.push(entries.map((e) => e.id)));
  const entry = (name) => ({ id: name, title: name, kind: "film", watched: "2025-01-01" });
  app.writes.saveEntry(entry("a"));
  app.writes.saveEntry(entry("b"));
  app.writes.transaction(() => { app.writes.saveEntry(entry("c"), true); app.writes.saveEntry(entry("d"), true); });
  app.writes.transaction(() => { throw Error("no"); });
  app.writes.saveList({ id: "l", name: "List", items: [] });
  assert.deepEqual(calls, [[], ["a"], ["a", "b"]]);
});

test("Every badge has its own picture, and its metal improves as it climbs", async () => {
  const { badgeArt, drawTicket, lookOf } = await import("../js/components/badge-art.js"), { metalOf } = await import("../js/core/badges.js"), { GENRES } = await import("../js/core/constants.js");
  const art = badgeArt() + (await import("../js/data/badge-pictures.js")).pictures(), { families, ones } = workOutBadges([film({ genres: GENRES, runtime: 90, watched: "2024-01-01" })]);
  const all = [...families.flatMap((f) => f.levels.map((x) => ({ id: x.id, family: f.id }))), ...ones, { id: "franchise-x" }, ...GENRES.map((g) => ({ id: "genre-" + g }))];
  const plain = lookOf({ id: "nothing like this" }).picture, have = new Set([...art.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  for (const b of all) {
    if (b.id !== "triple") assert.notEqual(lookOf(b).picture, plain, b.id);
    for (const [, id] of (art + drawTicket(b, "25", 2, metalOf(b))).matchAll(/(?:href="|url\()#([^")]+)/g)) assert.ok(have.has(id), b.id + " needs " + id);
  }
  assert.equal(new Set(GENRES.map((g) => lookOf({ id: "genre-" + g }).picture)).size, GENRES.length);
  assert.deepEqual(families.map((f) => f.levels.map((x) => metalOf({ id: x.id, family: f.id })[0]).join("")), ["ccsggh", "ccsgh", "csgh", "csgh", "csgh", "csg", "csg"]);
  assert.deepEqual([metalOf({ id: "films-7", family: "films" }), metalOf({ id: "x", family: "constructor" }), lookOf({ id: "constructor" }).picture], ["copper", "gold", plain]);
});

test("Badge class names belong to badges alone", async () => {
  for (const file of await readdir(new URL("../css/", import.meta.url)))
    if (file !== "badges.css") assert.doesNotMatch(await readFile(new URL("../css/" + file, import.meta.url), "utf8"), /\.bdg/, file);
});
