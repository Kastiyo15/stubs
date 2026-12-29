// FEAT-1D: Up next, priorities, quick logging, and where and with whom.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
const { contextText, knownPeople, knownServices, lastPlace, loggedFrom, queueOf, reorderQueue } = await import("../js/core/viewing-context.js");
const { norm } = await import("../js/core/library.js");
const { mergeAccount } = await import("../js/core/account-merge.js");
const { matchesFilter } = await import("../js/core/title-filters.js");
const { compareTitles, PAGE_SORTS } = await import("../js/core/title-sort.js");
const { joinEntryDomains, splitEntryDomains } = await import("../js/core/entry-domains.js");
const { today } = await import("../js/core/format.js");

const wl = (id, more) => norm({ id, title: id, kind: "film", wl: true, added: 1, u: 1, ...more });
const seen = (id, more) => norm({ id, title: id, kind: "film", watched: "2026-12-01", added: 1, u: 1, ...more });

test("New details are tidied, kept only where they belong, and absent when unused", () => {
  const plain = seen("a"), list = wl("b");
  for (const k of ["place", "via", "company", "prio", "upnext"]) assert.ok(!(k in plain) && !(k in list), k);
  const full = seen("a", { place: "home", via: "  Netflix ", company: ["Sam", "sam", " ", "Jo  B", 5], prio: "high", upnext: 3 });
  assert.deepEqual([full.place, full.via, full.company, full.prio, full.upnext], ["home", "Netflix", ["sam", "Jo B"], undefined, undefined]);
  assert.equal(seen("a", { place: "cinema", via: "Netflix" }).via, undefined, "a service only goes with home");
  assert.equal(seen("a", { place: "constructor" }).place, undefined);
  assert.deepEqual([wl("b", { prio: "high", upnext: 2.7, place: "home" }).prio, wl("b", { upnext: 2.7 }).upnext, wl("b", { place: "home" }).place], ["high", 2, undefined]);
  assert.equal(wl("b", { prio: "normal" }).prio, undefined);
  assert.deepEqual(contextText(full), ["At home · Netflix", "With sam, Jo B"]);
  assert.deepEqual(norm(full), full);
});

test("The queue has one order, and reordering only touches what moved", () => {
  const rows = [wl("a", { upnext: 1 }), wl("b", { upnext: 2 }), wl("c", { upnext: 2, added: 5 }), wl("d"), seen("e", { upnext: 1 })];
  assert.deepEqual(queueOf(rows).map((e) => e.id), ["a", "b", "c"]);
  assert.equal(lastPlace(rows), 3);
  const changed = reorderQueue(rows, ["a", "d", "b"]);
  assert.deepEqual(changed.map((e) => [e.id, e.upnext]), [["b", 3], ["c", undefined], ["d", 2]]);
  assert.deepEqual(reorderQueue([wl("a", { upnext: 1 })], ["a"]), []);
});

test("Logging takes a title off the queue and keeps its ID, note and details", () => {
  const e = wl("a", { prio: "high", upnext: 1, note: "From Jo", tmdb: 7, runtime: 100 });
  const out = loggedFrom(e, { watched: "2026-12-28", rating: 3.5, place: "cinema", company: ["Sam"], again: true });
  assert.deepEqual([out.id, out.wl, out.watched, out.rating, out.rewatch, out.note, out.tmdb, out.place, out.company, "prio" in out, "upnext" in out], ["a", false, "2026-12-28", 3.5, true, "From Jo", 7, "cinema", ["Sam"], false, false]);
  assert.equal(loggedFrom(e).watched, today());
  const show = loggedFrom(wl("s", { kind: "tv" }), { status: "watching" });
  assert.deepEqual([show.status, show.ongoing, loggedFrom(wl("s", { kind: "tv" })).status], ["watching", true, "completed"]);
  // An older version of the app keeps details it doesn't know. This one owns them, so clearing works.
  assert.deepEqual(splitEntryDomains({ prio: "high", upnext: 1, place: "home", company: [] }).extra, {});
  assert.equal(joinEntryDomains(splitEntryDomains({ place: "home" })).place, "home");
});

test("Priority sorts and filters, with titles that have none as normal", () => {
  const rows = [wl("low", { prio: "low" }), wl("old"), wl("new", { added: 9 }), wl("high", { prio: "high" })];
  assert.deepEqual([...rows].sort(compareTitles("priority")).map((e) => e.id), ["high", "new", "old", "low"]);
  assert.ok(PAGE_SORTS.watch.includes("priority") && !PAGE_SORTS.watched.includes("priority"));
  assert.deepEqual(rows.filter((e) => matchesFilter(e, "prio", "normal")).map((e) => e.id), ["old", "new"]);
});

test("Names and services used before are suggested, most often first", () => {
  const rows = [seen("a", { place: "home", via: "MUBI", company: ["Sam", "Jo"] }), seen("b", { place: "home", via: "Netflix", company: ["Jo"] }), seen("c", { place: "home", via: "netflix" })];
  assert.deepEqual(knownPeople(rows), ["Jo", "Sam"]);
  assert.deepEqual(knownServices(rows), ["Netflix", "MUBI"]);
});

test("Nothing sent to friends includes where, with whom, priority or the queue", async () => {
  const dir = new URL("../supabase/migrations/", import.meta.url), names = await readdir(dir);
  const sql = (await Promise.all(names.map((n) => readFile(new URL(n, dir), "utf8")))).join("\n");
  assert.ok(sql.includes("stubs_shared_title"));
  for (const key of ["company", "upnext", "prio", "place", "via"]) assert.ok(!sql.includes("'" + key + "'"), key);
});

test("Two devices: people combine, and a logged title never asks about its old place in the queue", () => {
  const box = (...entries) => ({ entries, lists: [], tomb: {} });
  const base = box(wl("a", { upnext: 1 }), seen("b", { company: ["Sam"] }));
  const here = box({ ...loggedFrom(wl("a", { upnext: 1 }), { watched: "2026-12-28" }), u: 5 }, seen("b", { company: ["Sam", "Jo"], u: 5 }));
  const there = box(wl("a", { upnext: 4, prio: "high", u: 6 }), seen("b", { company: ["Sam", "Alex"], u: 6 }));
  const out = mergeAccount(here, there, base, { now: 10 });
  const rows = Object.fromEntries(out.data.entries.map((e) => [e.id, norm(e)]));
  assert.deepEqual([rows.a.wl, rows.a.watched, "upnext" in rows.a, "prio" in rows.a], [false, "2026-12-28", false, false]);
  assert.deepEqual([...rows.b.company].sort(), ["Alex", "Jo", "Sam"]);
  assert.equal(out.conflicts.length, 0);
});
