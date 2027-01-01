// PRO-3: the level sits in the top of a profile, badges start the last column, and what
// reads a Letterboxd export is a file of its own.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
globalThis.document = { documentElement: { dataset: {} }, querySelector: () => null, addEventListener() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { personHead, profileOverview } = await import("../js/components/profile-page.js");
const { levelHead } = await import("../js/components/level-ring.js");
const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

const t = { title: "Heat", kind: "film", tmdb: 1, year: 1995, watched: "2026-12-01", rating: 4 };
const badge = { id: "films-50", family: "films", n: "50", name: "Films", look: "film", date: "2026-01-02" };
const s = { dated: 1, months: Array(12).fill(0), ratings: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0], genres: [{ name: "Crime", n: 1 }], loved: [] };
const columns = (v, counts, opts) => profileOverview({ name: "Ann", ...v }, counts, opts).split(/<div class="pro-(?=medals|middle|last)/).map((part, i) => [i ? part.split('"')[0] : "main", ...[...part.matchAll(/<h2[^>]*>([^<]+)/g)].map((m) => m[1])]);

test("Badges come first in the last column, and charts go under the diary", () => {
  assert.deepEqual(columns({ activity: [t], favourites: [t], badges: [badge], watchlist: [t], saved: 1 }, s), [["main", "Favourites", "Recently watched"], ["medals", "Badges"], ["middle", "Diary", "Ratings", "Most watched"], ["last", "Watchlist"]]);
});

test("Columns with nothing in them aren't left empty", () => {
  const look = (...a) => /class="pro-cols([^"]*)"/.exec(profileOverview(...a))[1];
  assert.equal(look({ name: "Ann", activity: [t], badges: [badge] }, s), "");
  assert.equal(look({ name: "Ann", activity: [t] }, s), " two");
  assert.equal(look({ name: "Ann", badges: [badge], watchlist: [t], saved: 1 }, null), " two");
  assert.equal(look({ name: "Ann", badges: [badge] }, null), " one");
  assert.equal(look({ name: "Ann", watchlist: [t], saved: 1 }, null), " one");
  assert.equal(look({ name: "Ann" }, null), " one");
});

test("Your level is one button under your name, and a page without one has no ring", () => {
  const at = { level: 70, rank: 5, share: 0.79, left: 390 };
  const mine = personHead({ name: "Ann", ...levelHead(at, "FACE") });
  assert.match(mine, /class="lvl-face" style="--p:79" data-profile="level">.*FACE.*<h1.*Ann.*<button type="button" data-profile="level" class="lvl-line"><b>Level 70<\/b> <span>Headliner<\/span> <small>390 XP to level 71/);
  assert.equal(mine.match(/<button/g).length, 1);
  assert.doesNotMatch(personHead({ name: "Ann", face: "FACE" }), /lvl-|undefined/);
});

test("The built Letterboxd file reads an export", async () => {
  const part = new Function((await read("generated/letterboxd.js")) + "\nreturn stubsLetterboxd;")();
  const found = part.readOne("Date,Name,Year,Letterboxd URI,Rating\n2026-01-02,Heat,1995,https://boxd.it/1,4.5\n", "ratings");
  const plan = part.stageExport(found, [], []);
  assert.deepEqual(plan.undated.map((e) => [e.title, e.year, e.rating, e.kind]), [["Heat", 1995, 4.5, "film"]]);
  assert.equal(part.wantedFile("diary.csv"), true);
  const [app, worker] = [await read("generated/app.js"), await read("sw.js")];
  assert.doesNotMatch(app, /letterboxd list export/i);
  assert.equal(worker.match(/account\|map\|badges\|letterboxd/g).length, 2);
});
