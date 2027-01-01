// PRO-1: profile charts, diaries and title lists, on the shipped SQL and in the app.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, clientFor, open, pro1 } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3", YEAR = new Date().getFullYear();
const film = (id, title, more) => ({ id, title, kind: "film", year: 1995, u: 1, added: 1, tmdb: 100 + Number(id), ...more });
async function setup(maxs, bens = []) {
  const db = await open(pro1), people = {};
  await db.exec(`insert into auth.users values ('${C}')`);
  for (const [name, uid, entries] of [["max", A, maxs], ["ben", B, bens], ["cat", C, []]]) {
    const client = clientFor(db, uid);
    const call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const { public_id: id } = await call("stubs_save_profile", { changes: { username: name, name } });
    people[name] = { id, call, share: (activity, reviews = activity, more = {}) => call("stubs_save_profile", { changes: { sharing: { activity, reviews }, ...more } }),
      act: (p, action) => call("stubs_connect", { person: p.id, action }), stats: (p, member = false) => call("stubs_person_stats", { person: p.id, member }),
      titles: (p, part, filter = {}, skip = 0) => call("stubs_person_titles", { person: p.id, part, filter, skip }) };
    const cloud = createSupabaseProvider(client, uid);
    if (entries.length) await cloud.push({ entries, lists: [], tomb: {} }, await cloud.pull());
  }
  await people.max.share("friends");
  await people.ben.act(people.max, "ask"); await people.max.act(people.ben, "accept");
  return { db, ...people };
}
const names = (r) => r.rows.map((t) => t.title);
const diary = [
  film("1", "Heat", { watched: YEAR + "-01-05", rating: 5, liked: true, genres: ["Crime", "Drama"], review: "GOOD", note: "SECRET" }),
  film("9", "Heat", { tmdb: 101, watched: YEAR + "-01-20", rewatch: true, genres: ["Crime"] }),
  film("2", "Casino", { watched: "2020-03-02", rating: 3.5, genres: ["Crime"], year: 1996 }),
  film("3", "Ronin", { watched: "2021-07-01", rating: 4, genres: ["Action"], kind: "tv" }),
  film("4", "SECRET", { watched: YEAR + "-01-06", rating: 0.5, priv: true, liked: true, genres: ["SECRET"] }),
  film("5", "Undated", { watched: "", tmdb: 0, rating: 2 }),
];

test("Charts count what is shared and nothing else", async () => {
  const { max, ben, cat } = await setup(diary, [film("7", "Heat", { tmdb: 101, watched: "2019-01-01", rating: 1 })]);
  const s = await ben.stats(max);
  assert.deepEqual([s.dated, s.year, s.months, s.years], [4, YEAR, [2, ...Array(11).fill(0)], [YEAR, 2021, 2020]]);
  assert.deepEqual(s.ratings, [0, 0, 0, 1, 0, 0, 1, 1, 0, 1]);
  assert.deepEqual(s.genres, [{ name: "Crime", n: 2 }, { name: "Action", n: 1 }, { name: "Drama", n: 1 }]);
  assert.deepEqual(s.loved.map((t) => [t.title, t.rating]), [["Ronin", 4]], "Heat is already in Ben's library");
  assert.doesNotMatch(JSON.stringify(s), /SECRET/);
  assert.equal(await cat.stats(max), null, "a stranger");
  assert.deepEqual([(await max.stats(max)).dated, "loved" in (await max.stats(max)), await max.stats(max, true)], [4, false, null]);
  assert.equal((await ben.stats(max, true)).dated, 4, "member changes nothing on someone else's page");
  await max.share("everyone", "everyone", { shared_from: "2021-01-01" });
  assert.deepEqual((await cat.stats(max)).dated, 3);
  await max.act(ben, "block");
  assert.equal(await ben.stats(max), null);
});

test("A diary and a title list can be filtered and sorted", async () => {
  const { max, ben, cat } = await setup(diary, [film("7", "Heat", { tmdb: 101, watched: "2019-01-01" })]);
  const d = await ben.titles(max, "diary");
  assert.deepEqual([d.total, names(d)], [4, ["Heat", "Heat", "Ronin", "Casino"]]);
  assert.deepEqual(d.rows.map((r) => [r.again, r.liked, r.review]), [[true, undefined, undefined], [undefined, true, "GOOD"], [undefined, undefined, undefined], [undefined, undefined, undefined]]);
  assert.doesNotMatch(JSON.stringify(d), /SECRET/);
  const t = async (filter, part = "titles") => names(await ben.titles(max, part, filter));
  assert.deepEqual(await t({}), ["Ronin", "Casino", "Heat", "Undated"].sort((a, b) => ["Heat", "Ronin", "Casino", "Undated"].indexOf(a) - ["Heat", "Ronin", "Casino", "Undated"].indexOf(b)));
  assert.equal((await ben.titles(max, "titles")).rows[0].rating, 5, "the rated viewing speaks for the title");
  assert.deepEqual(await t({ kind: "tv" }), ["Ronin"]);
  assert.deepEqual(await t({ unseen: true }), ["Ronin", "Casino", "Undated"]);
  assert.deepEqual(await t({ year: "2020" }, "diary"), ["Casino"]);
  assert.deepEqual(await t({ least: "4" }), ["Heat", "Ronin"]);
  assert.deepEqual(await t({ most: "2.5" }), ["Undated"]);
  assert.deepEqual(await t({ sort: "title" }), ["Casino", "Heat", "Ronin", "Undated"]);
  assert.deepEqual(await t({ sort: "rating" }), ["Heat", "Ronin", "Casino", "Undated"]);
  assert.deepEqual((await t({ sort: "release" }))[0], "Casino");
  assert.deepEqual(await t({ sort: "oldest" }, "diary"), ["Casino", "Ronin", "Heat", "Heat"]);
  assert.equal((await t({ kind: "'; drop", year: "x", least: "9", sort: "nope", unseen: "yes" })).length, 4, "odd filters are ignored");
  assert.deepEqual(await cat.titles(max, "diary"), { rows: [], total: 0 });
  assert.deepEqual(await cat.titles({ id: C }, "titles"), { rows: [], total: 0 });
  await assert.rejects(ben.titles(max, "notes"), /stubs_action_invalid/);
  await max.share("friends", "me");
  assert.doesNotMatch(JSON.stringify(await ben.titles(max, "diary")), /GOOD/);
});

test("Long lists arrive 60 at a time without gaps", async () => {
  const { max, ben } = await setup(Array.from({ length: 130 }, (_, i) => film(String(i + 1), "T" + i, { watched: "2024-01-0" + (1 + (i % 5)) })));
  const all = [];
  for (const skip of [0, 60, 120]) { const r = await ben.titles(max, "diary", {}, skip); assert.equal(r.total, 130); all.push(...r.rows); }
  assert.deepEqual([all.length, new Set(all.map((x) => x.id)).size], [130, 130]);
});

test("Nothing works without signing in", async () => {
  const { db } = await setup(diary);
  for (const [role, q] of [["anon", "stubs_person_stats(null)"], ["anon", "stubs_person_titles(null, 'diary')"], ["authenticated", "stubs_title_mark('{}')"]])
    await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role " + role); await tx.query("select public." + q); }), /permission denied/, q);
});

/* ---------- in the app ---------- */
globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.localStorage = { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} };
const { ownStats, pickTitles, titleFilter } = await import("../js/core/profile-titles.js");
const { norm, watchedTitles } = await import("../js/core/library.js");
const { profileOverview, personTabs, diaryRows } = await import("../js/components/profile-page.js");
const { profileProblem } = await import("../js/services/profile.js");

test("Your own page and the account agree on every filter and chart", async () => {
  const { max, ben } = await setup(diary.filter((e) => !e.priv));
  const mine = diary.filter((e) => !e.priv).map(norm), logs = mine.filter((e) => e.watched), titles = watchedTitles(mine);
  for (const part of ["diary", "titles"]) for (const sort of ["newest", "oldest", "rating", "title", "release"]) for (const kind of ["", "film", "tv"]) for (const stars of ["", "5", "4", "3", "low"]) for (const year of ["", "2020"]) {
    if (part === "diary" && stars && kind) continue;
    const f = titleFilter({ kind, year, stars, sort });
    assert.deepEqual(pickTitles(part === "diary" ? logs : titles, f).map((e) => e.id), (await ben.titles(max, part, f)).rows.map((e) => e.id), JSON.stringify([part, f]));
  }
  const { loved, ...theirs } = await ben.stats(max);
  assert.deepEqual(ownStats(mine, titles), theirs);
});

test("A page has tabs and sections only for what is shared", () => {
  const t = film("1", "Heat", { watched: "2026-05-01", rating: 4 }), ids = (v, s, friend) => personTabs(v, s, friend).map(([k]) => k);
  assert.deepEqual(ids({ name: "Ben" }, null, false), ["profile"]);
  assert.deepEqual(ids({ name: "Ben", activity: [t], watched: 1, reviewed: 0, watchlist: [], lists: [] }, null, true), ["profile", "diary", "titles", "watchlist", "challenges", "together"]);
  assert.deepEqual(ids({ name: "Ben", activity: [t], reviewed: 2, lists: [{ id: "a" }] }, { dated: 1 }, false), ["profile", "diary", "titles", "reviews", "lists"]);
  const heads = (html) => [...html.matchAll(/<h2>([^<]+)/g)].map((m) => m[1]);
  assert.deepEqual(heads(profileOverview({ name: "Ben Lee", activity: [t], watchlist: [t], saved: 1 }, null)), ["Recently watched", "Diary", "Watchlist"], "before the SQL is run");
  assert.deepEqual(heads(profileOverview({ name: "Ben Lee", watchlist: [t], saved: 1 }, null)), ["Watchlist"]);
  assert.deepEqual(heads(profileOverview({ name: "Ben Lee", activity: [t] }, { dated: 1, months: Array(12).fill(0), ratings: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0], genres: [{ name: "Crime", n: 1 }], loved: [t] })), ["Recently watched", "Loved by Ben, not seen by you", "Diary", "Ratings", "Most watched"]);
});

test("A diary names each month once, and shows dates when sorted by rating", () => {
  const list = [film("1", "A", { watched: "2025-05-09" }), film("2", "B", { watched: "2025-05-01" }), film("3", "C", { watched: "2025-04-01" }), film("4", "D", { watched: "" })];
  assert.deepEqual([...diaryRows(list, { sort: "newest" }).matchAll(/<h2>([^<]+)/g)].map((m) => m[1]), ["May 2025", "April 2025"]);
  assert.doesNotMatch(diaryRows(list, { sort: "rating" }), /<h2>/);
});

test("A project without this SQL says what to do", () => {
  assert.match(profileProblem({ code: "PGRST202" }, 404, "PRO-1"), /run the PRO-1 SQL file/);
});
