// BADGE-2: who can see badges, and what they may say, on the shipped SQL and in the app.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, badge2, clientFor, open, pro2, sql } from "./support/database.js";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
globalThis.document = { documentElement: { dataset: {} }, querySelector: () => null, addEventListener() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { norm } = await import("../js/core/library.js");
const { appState } = await import("../js/core/state.js");
const { plainBadges, shareableFranchise, shareableRows, shownBadges } = await import("../js/core/badges.js");
const { sharedBadges } = await import("../js/features/shared-badges.js");
const { theirBadges } = await import("../js/components/badges.js");
const { profileOverview, personTabs } = await import("../js/components/profile-page.js");

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3";
const badge = (id, more) => ({ id, family: "", n: "3×", name: "Triple bill", look: "gold", say: "Three films in one day", date: "2024-05-01", ...more });
const films = (n, date = "2024-05-01") => badge("films-" + n, { family: "films", n: String(n), name: "Films", look: "film", say: "", date });
async function setup(from = badge2) {
  const db = await open(from), people = {};
  await db.exec(`insert into auth.users values ('${C}')`);
  for (const [name, uid] of [["max", A], ["ben", B], ["cat", C]]) {
    const client = clientFor(db, uid);
    const call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const save = (changes) => call("stubs_save_profile", { changes });
    const { public_id: id } = await save({ username: name, name });
    people[name] = { id, call, save, client, act: (p, action) => call("stubs_connect", { person: p.id, action }), see: (p) => call("stubs_view_person", { person: p.id }),
      badges: (earned, level, more) => call("stubs_save_badges", { earned, choices: { level, from: null, lists: {}, ...more } }) };
  }
  await people.ben.act(people.max, "ask"); await people.max.act(people.ben, "accept");
  return { db, ...people };
}
const own = async (p, uid = A) => (await p.client.from("stubs_profiles").select("badges,badge_picks").eq("user_id", uid).maybeSingle()).data;

test("Badges start private and nothing is kept until they are shared", async () => {
  const { max, ben, cat } = await setup();
  assert.equal(await max.badges([films(10)], "friends"), false);
  assert.equal(await max.badges([films(10)], "me"), false);
  assert.equal(await max.badges([films(10)], null), false);
  assert.deepEqual(await own(max), { badges: [], badge_picks: [] });
  for (const p of [ben, cat]) assert.equal("badges" in (await p.see(max)), false);
});

test("Friends, everyone, a stranger and a blocked person each get the right answer", async () => {
  const { max, ben, cat } = await setup();
  await max.save({ sharing: { badges: "friends" }, badge_picks: ["triple", "franchise-SECRET"] });
  assert.equal(await max.badges([films(10), badge("triple")], "friends"), true);
  const v = await ben.see(max);
  assert.deepEqual([v.badges.map((b) => b.id), v.badge_picks], [["films-10", "triple"], ["triple"]]);
  assert.equal("activity" in v, false, "badges don't bring the activity with them");
  assert.doesNotMatch(JSON.stringify(v), /SECRET/);
  assert.equal("badges" in (await cat.see(max)), false);
  assert.deepEqual(["badges" in (await max.call("stubs_preview_profile", { friend: true })), "badges" in (await max.call("stubs_preview_profile", { friend: false }))], [true, false]);
  await max.save({ sharing: { badges: "everyone" } });
  assert.deepEqual((await cat.see(max)).badges, [], "a wider choice starts empty until the app saves again");
  await max.badges([films(10)], "everyone");
  assert.equal((await cat.see(max)).badges.length, 1);
  await max.act(ben, "block");
  assert.equal(await ben.see(max), null);
});

test("Hiding badges removes them, and a device that is behind can't put them back", async () => {
  const { max, ben } = await setup();
  await max.save({ sharing: { badges: "friends" } });
  await max.badges([films(10)], "friends");
  await max.save({ sharing: { badges: "friends" }, bio: "Hi" });
  assert.equal((await ben.see(max)).badges.length, 1, "other changes leave them alone");
  await max.save({ shared_from: "2024-06-01" });
  assert.deepEqual((await ben.see(max)).badges, []);
  assert.equal(await max.badges([films(10)], "friends"), false, "worked out before the first day was set");
  assert.equal(await max.badges([films(10), films(50, "2024-07-01")], "friends", { from: "2024-06-01" }), true);
  assert.deepEqual((await ben.see(max)).badges.map((b) => b.date), ["", "2024-07-01"]);
  await max.save({ lists: { l1: "friends" } });
  assert.deepEqual((await own(max)).badges, []);
  assert.equal(await max.badges([films(10)], "friends", { from: "2024-06-01" }), false);
  assert.equal(await max.badges([films(10)], "friends", { from: "2024-06-01", lists: { l1: "friends" } }), true);
  await max.save({ sharing: { badges: "me" } });
  assert.deepEqual((await own(max)).badges, []);
  assert.equal("badges" in (await ben.see(max)), false);
});

test("Only known fields are stored, and bad ones are refused", async () => {
  const { db, max } = await setup();
  await max.save({ sharing: { badges: "friends" } });
  await max.badges([{ ...badge("triple"), note: "SECRET" }], "friends");
  assert.deepEqual((await own(max)).badges, [badge("triple")]);
  for (const bad of [{}, [1], [{}], [badge("")], [badge("x", { look: "x onclick=1" })], [badge("x", { date: "soon" })], [badge("x", { name: "x".repeat(81) })], [badge("x", { n: "123456789" })], Array(401).fill(badge("x"))])
    await assert.rejects(max.badges(bad, "friends"), /stubs_badges_invalid/);
  for (const bad of ["x", [1], [""], ["a", "a"], ["a", "b", "c", "d", "e", "f", "g"]]) await assert.rejects(max.save({ badge_picks: bad }), /stubs_badges_invalid/);
  await assert.rejects(max.save({ sharing: { badges: "all" } }), /stubs_sharing_invalid/);
  await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role anon"); await tx.query("select public.stubs_save_badges('[]', '{}')"); }), /permission denied/);
  await max.call("stubs_delete_profile", {});
  assert.equal(await own(max), null);
});

test("The SQL keeps profiles that already exist as they were", async () => {
  const { db, max, ben } = await setup(pro2);
  await max.save({ bio: "Hi", sharing: { activity: "friends" }, lists: { l1: "friends" }, shared_from: "2024-01-01" });
  const before = await ben.see(max);
  await db.exec(await sql("migrations/202612280017_badge2.sql"));
  assert.deepEqual(await ben.see(max), before);
});

let id = 0;
const film = (more) => norm({ id: "f" + ++id, title: "Film " + id, kind: "film", tmdb: id, year: 2020, runtime: 100, watched: "2024-03-0" + (1 + id % 9), ...more });
const many = (n, more) => Array.from({ length: n }, () => film(more));
const choices = (more) => ({ sharing: { badges: "friends" }, lists: {}, shared_from: null, ...more });
const ids = (list) => list.map((b) => b.id);

test("Private viewings, and those before the first shared day, never count", () => {
  appState.store = { entries: [], lists: [], tomb: {} };
  const nine = many(9);
  assert.ok(!ids(sharedBadges(choices(), [...nine, film({ priv: true, runtime: 200 })])).some((x) => x === "films-10" || x === "long"));
  assert.ok(ids(sharedBadges(choices(), [...nine, film()])).includes("films-10"));
  const from = choices({ shared_from: "2024-02-01" });
  for (const out of [{ watched: "2024-01-31" }, { watched: "" }]) assert.ok(!ids(sharedBadges(from, [...nine, film(out)])).includes("films-10"));
  assert.ok(ids(sharedBadges(from, [...nine, film({ watched: "2024-02-01" })])).includes("films-10"));
});

test("With a first shared day, only episodes dated from then count", () => {
  const show = norm({ id: "s", title: "Show", kind: "tv", tmdb: 1, year: 2020, status: "completed", watched: "2024-03-01", eps: { 1: [1, 2, 3] }, epd: { "1.1": "2023-12-31 2024-02-02", "1.2": "2023-12-31" } });
  const [row] = shareableRows([show], "2024-01-01");
  assert.deepEqual([row.epd, row.eps, show.epd["1.2"]], [{ "1.1": "2024-02-02" }, { 1: [1] }, "2023-12-31"]);
  const long = norm({ ...show, eps: { 1: Array.from({ length: 101 }, (_, i) => i + 1) }, epd: Object.fromEntries(Array.from({ length: 101 }, (_, i) => ["1." + (i + 1), i ? "2024-02-02" : "2023-12-31"])) });
  assert.ok(ids(sharedBadges(choices({ shared_from: "2024-01-01" }), [long])).includes("episodes-100"));
  long.epd["1.2"] = "2023-12-31";
  assert.ok(!ids(sharedBadges(choices({ shared_from: "2024-01-01" }), [{ ...long }])).includes("episodes-100"));
  assert.equal(shareableRows([show], "")[0], show);
});

test("A franchise someone made is only named to people who can see that list", () => {
  const seen = many(2), list = { id: "mine", name: "SECRET", franchise: true, u: 1, items: seen.map((e) => ({ title: e.title, kind: "film", year: e.year, tmdb: e.tmdb })) };
  appState.store = { entries: [], lists: [list], tomb: {} };
  const named = (c) => JSON.stringify(sharedBadges(choices(c), seen)).includes("SECRET");
  assert.deepEqual([named({}), named({ lists: { mine: "friends" } }), named({ lists: { mine: "friends" }, sharing: { badges: "everyone" } }), named({ lists: { mine: "everyone" }, sharing: { badges: "everyone" } })], [false, true, false, true]);
  assert.equal(shareableFranchise({ id: "x", catalogue: true }, choices()), true);
  appState.store.lists = [];
});

test("Chosen badges come first, follow their milestone up, and fall back to the newest", () => {
  const earned = [films(10, "2024-01-01"), films(50, "2024-06-01"), badge("triple"), badge("long", { date: "2024-07-01" })];
  assert.deepEqual(ids(shownBadges(earned)), ["long", "films-50", "triple"]);
  assert.deepEqual(ids(shownBadges(earned, ["triple", "films", "gone"])), ["triple", "films-50"]);
  assert.deepEqual(ids(shownBadges(earned, ["gone"])), ["long", "films-50", "triple"]);
});

test("Someone else's badges are checked and escaped before they are drawn", () => {
  const nasty = [badge("<i>", { name: "<img onerror=1>", say: "<b>x", n: "<b>" }), badge("x", { look: '"><script>' }), null, 7, films(10), badge("d", { date: "<u>" })], list = plainBadges(nasty);
  assert.equal(list.length, 3);
  const v = { name: "Max", username: "max", badges: list, badge_picks: ["<i>", 3] };
  for (const html of [theirBadges(list), profileOverview(v, null, {}), profileOverview(v, null, { fixed: true })]) assert.doesNotMatch(html, /<img|<script|<i>|<u>|<b>x/);
  assert.match(theirBadges(list), /<b>3<\/b> earned/);
  assert.doesNotMatch(theirBadges(list), /Still to earn/);
  assert.ok(personTabs(v, null, true).some(([k]) => k === "badges"));
  assert.ok(!personTabs({ ...v, badges: [] }, null, true).some(([k]) => k === "badges"));
});
