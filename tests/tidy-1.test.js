// TIDY-1: pages inside your own profile have addresses, windows that save have Cancel,
// missions are on Home, finished challenges are kept apart and Privacy covers levels.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
globalThis.document = { documentElement: { dataset: {} }, querySelector: () => null, addEventListener() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { parseRoute, profileHash } = await import("../js/core/routes.js");
const { personTabs } = await import("../js/components/profile-page.js");
const { homeLevel } = await import("../js/components/level-pages.js");
const { current, finishedHtml } = await import("../js/pages/challenges.js");
const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("Every tab and page of your profile has its own address", () => {
  for (const page of ["diary", "titles", "stats", "reviews", "badges", "watchlist", "lists", "level", "sharing", "preview"]) assert.deepEqual(parseRoute(profileHash(page)), { view: "profile", profile: page });
  assert.deepEqual([profileHash(), profileHash(""), profileHash("x"), parseRoute("#/profile")], ["#/profile", "#/profile", "#/profile", { view: "profile" }]);
  for (const bad of ["#/profile/", "#/profile/x", "#/profile/level/1", "#/profile/constructor"]) assert.equal(parseRoute(bad), null, bad);
});

test("Badges is a tab on your own page even before the first one", () => {
  const tabs = (v) => personTabs({ name: "Ann", ...v }, null, false);
  assert.deepEqual(tabs({ own: true, badges: 0, stats: true }), [["profile", "Overview"], ["stats", "Shared stats"], ["badges", "Badges", 0]]);
  assert.deepEqual(tabs({ badges: [], stats: true }), [["profile", "Profile"], ["stats", "Stats"]]);
});

test("Home shows the level and each mission, and is only a link when there is a page to open", () => {
  const xp = { missions: [{ id: "films", of: 3, have: 1 }, { id: "old", of: 1, have: 1 }] }, at = { level: 38, rank: 4, share: 0.3, left: 620 };
  const html = homeLevel(xp, at, "2027-01", true);
  assert.match(html, /January’s missions.*<a href="#\/profile\/level".*Level 38.*Lead.*620 XP to level 39.*Watch three films.*width:33%.*1 of 3.*class="done".*before 1990.*Done/s);
  assert.doesNotMatch(homeLevel(xp, at, "2027-01", false), /<a |undefined|NaN/);
});

test("Finished challenges are kept apart", () => {
  const race = (name, last) => ({ id: name, name, goal: 5, together: true, media: "film", genre: null, first: "2024-01-01", last, people: [], total: 2 }), all = [race("Now", "2999-01-01"), race("Old", "2024-02-01")];
  assert.deepEqual(current(all).map((c) => c.name), ["Now"]);
  assert.match(finishedHtml(all), /Finished.*Old/s);
  assert.doesNotMatch(finishedHtml(all), /Now/);
  assert.equal(finishedHtml([all[0]]), "");
});

test("Windows that save have Cancel, and Privacy says what sharing badges, stats and levels shows", async () => {
  for (const file of ["pages/challenges", "pages/goals", "pages/shared-lists", "pages/home", "pages/tags", "features/up-next", "features/artwork-editor", "features/list-editor", "features/smart-lists", "services/streaming"]) assert.match(await read("js/" + file + ".js"), /' \+ CANCEL \+ '/, file);
  const privacy = await read("js/components/privacy-text.js");
  for (const words of ["Sharing badges", "Sharing stats", "Sharing your level"]) assert.ok(privacy.includes(words), words);
});
