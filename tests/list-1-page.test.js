// LIST-1: the Lists page: posters, facts, quick lists and the franchise banners.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = globalThis;
globalThis.localStorage = { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} };
const { norm } = await import("../js/core/library.js");
const { listFacts, smartIndex, smartTitles } = await import("../js/core/smart-list-model.js");
const { quickChoices, quickLists } = await import("../js/core/quick-lists.js");
const { continueCard, listCard, posterFan, quickCard } = await import("../js/components/list-cards.js");
const { ruleFields, completeRule } = await import("../js/core/smart-rule-builder.js");

const film = (id, more) => norm({ id, title: id, kind: "film", watched: "2026-05-0" + (1 + (id.length % 9)), po: "/" + id + ".jpg", ...more });
const rows = (n) => Array.from({ length: n }, (_, i) => ({ title: "T" + i, kind: "film", po: "/p" + i + ".jpg", seen: true, rating: 4 }));
const fan = (n) => (posterFan(rows(n)).match(/fan-card/g) || []).length;

test("A list shows five posters, and never four, which can't sit evenly", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(fan), [0, 1, 2, 3, 3, 5, 5]);
});
test("Watched and average count only what was watched and rated", () => {
  assert.deepEqual(listFacts([{ seen: true, rating: 5 }, { seen: true, rating: 4 }, { seen: true, rating: 0 }, { seen: false, rating: 0 }]), { size: 4, watched: 3, average: 4.5 });
  assert.equal(listFacts([]).average, null);
});
test("Smart and custom lists share one card, each with its own label and way in", () => {
  const smart = listCard({ id: "s", name: "Favourite TV Shows", rule: { kind: "tv" } }, rows(5)), custom = listCard({ id: "c", name: "Favourite TV Shows", items: [] }, rows(2));
  assert.match(smart, /data-smart="s".*Smart<\/span>.*5 titles.*All watched.*★ 4\.0/s);
  assert.match(custom, /data-lid="c".*Custom<\/span>/s);
  for (const html of [smart, custom]) assert.match(html, /data-qa-list/);
  assert.doesNotMatch(listCard({ id: "c", name: "New", items: [] }, []), /watched|★/);
});
test("Quick lists skip empty ones and ones already saved, and the next takes the place", () => {
  const data = [film("a", { rating: 5 }), film("bb", { rating: 5 }), film("wish", { wl: true, watched: "", runtime: 80 })], index = smartIndex(data);
  const names = (saved) => quickLists(saved, index).map((x) => x.id);
  assert.deepEqual(names([]).slice(0, 1), ["five"]);
  assert.ok(!names([]).includes("rewatches") && !names([]).includes("tv"));
  assert.ok(!names([{ rule: { rating: 5 } }]).includes("five"));
  assert.ok(names([{ rule: { rating: "5", kind: "film" } }]).includes("five"));
  assert.deepEqual(smartTitles({ rating: "5" }, index).map((e) => e.title).sort(), ["a", "bb"]);
});
test("Every quick list uses rules the Smart List editor can edit", () => {
  const fields = ruleFields([film("a")], {}, []);
  for (const { name, rule } of quickChoices()) for (const [field, value] of Object.entries(rule)) assert.ok(completeRule(fields, { field, value }), name + " " + field);
});
test("A franchise banner shows progress and the next title, and names are escaped", () => {
  const p = { next: { title: "<i>Next</i>", kind: "film", tmdb: 1 }, titles: [{ seen: true, bd: "/wide.jpg" }], completed: 2, total: 7, orderMode: "release", averageRating: 3.8 };
  const html = continueCard({ l: { id: "f", name: "<b>F</b>", catalogue: true }, progress: p });
  assert.match(html, /data-franchise="f".*wide\.jpg.*2 of 7.*★ 3\.8/s);
  assert.doesNotMatch(html + quickCard({ id: "x", name: "<b>", rule: {}, matches: [] }), /<i>|<b>F|<b><b>/);
});
test("The page keeps Smart and Custom filters, and every tab the code knows", async () => {
  const page = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.deepEqual([...page.matchAll(/data-list-kind="(\w+)"/g)].map((m) => m[1]), ["all", "smart", "custom"]);
  assert.deepEqual([...page.matchAll(/data-list-tab="(\w+)"/g)].map((m) => m[1]), ["all", "lists", "franchises", "collections"]);
});
