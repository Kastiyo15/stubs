// Leaving an account library, resolving choices and the wiring around sync.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { conflictFor } from "./support/conflict.js";

const A = "a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1", library = { project: "proj", id: A, email: "" }, P = `stubs:@proj.${A}:`;
const map = new Map(), storage = { get length() { return map.size; }, key: (i) => [...map.keys()][i] ?? null, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, String(v)), removeItem: (k) => void map.delete(k) };
globalThis.localStorage = storage;
let baseline = null, deleted = [];
globalThis.indexedDB = {
  open(name) {
    if (name === "stubs-library@proj." + A) throw new Error("not available");
    assert.equal(name, "stubs-sync-baseline@proj." + A);
    const open = {};
    queueMicrotask(() => {
      open.result = { close() {}, transaction: () => ({ objectStore: () => ({ get: () => { const r = { result: baseline }; queueMicrotask(() => r.onsuccess()); return r; } }) }) };
      open.onsuccess();
    });
    return open;
  },
  deleteDatabase: (name) => void deleted.push(name),
};
const { removeLocalCopy } = await import("../js/services/library-copy.js");
const { resolveConflict, openConflicts, mergeAccount, countWaiting } = await import("../js/core/account-merge.js");
const store = { entries: [{ id: "a", title: "A", kind: "film", review: "x", u: 5 }], lists: [], tomb: { z: 3 } };

test("Sign-out removes only a fully synced copy, and only that library", async () => {
  const fill = (data = store) => {
    map.clear(); deleted = [];
    map.set("stubs:v2", "device"); map.set("stubs:cfg", "device"); map.set("stubs:@proj.other:v2", "someone else");
    map.set(P + "v2", JSON.stringify(data)); map.set(P + "cfg", "{}");
  };
  const kept = async () => { const size = map.size; assert.equal(await removeLocalCopy(library), false); assert.equal(map.size, size); assert.deepEqual(deleted, []); };
  baseline = { data: store };
  fill({ ...store, entries: [{ ...store.entries[0], review: "unsent" }] }); await kept();
  fill({ ...store, tomb: { z: 3, y: 9 } }); await kept();
  fill(); map.set(P + "conflicts", "[]"); await kept();
  fill(); map.set(P + "draft-new", "{}"); await kept();
  fill(); map.set(P + "v2", "broken"); await kept();
  baseline = null; fill(); await kept();
  baseline = { data: structuredClone(store) }; fill();
  assert.equal(await removeLocalCopy(library), true);
  assert.deepEqual([...map.keys()], ["stubs:v2", "stubs:cfg", "stubs:@proj.other:v2"]);
  assert.deepEqual(deleted, ["stubs-library@proj." + A, "stubs-history@proj." + A, "stubs-sync-baseline@proj." + A]);
  assert.equal(await removeLocalCopy(library), true);
});

test("A choice changes only the details in question", () => {
  const c = conflictFor(mergeAccount), live = { id: "a", title: "A", kind: "film", review: "theirs", rating: 2, custom: 1, u: 9 };
  assert.deepEqual(resolveConflict(c, "mine", live), { ...live, review: "mine" });
  assert.equal(resolveConflict(c, "account", live), undefined);
  assert.equal(resolveConflict({ type: "deleted-there" }, "delete", live), null);
  assert.equal(resolveConflict({ type: "deleted-there" }, "keep", live), undefined);
  assert.equal(openConflicts([c], { entries: [live], lists: [] }).length, 1);
  assert.equal(openConflicts([c], { entries: [{ ...live, review: "mine" }], lists: [] }).length, 0);
});

test("A record missing without a deletion is restored, never deleted from the account", () => {
  const empty = { entries: [], lists: [], tomb: {} };
  const { data, removed } = mergeAccount(empty, store, store);
  assert.deepEqual(data.entries, store.entries);
  assert.equal(removed, 0);
  assert.equal(countWaiting(empty, store), 0);
});

test("Sync is wired for account libraries only", async () => {
  const read = (p) => readFile(new URL("../" + p, import.meta.url), "utf8");
  const [providers, app, html, panel] = await Promise.all(["js/services/storage-providers.js", "js/app.js", "index.html", "js/pages/cloud-account.js"].map(read));
  assert.match(providers, /access\?\.library\.id === library\.id && access\.library\.project === library\.project/);
  assert.match(providers, /return githubProvider\.configured\(\)/);
  assert.ok(app.indexOf("connectAccount(accountAccess, cloudState)") < app.indexOf("initStoreCoordination(startSync"));
  assert.match(html, /id="conflict-alert" data-new="conflicts" hidden/);
  assert.doesNotMatch(panel, /isn’t on yet|sync arrives/);
});
