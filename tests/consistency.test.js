import test from "node:test";
import assert from "node:assert/strict";
import { keyer, norm, uniq } from "../js/core/library.js";
import { customTitles, filterSmartTitles, smartIndex, smartTitles } from "../js/core/smart-list-model.js";
import { withoutListItem, normList } from "../js/core/lists.js";

const row = (id, more = {}) => norm({ id, title: "Example", kind: "film",
  tmdb: 12, year: 2019, watched: "2025-01-01", rating: 4.5, ...more });
const older = row("old", { review: "First viewing", liked: true, fav: true });
const newer = row("new", { watched: "2026-12-23", rating: 0, review: "Rewatch" });

test("Chronological and rated summaries preserve the actual viewing's date, rating and ID", () => {
  const data = [older, newer], before = structuredClone(data);
  const [recent] = uniq(data, "latest"), [rated] = uniq(data);
  assert.deepEqual([recent.id, recent.watched, recent.rating, recent.review], ["new", "2026-12-23", 0, "Rewatch"]);
  assert.deepEqual([rated.id, rated.watched, rated.rating, rated.last], ["old", "2025-01-01", 4.5, "2026-12-23"]);
  assert.equal(rated.views, 2);
  assert.ok(recent.fav);
  assert.deepEqual(data, before);
});

test("Same-day history and ambiguous legacy identities are deterministic", () => {
  const a = row("a", { tmdb: 12, added: 10 }), b = row("b", { tmdb: 12, added: 20 });
  assert.equal(uniq([a, b], "latest")[0].id, "b");
  const legacy = row("legacy", { tmdb: 0 }), remake = row("other-id", { tmdb: 13 });
  assert.equal(keyer([a, legacy])(legacy), keyer([a, legacy])(a));
  assert.equal(uniq([a, remake, legacy]).length, 3);
  assert.equal(uniq([a, legacy], "rated", [a, remake, legacy]).length, 2);
  assert.equal(uniq([a, row("tv", { kind: "tv" })]).length, 2);
});

test("Custom and Smart List summaries never borrow a rating from a different record", () => {
  const item = { title: "Example", kind: "film", tmdb: 12, year: 2019 };
  const data = [older, newer, row("wl", { wl: true, watched: "", rating: 0 })];
  const index = smartIndex(data, [item]);
  const [custom] = customTitles({ items: [item] }, index);
  assert.deepEqual([custom.id, custom.rating, custom.watched], ["old", 4.5, "2025-01-01"]);
  const [matched] = smartTitles({ watchedYear: "2026" }, index);
  assert.deepEqual([matched.id, matched.rating], ["new", 0]);
  const [watchlist] = smartTitles({ source: "watch" }, index);
  assert.deepEqual([watchlist.id, watchlist.rating, watchlist.views], ["wl", 0, 2]);
});

test("Completion is based on latest log status, separate from logged titles and viewing count", () => {
  const completed = row("done", { kind: "tv", tmdb: 2, status: "completed" });
  const latest = row("later", { kind: "tv", tmdb: 2, watched: "2026-12-23", status: "watching", rating: 0 });
  const dropped = row("dropped", { kind: "tv", tmdb: 3, status: "dropped" });
  const hold = row("hold", { kind: "tv", tmdb: 4, status: "hold" });
  const caught = row("caught", { kind: "tv", tmdb: 5, status: "caught" });
  const saved = row("saved", { wl: true, tmdb: 6 });
  const data = [older, newer, completed, latest, dropped, hold, caught, saved];
  const summaries = uniq(data.filter(e => !e.wl));
  assert.equal(summaries.length, 5);
  assert.equal(summaries.filter(e => e.completed).length, 1);
  const index = smartIndex(data);
  assert.equal(smartTitles({ completion: "yes" }, index).length, 1);
  assert.equal(smartTitles({ completion: "no" }, index).length, 4);
  const all = smartTitles({}, index);
  assert.equal(filterSmartTitles(all, "", "watched", "title").length, 5);
  assert.equal(filterSmartTitles(all, "", "unfinished", "title").length, 4);
  assert.equal(filterSmartTitles(all, "", "unwatched", "title").length, 1);
});

test("Removing a membership preserves duplicate occurrences, ranking order and original list", () => {
  const list = normList({ id: "l", name: "Ranked", ranked: true, pinned: true, items: [
    { title: "A", kind: "film" }, { title: "B", kind: "tv" }, { title: "A", kind: "film" }
  ] });
  const before = structuredClone(list);
  const updated = withoutListItem(list, 2, list.items[2]);
  assert.deepEqual(updated.items.map(e => e.title), ["A", "B"]);
  assert.ok(updated.ranked && updated.pinned);
  assert.deepEqual(list, before);
  assert.equal(withoutListItem(list, 1, list.items[2]), null);
  assert.equal(withoutListItem({ ...list, rule: {} }, 0, list.items[0]), null);
});

test("Recommendation suppression shares active feedback and legacy dismissals across views", async () => {
  const { nopeSet } = await import("../js/core/discovery-feedback.js");
  const saved = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => JSON.stringify(key === "stubs:nope" ? ["film1"] : [
    { key: "film2", action: "hide" },
    { key: "tv3", action: "more" },
    { key: "film4", action: "later", until: Date.now() - 10 },
    { key: "film5", action: "series", parts: ["film6"] },
    { key: "tv7", action: "watched" }
  ]) };
  try {
    assert.deepEqual([...nopeSet()], ["film1", "film2", "film5", "film6", "tv7"]);
  } finally {
    if (saved === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = saved;
  }
});

test("Favourite rules follow the title across logs while liked rules match the viewing", () => {
  const index = smartIndex([older, newer]);
  assert.deepEqual(smartTitles({ fav: "yes", watchedYear: "2026" }, index).map(e => e.id), ["new"]);
  assert.deepEqual(smartTitles({ liked: "yes", watchedYear: "2026" }, index), []);
});
