import test from "node:test";
import assert from "node:assert/strict";
const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
const { all, entryById, libraryDomains, libraryRows, norm, raw, watchedRows, wlAll } = await import("../js/core/library.js");
const { appState } = await import("../js/core/state.js");
const { okDate } = await import("../js/core/validation.js");
const entry = (id, more) => ({ id, title: "Title " + id, kind: "film", year: 2000, watched: "2026-01-02", genres: ["Drama"], tags: ["a"], u: 1, ...more });
const fill = (...entries) => { appState.store = { entries, lists: [], tomb: {} }; };

test("Checked rows are reused until an entry changes", () => {
  fill(entry("1"), entry("2", { wl: true, watched: "" }));
  const first = libraryRows();
  assert.equal(libraryRows(), first);
  assert.deepEqual(first, appState.store.entries.map(norm));
  assert.equal(libraryDomains(), libraryDomains());
  // Replaced, as every edit does.
  appState.store.entries[0] = entry("1", { title: "New", u: 2 });
  assert.equal(libraryRows()[0].title, "New");
  assert.equal(libraryRows()[1], first[1]);
  assert.equal(libraryDomains().byId.get("1").title, "New");
  // Changed in place with a new revision, as sync may do.
  Object.assign(appState.store.entries[0], { title: "Newer", u: 3 });
  assert.equal(raw()[0].title, "Newer");
  // Removed, replaced with a whole new library, and undone.
  const before = appState.store; fill(entry("9"));
  assert.deepEqual(all().map((e) => e.id), ["9"]); assert.equal(wlAll().length, 0);
  appState.store = before; assert.equal(libraryRows().length, 2);
});

test("Editing a copy never reaches the shared rows or the saved entry", () => {
  fill(entry("1"));
  const copy = entryById("1"); copy.title = "x"; copy.genres.push("Horror"); copy.tagColors.a = "x";
  raw()[0].title = "y"; all()[0].rating = 5; watchedRows().length = 0;
  assert.deepEqual(libraryRows(), [norm(entry("1"))]);
  assert.deepEqual(appState.store.entries[0], entry("1"));
  assert.equal(entryById("1", true), undefined); assert.equal(entryById("1", false).id, "1"); assert.equal(entryById("nope"), undefined);
});

test("Remembered dates are still checked", () => {
  for (let i = 0; i < 2; i++) { assert.equal(okDate("2024-02-29"), "2024-02-29"); for (const bad of ["2023-02-29", "2024-13-01", "", null, "2024-2-9"]) assert.equal(okDate(bad), ""); }
});

test("Search redraws once, after typing pauses", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { whenTypingStops } = await import("../js/components/typing.js");
  const box = new EventTarget(), seen = []; whenTypingStops(box, (v) => seen.push(v));
  for (const v of ["a", "al", "ali"]) { box.value = v; box.dispatchEvent(new Event("input")); t.mock.timers.tick(60); }
  assert.deepEqual(seen, []); t.mock.timers.tick(120); assert.deepEqual(seen, ["ali"]);
});
