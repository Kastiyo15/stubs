// FEAT-2C: changing tags everywhere, and wider spoiler protection.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
globalThis.document = { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { cleanTag, existingTag, planTags, tagUsage } = await import("../js/core/tags.js");
const { norm } = await import("../js/core/library.js");
const { parseRoute, routeHash } = await import("../js/core/routes.js");
const { hideEpisodes, hideStories, synopsis } = await import("../js/core/spoilers.js");
const { preferenceProfile, writePreferenceRaw } = await import("../js/core/preference-store.js");
const { mergeProfiles } = await import("../js/core/preference-sync.js");

const LILAC = "#af9aff", MINT = "#6ce4d2", PINK = "#ffacbf";
const film = (id, tags, more) => norm({ id, title: id, kind: "film", tags: Object.keys(tags), tagColors: tags, ...more });
const rows = () => [film("a", { Cosy: MINT, Winter: PINK }), film("b", { cosy: LILAC }), film("c", { Cosy: MINT }, { wl: true }), film("d", { Winter: PINK, Cosy: LILAC, cinema: LILAC }), film("e", {})];
const lists = () => [{ id: "1", name: "Cosy ones", rule: { tag: "Cosy", kind: "film" }, u: 5 }, { id: "2", name: "Hand picked", items: [] }, { id: "3", name: "Snow", rule: { tag: "Winter" } }];
const result = (plan) => plan.entries.map(({ e, patch }) => [e.id, patch.tagColors]);

test("Usage counts the diary, the watchlist and Smart Lists, with the usual colour", () => {
  assert.deepEqual(tagUsage(rows(), lists()).map((t) => [t.name, t.diary, t.watch, t.lists, t.color]), [["Cosy", 2, 1, 1, MINT], ["Winter", 2, 0, 1, PINK], ["cinema", 1, 0, 0, LILAC], ["cosy", 1, 0, 0, LILAC]]);
  assert.deepEqual(tagUsage([], []), []);
});

test("Renaming keeps the order and other tags, and moves Smart Lists along", () => {
  const plan = planTags(rows(), lists(), ["Winter"], "Snowy", PINK);
  assert.deepEqual(plan.entries.map(({ e, patch }) => [e.id, patch.tags]), [["a", ["Cosy", "Snowy"]], ["d", ["Snowy", "Cosy", "cinema"]]]);
  assert.deepEqual(plan.entries[1].patch.tagColors, { Snowy: PINK, Cosy: LILAC, cinema: LILAC });
  assert.deepEqual(plan.lists, [{ id: "3", name: "Snow", rule: { tag: "Snowy" } }]);
  assert.deepEqual(plan.stranded, []);
});

test("Merging leaves one tag per entry in one colour, and only touches what changes", () => {
  const plan = planTags(rows(), lists(), ["Cosy", "cosy", "Winter"], "Cosy", MINT);
  assert.deepEqual(result(plan), [["a", { Cosy: MINT }], ["b", { Cosy: MINT }], ["d", { Cosy: MINT, cinema: LILAC }]], "c already matches");
  assert.deepEqual(plan.lists.map((l) => [l.id, l.rule]), [["3", { tag: "Cosy" }]]);
  // Into a tag that wasn't selected: entries that already had it take the colour too.
  assert.deepEqual(result(planTags(rows(), [], ["cinema"], "Winter", MINT)), [["a", { Cosy: MINT, Winter: MINT }], ["d", { Winter: MINT, Cosy: LILAC }]]);
});

test("Recolouring changes nothing else, and deleting reports Smart Lists instead of widening them", () => {
  const paint = planTags(rows(), lists(), ["Cosy"], "Cosy", PINK);
  assert.deepEqual([paint.entries.map(({ e }) => e.id), paint.lists], [["a", "c", "d"], []]);
  assert.deepEqual(planTags(rows(), lists(), ["Cosy"], "Cosy", "red").entries, [], "an unknown colour is ignored");
  const gone = planTags(rows(), lists(), ["Cosy"]);
  assert.deepEqual(result(gone), [["a", { Winter: PINK }], ["c", {}], ["d", { Winter: PINK, cinema: LILAC }]]);
  assert.deepEqual([gone.lists, gone.stranded.map((l) => l.name)], [[], ["Cosy ones"]]);
});

test("A plan survives being stored again, and never edits the entries it was given", () => {
  const before = rows(), copy = structuredClone(before);
  for (const { e, patch } of planTags(before, lists(), ["Cosy"], "Warm", MINT).entries) {
    const saved = norm({ ...e, ...patch });
    assert.deepEqual([saved.tags, saved.tagColors], [patch.tags, patch.tagColors]);
  }
  assert.deepEqual(before, copy);
});

test("Typed names are tidied and matched to a tag that exists", () => {
  assert.equal(cleanTag("  " + "x".repeat(50)).length, 36);
  assert.equal(existingTag("COSY", ["Cosy", "Winter"], ["Winter"]), "Cosy");
  assert.equal(existingTag("COSY", ["Cosy"], ["Cosy"]), "COSY", "changing only the capitals of a tag");
  assert.equal(existingTag("cosy", ["Cosy", "cosy"]), "cosy");
});

test("The Tags page has its own address", () => {
  assert.deepEqual(parseRoute(routeHash("tags")), { view: "tags" });
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const part of ['<section id="tags" hidden>', "css/tags.css"]) assert.ok(html.includes(part), part);
});

test("Spoiler choices are off to begin with, and follow the person", () => {
  assert.deepEqual([hideEpisodes(), hideStories()], [false, false]);
  writePreferenceRaw("spoil", "1"); writePreferenceRaw("spoilstory", "1");
  assert.deepEqual([hideEpisodes(), hideStories()], [true, true]);
  const { remote } = mergeProfiles(preferenceProfile({}), null, null);
  assert.deepEqual([remote.values.spoil, remote.values.spoilstory], ["1", "1"]);
});

test("Covered descriptions wait behind a button and are escaped", () => {
  assert.equal(synopsis("", true), "");
  assert.equal(synopsis("A <b>", false), '<p class="synopsis">A &lt;b&gt;</p>');
  assert.match(synopsis("A <b>", true), /^<details class="synopsis-cover"><summary>Show description<\/summary><p class="synopsis">A &lt;b&gt;<\/p><\/details>$/);
});
