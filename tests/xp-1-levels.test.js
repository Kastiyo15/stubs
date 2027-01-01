// XP-1: what earns XP, which level it makes, and how levels are shown.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
globalThis.document = { documentElement: { dataset: {} }, querySelector: () => null, addEventListener() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { RANKS, SOURCES } = await import("../js/data/ranks.js");
const { costOf, gained, levelFor, workOutXp } = await import("../js/core/levels.js");
const { levelHead } = await import("../js/components/level-ring.js");
const { levelPage: draw, levelUp, xpMessage } = await import("../js/components/picture-part.js");
const levelPage = (xp, at) => draw(xp, at, "2027-01", "Only you can see your level.");
const { wonMessage } = await import("../js/components/badges.js");
const { metalOf, earnedBadges, workOutBadges } = await import("../js/core/badges.js");
const { norm } = await import("../js/core/library.js");
const { readPreferenceRaw, writePreferenceRaw } = await import("../js/core/preference-store.js");
const { mergeProfiles } = await import("../js/core/preference-sync.js");

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
let id = 0;
const film = (x = {}) => norm({ id: "f" + ++id, title: "Film " + id, kind: "film", year: 2001, tmdb: id, watched: "2025-01-05", ...x });
const show = (x = {}) => norm({ id: "s" + ++id, title: "Show " + id, kind: "tv", year: 2001, tmdb: id, status: "watching", ...x });
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const from = (rows) => Object.fromEntries(Object.entries(workOutXp(rows).from).filter(([, v]) => v));

test("Levels cost a little more each time, then 1,000 XP, and never run out", () => {
  const at = (n) => { let sum = 0; for (let l = 1; l < n; l++) sum += costOf(l); return sum; };
  assert.deepEqual([2, 5, 10, 20, 35, 50, 75, 100, 150].map(at), [100, 550, 1800, 6175, 17425, 32350, 57350, 82350, 132350]);
  for (const n of [1, 2, 37, 38, 82, 150, 400]) {
    assert.deepEqual([levelFor(at(n)).level, levelFor(at(n)).into, levelFor(at(n + 1) - 1).level, levelFor(at(n + 1) - 1).left], [n, 0, n, 1]);
  }
  assert.deepEqual([levelFor(0).level, levelFor(0).rank, RANKS[levelFor(at(4)).rank][1], RANKS[levelFor(at(5)).rank][1], levelFor(at(149)).next[1], levelFor(at(150)).next], [1, 0, "Extra", "Walk-on", "Hall of Fame", null]);
});

test("A film pays once, a rewatch once a day, and a rating and a review once a title", () => {
  const a = film({ rating: 4, review: "Good" }), again = (x) => norm({ ...a, id: "x" + ++id, ...x });
  assert.deepEqual(from([a]), { films: 100, ratings: 10, reviews: 30 });
  assert.deepEqual(from([a, again({ watched: "2025-02-01" }), again({ watched: "2025-02-01" }), again({})]), { films: 100, ratings: 10, reviews: 30, rewatches: 50 }, "the same day again adds nothing");
  assert.deepEqual(from([again({ watched: "", rating: 0, review: "" }), again({ watched: "", rating: 0, review: "" })]), { films: 100 }, "a rewatch needs a date");
  assert.deepEqual(from([again({ watched: "", rating: 0, review: " " }), again({ rating: 0, review: "" })]), { films: 100, rewatches: 50 });
  assert.deepEqual(from([film({ wl: true, rating: 5 })]), {}, "the watchlist earns nothing");
  assert.deepEqual(from([film({ priv: true })]), { films: 100 }, "a private viewing is still yours");
});

test("An episode pays once and a show once, whatever lists this device has", () => {
  const s = show({ eps: { 1: [1, 2, 3] }, epd: { "1.1": "2025-03-01 2025-04-01" } });
  assert.deepEqual(from([s]), { episodes: 60 });
  assert.deepEqual(from([s, norm({ ...s, id: "twice" })]), { episodes: 60 }, "two entries can hold the same episode");
  const done = norm({ ...s, status: "completed", watched: "2025-04-02" });
  assert.deepEqual(from([done, norm({ ...done, id: "later", watched: "2025-06-01" })]), { episodes: 60, shows: 100 });
  assert.equal(workOutXp.length, 1, "no episode lists are taken, as they differ by device");
});

test("A milestone badge pays by its metal and any other 250, but franchises and goals nothing", () => {
  const rows = many(50, (i) => film({ watched: "2025-" + String(1 + (i % 2) * 2).padStart(2, "0") + "-10", genres: ["Crime"], directors: ["Ann"] }));
  const earned = earnedBadges(workOutBadges(rows)), pay = { copper: 100, silver: 250, gold: 500, holo: 1000 };
  assert.equal(workOutXp(rows).from.badges, earned.reduce((n, b) => n + (b.family ? pay[metalOf(b)] : 250), 0));
  assert.ok(earned.some((b) => b.id === "films-50") && earned.some((b) => b.id === "genre-Crime"));
});

test("The sources add up to the total, and months take what has a date", () => {
  const rows = [film({ rating: 3, watched: "2026-12-30" }), film({ watched: "2027-01-02", review: "x" }), film({ watched: "" }), show({ eps: { 1: [1, 2] }, epd: { "1.2": "2027-01-03" } })], xp = workOutXp(rows);
  assert.equal(Object.values(xp.from).reduce((a, b) => a + b), xp.total);
  assert.deepEqual([xp.total, xp.months], [380, { "2026-12": 110, "2027-01": 150 }]);
  assert.deepEqual([workOutXp([]).total, workOutXp([]).months], [0, {}]);
  assert.equal(workOutXp(rows.slice(1)).total, 270, "removing an entry takes its XP away");
});

test("A change says what it gave once, and undoing a removal doesn't repeat a level", () => {
  const xp = (total) => ({ total });
  assert.equal(gained(xp(500), xp(500)), null);
  assert.equal(gained(xp(500), xp(400)), null, "losing XP says nothing");
  assert.deepEqual([gained(xp(0), xp(50)).up, gained(xp(50), xp(100)).up, gained(xp(50), xp(100)).xp], [false, true, 50]);
  assert.equal(gained(xp(50), xp(100), 2).up, false);
  assert.deepEqual([gained(xp(500), xp(560)).ranked, gained(xp(100), xp(240)).ranked], [true, false]);
});

test("The profile, page, message and window say the same, at the start and at the top", () => {
  for (const rows of [[], many(3, () => film({ rating: 4 })), many(1500, (i) => film({ watched: "20" + (10 + i % 15) + "-02-1" + i % 10, rating: 4, review: "r" }))]) {
    const xp = workOutXp(rows), at = levelFor(xp.total), top = levelHead(at, ""), all = [top.face, top.line, levelPage(xp, at), xpMessage({ xp: 110, at }, true), levelUp({ xp: 110, at, ranked: true }, "x")];
    for (const html of all) { assert.doesNotMatch(html, /NaN|undefined|Infinity|null/); assert.equal((html.match(/<(?:b|span|div|button|p|small)\b/g) || []).length, (html.match(/<\/(?:b|span|div|button|p|small)>/g) || []).length); }
    for (const html of [all[1], all[2], all[4]]) assert.match(html, new RegExp("Level " + at.level.toLocaleString()));
  }
  assert.match(levelPage(workOutXp([film()]), levelFor(100)), /<dd>3<\/dd>/);
  assert.match(xpMessage({ xp: 110, at: levelFor(0) }, false), /^<div class="lvl-won">.*\+110 XP.*100 XP to level 2/);
  assert.match(levelUp({ xp: 1, at: levelFor(0) }, "New badge"), /<p>New badge<\/p>/);
  const badge = { id: "long", n: "3h+", name: "Long haul", look: "gold", say: "A long film", date: "" };
  assert.match(wonMessage([badge], true, 360), /A long film · \+360 XP/);
  assert.doesNotMatch(wonMessage([badge], true), /XP/);
});

test("Every rank has its picture, and every shared part a globe uses is there", async () => {
  const art = (await import("../js/data/badge-pictures.js")).pictures(), have = new Set([...art.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  const page = levelPage(workOutXp([]), levelFor(0));
  for (const [, name] of (page + art.slice(0, art.indexOf('<g id="bdg-p-'))).matchAll(/(?:href="|url\()#([^")]+)/g)) assert.ok(have.has(name), name);
  for (const [, , picture] of RANKS) assert.ok(have.has("bdg-p-" + picture), picture);
  const css = await read("css/levels.css");
  Object.keys(SOURCES).forEach((_, i) => assert.ok(css.includes(".lvl-c" + i + " ")));
});

test("One switch hides it all, and follows the account", async () => {
  const { hideLevels } = await import("../js/core/levels.js");
  assert.equal(hideLevels(), false);
  writePreferenceRaw("hidelevels", "1");
  assert.deepEqual([hideLevels(), readPreferenceRaw("hidelevels")], [true, "1"]);
  assert.equal(mergeProfiles({ values: { hidelevels: "1" } }, null, null).remote.values.hidelevels, "1");
  assert.match(await read("js/core/preference-store.js"), /rawKeys=[^;]*"hidelevels"/);
  assert.match(await read("js/pages/settings.js"), /spoilerSwitch\("hidelevels"/);
});

test("Level class names belong to levels alone", async () => {
  for (const file of await readdir(new URL("../css/", import.meta.url))) if (file !== "levels.css") assert.doesNotMatch(await read("css/" + file), /\.lvl/, file);
});
