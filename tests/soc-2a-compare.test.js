// SOC-2A: comparing two libraries, on the shipped SQL.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, clientFor, open, soc2a } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const film = (id, title, tmdb, more) => ({ id, title, tmdb, kind: "film", year: 1995, u: 1, added: 1, ...more });
const theirs = [
  film("1", "Heat", 1, { watched: "2026-05-01", rating: 5, review: "SECRET", note: "SECRET" }),
  film("1b", "Heat", 1, { watched: "2026-06-01", rating: 0 }),
  film("2", "Casino", 2, { watched: "2026-04-01", rating: 1 }),
  film("3", "Hidden", 3, { watched: "2026-04-01", rating: 1, priv: true }),
  film("4", "Old", 4, { watched: "2020-01-01", rating: 3 }),
  film("5", "Unrated", 5, { watched: "2026-04-02" }),
  film("6", "Only theirs", 6, { watched: "2026-04-02", rating: 4 }),
  film("7", "Number clash", 7, { kind: "tv", watched: "2026-04-02" }),
  film("8", "No link", undefined, { watched: "2026-04-02" }),
  film("w1", "Both want", 21, { wl: true, note: "SECRET" }), film("w2", "Surprise", 22, { wl: true, priv: true }), film("w3", "Want", 23, { wl: true }),
];
const mine = [
  film("a", "Heat", 1, { watched: "2025-01-01", rating: 4.5 }), film("b", "Casino", 2, { rating: 4, priv: true }), film("c", "Hidden", 3, { rating: 1 }), film("d", "Old", 4, { rating: 3 }),
  film("e", "Unrated", 5, { rating: 2 }), film("f", "Number clash", 7, { rating: 2 }), film("g", "No link", undefined, {}), film("h", "Only mine", 9, { rating: 5 }),
  film("x", "Both want", 21, { wl: true }), film("y", "Surprise", 22, { wl: true }), film("z", "Only theirs", 6, { wl: true }),
];
async function setup(left = theirs, right = mine) {
  const db = await open(soc2a), people = {};
  for (const [name, uid, entries] of [["max", A, left], ["ben", B, right]]) {
    const client = clientFor(db, uid);
    const call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const { public_id: id } = await call("stubs_save_profile", { changes: { username: name, name } });
    const cloud = createSupabaseProvider(client, uid);
    await cloud.push({ entries, lists: [], tomb: {} }, await cloud.pull());
    people[name] = { uid, id, save: (changes) => call("stubs_save_profile", { changes }), act: (p, action) => call("stubs_connect", { person: p.id, action }), compare: (p, skip = 0) => call("stubs_compare", { person: p.id, skip }) };
  }
  return { db, ...people };
}
const all = (level) => ({ favourites: level, activity: level, reviews: level, watchlist: level });
const titles = (rows) => rows.map((x) => x.title);

test("A comparison finds what both have, and only from what is shared", async () => {
  const { max, ben } = await setup();
  await ben.act(max, "ask"); await max.act(ben, "accept");
  await max.save({ sharing: all("friends"), favourites: [{ kind: "film", tmdb: 1 }, { kind: "film", tmdb: 2 }, { kind: "film", tmdb: 3 }] });
  await ben.save({ favourites: [{ kind: "film", tmdb: 2 }, { kind: "film", tmdb: 3 }] });
  const c = await ben.compare(max);
  assert.deepEqual([c.name, c.seen, c.rated, c.gap, c.saved], ["max", 4, 3, 1.17, 1]);
  assert.deepEqual(c.titles.map((t) => [t.title, t.mine, t.theirs]), [["Casino", 4, 1], ["Heat", 4.5, 5], ["Old", 3, 3], ["Unrated", 2, null]]);
  assert.deepEqual([titles(c.agree), titles(c.differ), titles(c.favourites), titles(c.watchlist)], [["Old", "Heat"], ["Casino"], ["Casino"], ["Both want"]]);
  assert.doesNotMatch(JSON.stringify(c), /SECRET|Hidden|Surprise|Only|review|note/);
  // An earlier start date hides older viewings here too.
  await max.save({ shared_from: "2026-01-01" });
  assert.deepEqual(titles((await ben.compare(max)).titles), ["Casino", "Heat", "Unrated"]);
});

test("Each setting and connection decides which parts appear", async () => {
  const { max, ben } = await setup();
  const states = { stranger: [async () => {}, 1], asked: [() => ben.act(max, "ask"), 1], friend: [() => max.act(ben, "accept"), 2], removed: [() => max.act(ben, "remove"), 1], blocked: [() => max.act(ben, "block"), 0] };
  for (const [state, [enter, viewer]] of Object.entries(states)) {
    await enter();
    for (const [level, need] of [["me", 3], ["friends", 2], ["everyone", 1]]) for (const [part, key] of [["activity", "seen"], ["watchlist", "watchlist"], ["favourites", "favourites"]]) {
      await max.save({ sharing: { ...all("me"), [part]: level } });
      const c = await ben.compare(max), where = [state, level, part].join(" / "), rest = await ben.compare(max, 1);
      if (!viewer) { assert.deepEqual([c, rest], [null, null], where); continue; }
      assert.deepEqual(["seen", "watchlist", "favourites"].filter((k) => k in c), viewer >= need ? [key] : [], where);
      assert.equal(rest.length, viewer >= need && key === "seen" ? 3 : 0, where);
    }
  }
});

test("Long comparisons arrive in pages, without gaps or repeats", async () => {
  const many = Array.from({ length: 130 }, (_, i) => film("m" + i, "T" + String(i).padStart(3, "0"), 100 + i, { watched: "2026-01-01", rating: 3 }));
  const { max, ben } = await setup(many, many);
  await max.save({ sharing: { activity: "everyone" } });
  const first = await ben.compare(max), got = [...first.titles, ...(await ben.compare(max, 60)), ...(await ben.compare(max, 120))];
  assert.deepEqual([first.seen, first.agree.length, first.differ.length, first.gap], [130, 6, 0, 0]);
  assert.deepEqual(titles(got), many.map((e) => e.title));
  assert.deepEqual(await ben.compare(max, 180), []);
});

globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { compareView, matchOf } = await import("../js/components/compare-view.js");
test("The window explains what it can and can't compare", () => {
  // The taste match, once there are enough ratings to go on.
  assert.deepEqual([[5, 0], [9, 0.5], [9, 1], [9, 2], [9, 4.5], [4, 0], [9, null], [9]].map(([rated, gap]) => matchOf({ rated, gap })), [100, 75, 50, 0, 0, null, null, null]);
  assert.equal(matchOf(null), null);
  const bad = '<img src=x onerror=alert(1)>', t = { title: bad, kind: "film", tmdb: 5, mine: 3, theirs: bad };
  const html = compareView({ name: bad, seen: 61, rated: 1, gap: 0, titles: [t], agree: [t], differ: [t], favourites: [t], watchlist: [t], saved: 1 });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /data-more="seen"/);
  assert.match(compareView({ name: "Max" }), /doesn’t share their activity, favourites or watchlist with you, so those aren’t/);
  assert.match(compareView({ name: "Max", seen: 0, titles: [], favourites: [] }), /any of the same titles yet.*doesn’t share their watchlist with you, so that isn’t/);
});

test("A comparison needs a sign-in and another person", async () => {
  const { db, max, ben } = await setup();
  await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role anon"); await tx.query("select public.stubs_compare(null)"); }), /permission denied/);
  assert.deepEqual([await ben.compare(ben), await ben.compare({ id: "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3" }), await ben.compare({ id: null })], [null, null, null]);
  await max.save({ sharing: { activity: "everyone" } });
  assert.doesNotMatch(JSON.stringify(await ben.compare(max)), new RegExp(A + "|" + B));
});
