// This process starts with account A's library open, as after a page reload.
import test from "node:test";
import assert from "node:assert/strict";
const A = "a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1", B = "b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2";
const map = new Map(), prefix = `stubs:@proj.${A}:`;
globalThis.localStorage = { get length() { return map.size; }, key: (i) => [...map.keys()][i] ?? null, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, String(v)), removeItem: (k) => void map.delete(k) };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.document = { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } } };
globalThis.location = { protocol: "https:", hostname: "test.example" };
const device = JSON.stringify({ entries: [{ id: "d", title: "Device", kind: "film" }], lists: [], tomb: {} });
map.set("stubs:library", JSON.stringify({ project: "proj", id: A, email: "a@example.com" }));
map.set("stubs:v2", device);
map.set("stubs:cfg", JSON.stringify({ token: "device-token", repo: "me/data", tmdb: "device-key" }));
map.set("stubs:layout", "grid");
map.set("stubs:nope", '["film1"]');
map.set("stubs:draft-x", JSON.stringify({ time: 1, data: { id: "x" } }));
map.set(`stubs:@proj.${B}:v2`, JSON.stringify({ entries: [{ id: "b", title: "B" }], lists: [], tomb: {} }));

const scope = await import("../js/core/library-scope.js");
const { loadStore, loadCfg, persist, saveCfg, canWriteStore } = await import("../js/core/storage.js");
const { appState } = await import("../js/core/state.js");
const { readPreferenceRaw, writePreferenceRaw, preferenceProfile } = await import("../js/core/preference-store.js");
const { savedDismissals } = await import("../js/core/discovery-feedback.js");
const { providerFor } = await import("../js/services/storage-providers.js");
const { syncOn } = await import("../js/services/sync.js");

test("An account library sees none of the device's or another account's data", () => {
  appState.store = loadStore();
  appState.config = loadCfg();
  assert.deepEqual(appState.store, { entries: [], lists: [], tomb: {} });
  assert.equal(appState.config.token + appState.config.repo + appState.config.tmdb, "");
  assert.equal(readPreferenceRaw("layout"), null);
  assert.equal(savedDismissals().size, 0);
  assert.equal(scope.scopedDatabase("stubs-history"), "stubs-history@proj." + A);
});
test("Saving writes only the open account's keys and never uses the device's GitHub", () => {
  const before = new Map(map);
  appState.store.entries.push({ id: "a", title: "A's film", kind: "film" });
  assert.ok(persist());
  assert.ok(saveCfg());
  writePreferenceRaw("layout", "list");
  for (const [k, v] of before) assert.equal(map.get(k), v, k);
  assert.ok([...map.keys()].filter((k) => !before.has(k)).every((k) => k.startsWith(prefix)));
  assert.deepEqual(preferenceProfile({}).values, { layout: "list" });
  appState.config = { ...appState.config, token: "t", repo: "o/r" };
  assert.equal(syncOn(), false);
  assert.equal(providerFor(null).id, "github");
});
test("Once another tab changes library, this tab can no longer save", () => {
  assert.ok(canWriteStore());
  scope.pointToLibrary({ project: "proj", id: B, email: "" });
  assert.equal(canWriteStore(), false);
  scope.pointToLibrary(null);
  assert.equal(canWriteStore(), false);
  assert.equal(map.get("stubs:v2"), device);
});
test("Damaged or crafted library pointers fall back to the device library", () => {
  for (const bad of ["", "{", "null", '{"project":"p"}', JSON.stringify({ project: "p:x", id: A }), JSON.stringify({ project: "p", id: "../" + A })])
    assert.equal(scope.parseLibrary(bad), null);
  assert.throws(() => scope.pointToLibrary({ project: "p", id: "nope" }));
  assert.equal(scope.libraryPrefix(null), "stubs:");
});
