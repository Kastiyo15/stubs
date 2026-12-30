// Moving the library to IndexedDB, saving there, and every way that can go wrong.
import test from "node:test";
import assert from "node:assert/strict";
import { Browser, wait } from "./support/browser.js";
import { applyChanges, changesBetween, choose, fingerprint, sameDiary } from "../js/core/library-store.js";

const awake = setInterval(() => {}, 1000);
test.after(() => clearInterval(awake));

const film = (id, more) => ({ id, title: "Title " + id, kind: "film", watched: "2024-01-01", wl: false, u: 1700000000000, ...more });
const library = (n) => ({ entries: Array.from({ length: n }, (_, i) => film("e" + i, { review: i % 4 ? "" : "Good “" + i + "”", odd: { keep: [i, null] } })),
  lists: [{ id: "l1", name: "List", items: [{ title: "Title e1" }], u: 5 }], tomb: { gone: 1690000000000 } });
const start = (n, more) => { const b = Object.assign(new Browser(), more); if (n !== null) b.disk.set("stubs:v2", JSON.stringify(library(n))); return b; };
const store = (tab) => tab.app.appState.store;
const plain = (v) => JSON.parse(JSON.stringify(v));
const edit = (tab, id, review) => tab.app.writes.saveEntry({ ...plain(store(tab).entries.find((e) => e.id === id) || film(id)), review });
const review = (data, id) => data.entries.find((e) => e.id === id)?.review;
const main = (b) => { const s = b.slots(), head = s?.get("head"); return head && { ...s.get(head.slot), head }; };
// How the version before FIX-5A saves: it reads three fields and writes them back,
// with a later date on what changed and a note of what was deleted.
const olderVersion = (b, change) => { const { entries, lists, tomb } = b.text(), s = plain({ entries, lists, tomb }); change(s);
  s.entries = s.entries.map((e) => (e.review === review({ entries }, e.id) ? e : { ...e, u: Date.now() + 5 }));
  for (const e of entries) if (!s.entries.some((x) => x.id === e.id)) s.tomb[e.id] = Date.now() + 5;
  b.disk.set("stubs:v2", JSON.stringify(s)); };
const full = (b) => { b.room = b.used() + 10; };

for (const n of [0, 1, 500, 3000]) test("Moving " + n + " titles copies every record and leaves the old copy alone", async () => {
  const b = start(n), before = b.disk.get("stubs:v2"), tab = await b.open();
  await wait(n / 20);
  assert.equal(b.disk.get("stubs:v2"), before);
  assert.ok(sameDiary(main(b).data, library(n)));
  assert.deepEqual([tab.storeInfo().place, tab.storeInfo().old, tab.ready, tab.notices], ["large", "current", 1, []]);
  tab.close();
  const again = await b.open();
  assert.ok(sameDiary(store(again), library(n)));
  assert.deepEqual([again.storeInfo().place, again.notices, again.kept], ["large", [], []]);
});
test("A first visit starts in the larger storage, with an old copy from the first save", async () => {
  const b = start(null), tab = await b.open();
  assert.equal(b.disk.has("stubs:v2"), false);
  assert.ok(edit(tab, "a", "first"));
  await wait(10);
  assert.equal(review(main(b).data, "a"), "first");
  assert.equal(review(b.text(), "a"), "first");
});
test("A copy that doesn't match is not used, and nothing changes", async () => {
  const b = start(20), before = b.disk.get("stubs:v2");
  b.spoil = (k, v) => (k === "a" ? { ...v, data: { ...v.data, entries: v.data.entries.map((e, i) => (i === 7 ? { ...e, review: "wrong" } : e)) } } : v);
  const tab = await b.open();
  await wait(20);
  assert.deepEqual([tab.storeInfo().place, tab.storeInfo().unmoved, b.disk.get("stubs:v2")], ["small", "mismatch", before]);
  assert.equal(b.slots().size, 0);
  assert.ok(edit(tab, "e1", "still works"));
  tab.close();
  b.spoil = null;
  const next = await b.open();
  await wait(20);
  assert.deepEqual([next.storeInfo().place, review(store(next), "e1"), review(main(b).data, "e1")], ["large", "still works", "still works"]);
});
test("Closing at any stage of the move or a save never loses a title or an edit", async () => {
  for (const limited of [false, true]) {
    const stages = [];
    const probe = start(30);
    if (limited) { (await probe.open()).close(); full(probe); }
    const t = await probe.open({ at: (s) => void stages.push(s) });
    edit(t, "e1", "x".repeat(300));
    await wait(20);
    assert.ok(stages.length >= 6, stages.join());
    for (let k = 0; k < stages.length; k++) {
      const b = start(30);
      if (limited) { (await b.open()).close(); full(b); }
      let seen = 0;
      const tab = await b.open({ at: () => (seen++ === k ? "close" : "") });
      let saved = false;
      if (tab.alive) try { saved = edit(tab, "e1", "x".repeat(300)); } catch {}
      saved &&= tab.alive || seen > k + 1;
      await wait(20);
      if (tab.alive) tab.close();
      b.room = Infinity;
      const next = await b.open(), now = store(next);
      assert.equal(now.entries.length, 30, `${limited} stage ${k} ${stages[k]}`);
      assert.ok(["Good “0”"].includes(review(now, "e0")) && next.canWriteStore());
      if (saved) assert.equal(review(now, "e1").length, 300, `edit kept, ${limited} stage ${k} ${stages[k]}`);
      next.close();
    }
  }
});
test("A save the larger storage never confirmed is found in the old copy", async () => {
  const b = start(10);
  (await b.open()).close();
  const tab = await b.open({ at: (s) => (s.startsWith("disk put") ? "close" : "") });
  assert.ok(edit(tab, "e1", "just in time"));
  await wait(10);
  assert.equal(review(main(b).data, "e1"), "");
  const next = await b.open();
  await wait(10);
  assert.equal(review(store(next), "e1"), "just in time");
  assert.equal(review(main(b).data, "e1"), "just in time");
  assert.deepEqual([next.notices, next.kept], [[], []]);
});
test("Once the old copy is full, saves carry on and unconfirmed ones come back from the note", async () => {
  const b = start(40);
  const first = await b.open();
  await first.app.base.putSyncBaseline("dest", { data: "synced" });
  full(b);
  const frozen = b.disk.get("stubs:v2");
  assert.ok(edit(first, "e1", "y".repeat(500)));
  await first.stored();
  assert.deepEqual([first.storeInfo().old, first.notices, b.disk.get("stubs:v2") === frozen], ["stopped", ["stopped"], true]);
  assert.equal(review(main(b).data, "e1").length, 500);
  // An older version must not find what was last synced, or it would send old details back.
  assert.deepEqual([...b.slots("stubs-sync-baseline").keys()], ["dest@5a"]);
  assert.deepEqual(await first.app.base.getSyncBaseline("dest"), { data: "synced" });
  first.close();
  const tab = await b.open({ at: (s) => (s.startsWith("disk put") ? "close" : "") });
  assert.equal(tab.notices.length, 0);
  assert.ok(edit(tab, "e2", "noted"));
  tab.alive = true; // the edit is accepted; the browser closes during the write below
  await wait(10);
  assert.notEqual(review(main(b).data, "e2"), "noted");
  const next = await b.open();
  await wait(10);
  assert.deepEqual([review(store(next), "e1").length, review(store(next), "e2"), review(main(b).data, "e2")], [500, "noted", "noted"]);
  assert.ok(next.app.writes.removeEntry("e3"));
  await next.stored();
  next.close();
  const last = await b.open();
  assert.equal(store(last).entries.some((e) => e.id === "e3"), false);
  assert.ok(store(last).tomb.e3);
});
test("A change too big for the note is reported if it was lost", async () => {
  const b = start(5);
  const tab = await b.open();
  await tab.app.base.putSyncBaseline("dest", {});
  tab.close();
  full(b);
  const again = await b.open({ at: (s) => (s === "disk put a" || s === "disk put b" ? "close" : "") });
  assert.ok(again.app.writes.transaction(() => { for (let i = 0; i < 300; i++) again.app.writes.saveEntry(film("n" + i), true); }));
  await wait(10);
  const next = await b.open();
  await wait(10);
  assert.deepEqual([store(next).entries.length, next.notices], [5, ["lost-last"]]);
  assert.equal(b.slots("stubs-sync-baseline")?.size || 0, 0, "sync starts afresh, so the account isn't overwritten");
});
test("Going back to the older version and returning keeps its edits", async () => {
  const b = start(10), tab = await b.open();
  edit(tab, "e1", "new version");
  await wait(10);
  tab.close();
  assert.equal(review(b.text(), "e1"), "new version", "the older version sees everything");
  olderVersion(b, (s) => { s.entries[2].review = "older version"; s.entries.pop(); });
  const next = await b.open();
  await wait(10);
  assert.deepEqual([review(store(next), "e1"), review(store(next), "e2"), store(next).entries.length], ["new version", "older version", 9]);
  assert.deepEqual([next.notices, next.kept.map(([l, d]) => [l, d.entries.length])], [["old-version"], [["Before edits in older version", 10]]]);
  next.close();
  const last = await b.open();
  assert.deepEqual([last.notices, last.kept, review(store(last), "e2")], [[], [], "older version"]);
});
test("Edits made in an old copy that had stopped are combined, with both copies kept", async () => {
  const b = start(10), tab = await b.open();
  await tab.app.base.putSyncBaseline("dest", { data: 1 });
  full(b);
  edit(tab, "e1", "z".repeat(200));
  await tab.stored();
  tab.close();
  olderVersion(b, (s) => { s.entries[2] = { ...s.entries[2], review: "older", u: Date.now() }; });
  const next = await b.open();
  await wait(20);
  const check = (d) => assert.deepEqual([review(d, "e1").length, review(d, "e2"), d.entries.length], [200, "older", 10]);
  check(store(next)); check(main(b).data);
  assert.deepEqual([next.notices, next.kept.length, b.slots("stubs-sync-baseline").size], [["combined"], 2, 0]);
  next.close();
  const last = await b.open();
  assert.deepEqual([last.notices, last.kept], [[], []]);
  check(store(last));
});
test("Without IndexedDB everything works as before, and catches up later", async () => {
  const b = start(10, { down: true }), before = b.disk.get("stubs:v2"), tab = await b.open();
  assert.deepEqual([tab.storeInfo().place, b.disk.get("stubs:v2"), tab.ready], ["small", before, 1]);
  assert.ok(edit(tab, "e1", "one"));
  assert.deepEqual(Object.keys(b.text()), ["entries", "lists", "tomb"], "same format as before");
  tab.close();
  b.down = false;
  const moved = await b.open();
  await wait(10);
  edit(moved, "e1", "two");
  await wait(10);
  moved.close();
  b.down = true;
  const off = await b.open();
  assert.equal(review(store(off), "e1"), "two");
  assert.ok(edit(off, "e1", "three"));
  off.close();
  b.down = false;
  const back = await b.open();
  await wait(10);
  assert.deepEqual([review(store(back), "e1"), review(main(b).data, "e1"), back.notices], ["three", "three", []]);
});
test("An older version's edits survive a visit without IndexedDB", async () => {
  const b = start(10), tab = await b.open();
  for (const t of ["1", "2", "3"]) { edit(tab, "e1", t); await wait(5); }
  tab.close();
  olderVersion(b, (s) => { s.entries[2].review = "older"; });
  b.down = true;
  const off = await b.open();
  assert.ok(edit(off, "e3", "offline"));
  off.close();
  b.down = false;
  const back = await b.open();
  assert.deepEqual(["e1", "e2", "e3"].map((id) => review(store(back), id)), ["3", "older", "offline"]);
});
test("With a stopped old copy and no IndexedDB, the older copy opens but can't be edited", async () => {
  const b = start(10), tab = await b.open();
  full(b);
  edit(tab, "e1", "w".repeat(100));
  await tab.stored();
  tab.close();
  b.down = true;
  const off = await b.open(), disk = JSON.stringify([...b.disk]);
  assert.deepEqual([off.canWriteStore(), edit(off, "e2", "no"), JSON.stringify([...b.disk]) === disk], [false, false, true]);
  assert.match(off.storeWriteStatus(), /older copy and can’t be edited/);
});
test("A write that fails is retried, and sync waits for it", async () => {
  const b = start(10, { quick: true }), tab = await b.open();
  full(b);
  b.failWrites = true;
  assert.ok(edit(tab, "e1", "v".repeat(100)));
  assert.equal(await tab.stored(), false);
  assert.match(tab.storeWriteStatus(), /aren’t stored yet/);
  b.failWrites = false;
  await wait(60);
  assert.deepEqual([await tab.stored(), tab.storeWriteStatus(false), review(main(b).data, "e1").length], [true, "", 100]);
});
test("After a crash the old copy can be behind, and the newer save still wins", async () => {
  for (const back of ["original", "earlier save", "nothing"]) {
    const b = start(10), original = new Map(b.disk), tab = await b.open();
    edit(tab, "e1", "one"); await wait(10);
    const earlier = new Map(b.disk);
    edit(tab, "e1", "two"); await wait(10);
    tab.close();
    b.disk = back === "nothing" ? new Map() : new Map(back === "original" ? original : earlier);
    const next = await b.open();
    await wait(15);
    assert.deepEqual([review(store(next), "e1"), review(b.text(), "e1"), next.notices, next.kept], ["two", "two", [], []], back);
  }
});
test("An unreadable latest save falls back to the best copy left", async () => {
  const b = start(10), tab = await b.open();
  edit(tab, "e1", "one"); await wait(10);
  edit(tab, "e1", "two"); await wait(10);
  tab.close();
  const s = b.slots();
  s.set(s.get("head").slot, { broken: true });
  const next = await b.open();
  assert.deepEqual([review(store(next), "e1"), next.notices], ["two", []], "the old copy has it");
  next.close();
  const c = start(10), t = await c.open();
  full(c);
  edit(t, "e1", "q".repeat(50)); await t.stored();
  edit(t, "e1", "r".repeat(60)); await t.stored();
  t.close();
  c.slots().set(c.slots().get("head").slot, { broken: true });
  const u = await c.open();
  assert.deepEqual([review(store(u), "e1").length, u.notices], [50, ["earlier"]]);
});
test("Two tabs: only one edits, and the other never writes over it", async () => {
  for (const limited of [false, true]) {
    const b = start(10), one = await b.open();
    if (limited) { full(b); edit(one, "e5", "p".repeat(80)); await one.stored(); }
    const two = await b.open();
    assert.deepEqual([one.canWriteStore(), two.canWriteStore(), two.ready], [true, false, 0]);
    assert.ok(edit(one, "e1", "from one"));
    await one.stored(); await wait(10);
    one.close();
    two.events.focus();
    await wait(5);
    assert.equal(edit(two, "e2", "from two"), false);
    assert.match(two.storeWriteStatus(), /changed in another tab/);
    two.close();
    const three = await b.open();
    assert.deepEqual([review(store(three), "e1"), review(store(three), "e2")], ["from one", ""]);
  }
});
test("MySpace gets the open library, and nothing from a tab that may be behind", async () => {
  const b = start(10), one = await b.open();
  assert.equal(one.savedEntries().length, 10);
  full(b);
  edit(one, "new", "a new title"); await one.stored();
  const two = await b.open();
  assert.deepEqual([one.savedEntries().length, two.savedEntries()], [11, undefined]);
  assert.equal(await start(null).open().then((t) => t.savedEntries()), null);
});
test("An account library opens, moves and goes separately from the device's", async () => {
  const A = "a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1", lib = { project: "proj", id: A, email: "" }, P = `stubs:@proj.${A}:`, D = "stubs-library@proj." + A;
  const b = start(10), device = await b.open();
  await device.app.copy.prepareLocalCopy({ pull: async () => ({ data: library(3), version: { rev: 1, entries: {}, lists: {} } }), settings: async () => ({ data: {} }) }, lib);
  assert.deepEqual([main(b).data.entries.length, b.slots(D).get("a").data.entries.length, b.text(P + "v2").entries.length], [10, 3, 3]);
  device.close();
  b.disk.set("stubs:library", JSON.stringify(lib));
  const account = await b.open();
  assert.deepEqual([store(account).entries.length, account.storeInfo().place, account.notices], [3, "large", []]);
  edit(account, "e1", "account only"); await wait(10);
  account.close();
  // An older version signs out and removes the keys, but doesn't know the database.
  for (const k of [...b.disk.keys()]) if (k.startsWith(P)) b.disk.delete(k);
  b.disk.delete("stubs:library");
  const back = await b.open();
  assert.deepEqual([store(back).entries.length, review(store(back), "e1"), await back.app.copy.readLocalCopy(lib)], [10, "", null]);
  await back.app.removeLeftovers(null);
  assert.equal(b.dbs.has(D), false);
  assert.ok(b.dbs.has("stubs-library"));
  await back.app.copy.prepareLocalCopy({ pull: async () => ({ data: library(3), version: { rev: 1, entries: {}, lists: {} } }), settings: async () => ({ data: {} }) }, lib);
  await back.app.removeLeftovers(null);
  assert.ok(b.dbs.has(D), "a library still in use stays");
  assert.ok(await back.app.copy.removeLocalCopy(lib, { force: true }));
  assert.equal(b.dbs.has(D), false);
});
test("The note of changes restores exactly what changed", () => {
  const a = library(6), after = plain(a);
  after.entries.splice(2, 1); after.entries[0].review = "changed"; after.entries.push(film("new")); after.lists = []; after.tomb = { e2: 9 };
  const changes = plain(changesBetween(a, after));
  assert.deepEqual([changes.put.entries.length, changes.gone.entries], [2, ["e2"]]);
  assert.ok(sameDiary(applyChanges(a, changes), after));
  assert.equal(changesBetween(library(0), library(500)), null);
});
test("Choosing a copy never picks an older one quietly", () => {
  const at = (rev, id, more) => ({ rev, id, mirrored: true, data: library(rev), ...more }), text = (rev, id) => JSON.stringify({ copy: { rev, id }, ...library(rev) });
  const pick = (saved, t, note = null, older = false) => { const r = choose({ stored: { head: { rev: saved.rev, id: saved.id }, saved, older }, text: t, note }); return [r.data.entries.length, r.notice || ""]; };
  assert.deepEqual(pick(at(5, "a"), text(5, "a")), [5, ""]);
  assert.deepEqual(pick(at(5, "a"), text(6, "b")), [6, ""]);
  assert.deepEqual(pick(at(5, "a", { mirrored: false }), text(3, "c"), { stopped: true }), [5, ""]);
  assert.deepEqual(pick(at(5, "a"), "{damaged"), [5, ""]);
  assert.deepEqual(pick(at(5, "a"), text(5, "z")), [5, "combined"]);
  const lost = choose({ stored: { head: null }, text: text(3, "c"), note: { stopped: true, rev: 9 } });
  assert.deepEqual([lost.data.entries.length, lost.notice, lost.dropBase], [3, "earlier", true]);
  assert.equal(fingerprint("ab") === fingerprint("ba"), false);
});
