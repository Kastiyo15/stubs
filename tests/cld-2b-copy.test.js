// Copying a library into an account, on the shipped SQL with simulated sign-in.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, cld3b, clientFor, open } from "./support/database.js";

const map = new Map();
let quota = Infinity;
globalThis.localStorage = {
  get length() { return map.size; }, key: (i) => [...map.keys()][i] ?? null, getItem: (k) => map.get(k) ?? null, removeItem: (k) => void map.delete(k),
  setItem(k, v) { if (String(v).length > quota) throw new Error("QuotaExceededError"); map.set(k, String(v)); },
};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.document = { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } } };
// Just enough IndexedDB for one saved job.
const disks = new Map();
let blocked = false;
globalThis.indexedDB = { open(name) {
  if (blocked && name.startsWith("stubs-library@")) throw new Error("blocked");
  const request = {}, disk = disks.get(name) || disks.set(name, new Map()).get(name);
  queueMicrotask(() => {
    request.result = { createObjectStore() {}, close() {}, transaction() {
      const tx = { objectStore: () => ({ get: (k) => ({ result: structuredClone(disk.get(k)) }), put: (v, k) => (disk.set(k, structuredClone(v)), {}), delete: (k) => (disk.delete(k), {}) }) };
      queueMicrotask(() => tx.oncomplete());
      return tx;
    } };
    request.onsuccess();
  });
  return request;
} };

const { compareLibraries, chosenRecords, addMissing } = await import("../js/core/library-copy.js");
const { wireText } = await import("../js/core/wire.js");
const { createSupabaseProvider } = await import("../js/services/supabase-provider.js");
const copy = await import("../js/services/library-copy.js");

const film = (id, more) => ({ id, title: "Title " + id, kind: "film", year: 2000, watched: "2024-01-01", wl: false, u: 1700000000000, ...more });
const empty = () => ({ entries: [], lists: [], tomb: {} });
const lib = (id = A) => ({ project: "proj", id, email: "" });
const provider = (db, hooks, user = A) => createSupabaseProvider(clientFor(db, user, hooks), user);
const texts = (data) => ["entries", "lists"].flatMap((c) => data[c].map(wireText)).sort();
const local = (id = A) => JSON.parse(map.get(`stubs:@proj.${id}:v2`));
const types = (items) => items.map((i) => i.type + ":" + i.record.id);
async function prepare(db, device, pick = () => false, extra) {
  const account = await copy.readAccount(provider(db));
  const items = compareLibraries(device, account.pulled.data);
  const job = copy.createJob({ records: chosenRecords(items, new Set(items.flatMap((x, i) => (pick(x) ? [i] : [])))), device, account, ...extra });
  await copy.saveJob(lib(), job);
  return { job, items };
}
const library = (n = 12) => ({
  entries: Array.from({ length: n }, (_, i) => film("e" + i, { rating: 4, review: "Review " + i, tags: ["t"], unknownField: i })),
  lists: [{ id: "l1", name: "Ranked", ranked: true, items: [{ title: "Title e2" }, { title: "Title e1" }], u: 5 }], tomb: { old: 1690000000000 },
});
test.beforeEach(() => { map.clear(); disks.clear(); quota = Infinity; blocked = false; });

test("Comparison never decides a risky case by itself", () => {
  const account = { entries: [film("same", { u: 9 }), film("diff", { rating: 2, u: 5 }), film("x1", { title: "Twin" }), film("x2", { title: "Queued", wl: true, watched: "" })],
    lists: [{ id: "L", name: "A", items: [], u: 1 }], tomb: { gone: 1800000000000, older: 1 } };
  const device = { entries: [film("same"), film("diff", { rating: 5 }), film("y1", { title: "Twin", rating: 3 }), film("y2", { title: "Queued", wl: true, watched: "" }),
    film("later", { title: "Twin", watched: "2024-02-02" }), film("gone"), film("older"), film("new"), film("new"), { title: "No ID" }, film("big", { review: "x".repeat(950000) })],
    lists: [{ id: "M", name: "A", items: [], u: 7 }, { id: "N", name: "New", items: [], u: 1 }], tomb: {} };
  const items = compareLibraries(device, account);
  assert.deepEqual(types(items), ["same:same", "differ:diff", "duplicate:y1", "duplicate:y2", "add:later", "deleted:gone", "add:older", "add:new", "blocked:new", "blocked:undefined", "blocked:big", "duplicate:M", "add:N"]);
  assert.equal(items[1].newer, "device");
  assert.deepEqual(items.filter((i) => i.type === "duplicate").map((i) => i.differs), [true, false, false]);
  assert.deepEqual(chosenRecords(items, new Set()).entries.map((e) => e.id), ["later", "older", "new"]);
  const all = chosenRecords(items, new Set(items.keys()));
  assert.ok(all.entries.find((e) => e.id === "gone").u > 1800000000000, "restored on purpose, so it outlives the old deletion");
  assert.ok(!all.entries.some((e) => e.id === "big"));
});
test("A library survives the copy unchanged, and running it again finds nothing new", async () => {
  const db = await open(cld3b), device = library(230), untouched = structuredClone(device);
  map.set("stubs:v2", "device");
  const seen = [], { job } = await prepare(db, device);
  assert.equal((await copy.runJob(provider(db, { max: 60 }), lib(), job, { onProgress: (p) => seen.push(p) })).copied, 231);
  const account = await copy.readAccount(provider(db));
  assert.deepEqual(texts(account.pulled.data), texts(device));
  assert.deepEqual([account.pulled.data.tomb, account.library.state], [device.tomb, "ready"]);
  assert.deepEqual(texts(local()), texts(device));
  assert.deepEqual([device, map.get("stubs:v2")], [untouched, "device"]);
  assert.equal(await copy.readJob(lib()), null);
  assert.deepEqual([seen[0].done, seen.at(-1).stage], [0, "checking"]);
  assert.ok(compareLibraries(device, account.pulled.data).every((i) => i.type === "same"));
});
test("Interrupted at every single request, before or after it is saved, it always resumes", async () => {
  const device = library(210); // two upload batches
  let steps = 0;
  const base = await open(cld3b);
  await copy.runJob(provider(base, { before: () => void steps++ }), lib(), (await prepare(base, device)).job);
  assert.ok(steps >= 10);
  for (const when of ["before", "after"]) {
    const db = await open(cld3b);
    for (let stop = 1; stop <= steps; stop++) {
      map.clear();
      await db.exec("delete from auth.users"); await db.exec(`insert into auth.users values ('${A}')`);
      await prepare(db, device);
      let n = 0;
      await assert.rejects(copy.runJob(provider(db, { [when]: () => { if (++n === stop) throw new Error("lost"); } }), lib(), await copy.readJob(lib())), /reach the cloud/, when + stop);
      assert.equal(map.has(`stubs:@proj.${A}:v2`), stop > steps - 2, "no local copy until everything is verified");
      await copy.runJob(provider(db), lib(), await copy.readJob(lib()));
      const account = await copy.readAccount(provider(db));
      assert.deepEqual(texts(account.pulled.data), texts(device), when + stop);
      assert.equal(account.library.state, "ready");
    }
  }
});
test("Pausing, then cancelling, leaves the account exactly as it was", async () => {
  const db = await open(cld3b), cloud = provider(db);
  const existing = { ...empty(), entries: [film("keep"), film("e1", { rating: 1, u: 1 })] };
  await cloud.push(existing, await cloud.pull());
  const { job } = await prepare(db, library(260), (i) => i.type === "differ");
  let calls = 0;
  assert.deepEqual(await copy.runJob(cloud, lib(), job, { keepGoing: () => ++calls < 2 }), { stopped: true });
  assert.ok((await cloud.pull()).data.entries.length > 100);
  await assert.rejects(copy.prepareLocalCopy(cloud, lib()), { code: "partial" });
  await copy.undoJob(cloud, lib(), await copy.readJob(lib()));
  const after = await copy.readAccount(cloud);
  assert.deepEqual(texts(after.pulled.data), texts(existing));
  assert.deepEqual(after.pulled.data.tomb, {}, "cancelling is not recorded as deleting");
  assert.equal(after.library.state, "ready");
  await copy.runJob(cloud, lib(), (await prepare(db, library(260))).job);
  assert.equal((await cloud.pull()).data.entries.length, 261, "it can be copied again afterwards");
});
test("Changes made on another device are never overwritten", async () => {
  const db = await open(cld3b), cloud = provider(db);
  await cloud.push({ ...empty(), entries: [film("e1", { rating: 1 }), film("e2", { rating: 1 })] }, await cloud.pull());
  const { job } = await prepare(db, library(5), (i) => i.type === "differ");
  const p = await cloud.pull(), edited = structuredClone(p.data);
  edited.entries.find((e) => e.id === "e1").review = "Edited elsewhere";
  await cloud.push(edited, p);
  await assert.rejects(copy.runJob(cloud, lib(), job), { code: "review" });
  assert.equal((await cloud.pull()).data.entries.find((e) => e.id === "e1").review, "Edited elsewhere");
  // Deleted elsewhere after the preview: also needs another look.
  const second = (await prepare(db, library(5), (i) => i.type === "differ")).job;
  const q = await cloud.pull();
  await cloud.push({ ...q.data, entries: q.data.entries.filter((e) => e.id !== "e2"), tomb: { e2: 1900000000000 } }, q);
  await assert.rejects(copy.runJob(cloud, lib(), second), { code: "review" });
});
test("Two devices cannot copy at the same time unless one takes over", async () => {
  const db = await open(cld3b), cloud = provider(db);
  const first = (await prepare(db, library(3))).job, second = (await prepare(db, { ...empty(), entries: [film("z")] })).job;
  let n = 0;
  await copy.runJob(cloud, lib(), first, { keepGoing: () => ++n < 1 });
  await assert.rejects(copy.runJob(cloud, lib(), second), { code: "other" });
  await copy.runJob(cloud, lib(), second, { takeOver: true });
  await copy.undoJob(cloud, lib(), first);
  assert.deepEqual((await cloud.pull()).data.entries.map((e) => e.id), ["z"], "a replaced copy can no longer remove anything");
});
test("No room in this browser stops the copy before anything is sent", async () => {
  const db = await open(cld3b), { job } = await prepare(db, library(20));
  quota = 500;
  blocked = true;
  await assert.rejects(copy.runJob(provider(db), lib(), job), { code: "room" });
  assert.equal((await copy.readAccount(provider(db))).library, null);
  assert.ok(![...map.keys()].some((k) => k.includes("room-check")));
  blocked = false;
  quota = 20000;
  assert.equal((await copy.runJob(provider(db), lib(), (await prepare(db, library(120))).job)).copied, 121);
  assert.equal(map.has(`stubs:@proj.${A}:v2`), false, "too big for the old storage");
  assert.deepEqual(texts(await copy.readLocalCopy(lib())), texts(library(120)), "the larger storage has it all");
});
test("A second device downloads the library without losing its own unsent changes", async () => {
  const db = await open(cld3b), cloud = provider(db);
  await copy.runJob(cloud, lib(), (await prepare(db, library(4))).job);
  map.clear();
  assert.equal((await copy.prepareLocalCopy(cloud, lib())).entries, 4);
  assert.deepEqual(texts(local()), texts(library(4)));
  const mine = local();
  delete mine.copy; // as a version before FIX-5A saves it
  mine.entries = mine.entries.filter((e) => e.id !== "e0").map((e) => (e.id === "e1" ? { ...e, review: "Edited here", u: e.u + 1 } : e)).concat(film("only-here"));
  mine.tomb.e0 = 1900000000000;
  map.set(`stubs:@proj.${A}:v2`, JSON.stringify(mine));
  assert.equal((await copy.prepareLocalCopy(cloud, lib())).differing, 1);
  assert.deepEqual(texts(local()), texts(mine));
  assert.equal(local().tomb.e0, 1900000000000);
  map.set(`stubs:@proj.${A}:v2`, "{broken");
  disks.clear();
  await assert.rejects(copy.prepareLocalCopy(cloud, lib()));
  assert.equal(map.get(`stubs:@proj.${A}:v2`), "{broken", "an unreadable copy is left for recovery");
});
test("Preferences travel by allowlist; keys and tokens never leave the browser", async () => {
  const db = await open(cld3b), cloud = provider(db);
  const profile = { version: 1, settings: { region: "US", home: true }, values: { layout: "grid", nope: ["film1"], cfg: "attack", "v2": "attack" } };
  const { job } = await prepare(db, library(1), undefined, { profile, keys: { tmdb: "SECRET-KEY" } });
  map.set(`stubs:@proj.${A}:layout`, "list");
  await copy.runJob(cloud, lib(), job);
  assert.equal(map.get(`stubs:@proj.${A}:layout`), "list", "an existing choice wins");
  assert.equal(map.get(`stubs:@proj.${A}:nope`), '["film1"]');
  assert.deepEqual(JSON.parse(map.get(`stubs:@proj.${A}:cfg`)), { region: "US", home: true, tmdb: "SECRET-KEY" });
  assert.equal(local().entries.length, 1);
  const stored = JSON.stringify((await db.query("select preference_data from stubs_preferences")).rows) + JSON.stringify((await db.query("select record_data from stubs_records")).rows);
  assert.ok(!stored.includes("SECRET-KEY"));
  map.clear();
  await copy.prepareLocalCopy(cloud, lib());
  assert.equal(map.get(`stubs:@proj.${A}:layout`), "grid");
});
test("One account's copy is invisible to another", async () => {
  const db = await open(cld3b);
  await copy.runJob(provider(db), lib(), (await prepare(db, library(3))).job);
  const other = await copy.readAccount(provider(db, {}, B));
  assert.deepEqual([other.pulled.data, other.library, other.profile], [empty(), null, null]);
  assert.equal(addMissing(empty(), other.pulled.data).data.entries.length, 0);
});
test("An account opened before the copy keeps its preferences and gains the missing ones", async () => {
  const db = await open(cld3b), cloud = provider(db);
  await cloud.saveSettings({ version: 1, profile: { version: 1, settings: { region: "GB" }, values: { sort: "rating" } } }, 0);
  const profile = { version: 1, settings: { region: "US", home: true }, values: { sort: "title", nope: ["film1"] } };
  await copy.runJob(cloud, lib(), (await prepare(db, library(1), undefined, { profile })).job);
  assert.deepEqual((await cloud.settings()).data.profile, { version: 1, settings: { region: "GB", home: true }, values: { sort: "rating", nope: ["film1"] } });
});
