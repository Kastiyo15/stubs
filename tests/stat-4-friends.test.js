// STAT-4: the Stats page friends can see, on the shipped SQL, and challenges on a friend's profile.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, badge2, clientFor, open, sql, stat4 } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
globalThis.document = { documentElement: { dataset: {} }, querySelector: () => null, addEventListener() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { statsPage } = await import("../js/components/friend-stats.js");
const { personTabs } = await import("../js/components/profile-page.js");
const { parseSeasons } = await import("../js/features/progress.js");
const { racesWith } = await import("../js/pages/challenges.js");
const { norm } = await import("../js/core/library.js");
const { allEpisodeTime, dayEvents, episodeViewings } = await import("../js/core/viewing-log.js");

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3";
let id = 0;
const film = (title, watched, more) => ({ id: "f" + ++id, title, kind: "film", year: 1995, runtime: 120, tmdb: 1000 + id, watched, u: 1, added: 1, ...more });
const show = (title, watched, more) => ({ id: "s" + ++id, title, kind: "tv", year: 2011, tmdb: 5000 + id, watched, status: "completed", u: 1, added: 1, ...more });
async function setup(entries, from = stat4) {
  const db = await open(from), people = {};
  await db.exec(`insert into auth.users values ('${C}')`);
  for (const [name, uid] of [["max", A], ["ben", B], ["cat", C]]) {
    const client = clientFor(db, uid), call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const save = (changes) => call("stubs_save_profile", { changes }), { public_id: pid } = await save({ username: name, name });
    people[name] = { id: pid, call, save, act: (p, action) => call("stubs_connect", { person: p.id, action }), see: (p) => call("stubs_view_person", { person: p.id }),
      stats: (p, year = null, member = false) => call("stubs_person_insights", { person: p.id, in_year: year, member }) };
    if (name === "max" && entries.length) { const cloud = createSupabaseProvider(client, uid); await cloud.push({ entries, lists: [], tomb: {} }, await cloud.pull()); }
  }
  await people.ben.act(people.max, "ask"); await people.max.act(people.ben, "accept");
  return { db, ...people };
}
const heat = { tmdb: 949, cast: ["Al", "Bob"], directors: ["Mann"], countries: ["United States"] };
const library = [
  film("Heat", "2023-12-30", heat), film("Heat", "2024-01-01", { ...heat, rewatch: true }),
  film("Ronin", "2023-12-31", { cast: ["Bob"], directors: ["Frank"], countries: ["United States", "France"], year: 1998, runtime: 100 }),
  film("Undated", "", { year: 1970, runtime: 500 }), film("SECRET", "2024-01-02", { priv: true, cast: ["SECRET"], directors: ["SECRET"], countries: ["SECRET"], year: 1930 }),
  show("Long", "2024-02-03", { seasons: "S1–S2", sn: { 1: 3 }, eps: { 3: [1, 2] }, epd: { "1.1": "2024-02-01", "1.2": "2024-02-03 2025-05-05", "1.9": "2024-02-09", "3.1": "2024-02-02", "3.7": "2024-02-08", "2.4": "2024-02-02" } }),
  show("Started", "", { status: "watching", eps: { 1: [1] } }),
];

test("Totals are right, agree with the app's own Stats, and hold no titles, days or private entries", async () => {
  const { max, ben } = await setup(library);
  await max.save({ sharing: { stats: "friends" } });
  const s = await ben.stats(max);
  assert.deepEqual([s.films, s.shows, s.minutes, s.streak, s.years], [3, 1, 340, 3, [2025, 2024, 2023]]);
  // In the app, an undated episode, one from a season of known length and a dated one each count once.
  const rows = library.filter((e) => !e.priv).map(norm), eps = episodeViewings(rows), events = dayEvents(rows, eps);
  assert.equal(s.episodes, allEpisodeTime(rows, eps).watched);
  assert.equal(s.series.reduce((n, r) => n + r.n, 0), events.length);
  assert.deepEqual(s.series, ["2023", "2024", "2025"].map((k) => ({ k, n: events.filter((e) => e.watched.startsWith(k)).length })));
  assert.deepEqual(s.busiest, { month: "2024-02", n: 4 });
  assert.deepEqual([s.actors, s.directors, s.places, s.countries], [[{ name: "Bob", n: 2 }, { name: "Al", n: 1 }], [{ name: "Frank", n: 1 }, { name: "Mann", n: 1 }], [{ name: "United States", n: 2 }, { name: "France", n: 1 }], 2]);
  assert.deepEqual(s.decades, [{ k: 1970, n: 1 }, { k: 1990, n: 2 }, { k: 2010, n: 2 }]);
  assert.doesNotMatch(JSON.stringify(s), /SECRET|Heat|Ronin|Long|\d{4}-\d{2}-\d{2}/);
});

test("One year counts only that year", async () => {
  const { max, ben } = await setup(library);
  await max.save({ sharing: { stats: "friends" } });
  const s = await ben.stats(max, 2024);
  assert.deepEqual([s.films, s.shows, s.episodes, s.minutes, s.streak, s.series.length, s.series[1], s.series[11]], [1, 1, 4, 120, 3, 12, { k: "2024-02", n: 4 }, { k: "2024-12", n: 0 }]);
  const empty = await ben.stats(max, 1999);
  assert.deepEqual([empty.films, empty.episodes, empty.busiest, empty.actors, empty.years], [0, 0, null, [], [2025, 2024, 2023]]);
});

test("Only the people chosen can see stats, and it is separate from activity", async () => {
  const { max, ben, cat } = await setup(library);
  for (const p of [ben, cat]) assert.deepEqual([await p.stats(max), "stats" in (await p.see(max))], [null, false]);
  assert.equal(await ben.stats(max, 2024, true), null);
  await max.save({ sharing: { stats: "friends", activity: "me" } });
  const v = await ben.see(max);
  assert.deepEqual([v.stats, "activity" in v, (await ben.stats(max)).films], [true, false, 3]);
  assert.deepEqual([await cat.stats(max), "stats" in (await cat.see(max)), await max.stats(max, null, true)], [null, false, null]);
  await max.save({ sharing: { stats: "everyone" } });
  assert.deepEqual([(await cat.stats(max)).films, (await max.stats(max, null, true)).films], [3, 3]);
  await max.act(ben, "block");
  assert.equal(await ben.stats(max), null);
  await max.save({ sharing: { stats: "me" } });
  assert.equal(await cat.stats(max), null);
});

test("A first shared day leaves out everything before it, and anything undated", async () => {
  const { max, ben } = await setup(library);
  await max.save({ sharing: { stats: "friends" }, shared_from: "2024-02-02" });
  const s = await ben.stats(max);
  assert.deepEqual([s.films, s.shows, s.episodes, s.years, s.streak], [0, 1, 3, [2025, 2024], 2]);
});

test("Odd saved values never stop the page", async () => {
  const { db, max, ben } = await setup([film("A", "2024-01-01", { cast: "x", countries: [null, "", 5] }), show("B", "2024-01-01", { eps: { 1: [1] } })]);
  await max.save({ sharing: { stats: "friends" } });
  await db.exec(`update public.stubs_records set record_data = record_data || '{"runtime":"long","year":"soon","epd":{"1.1":"2023-02-31 2023-13-01 x 2024-02-29","x":"2024-01-01"},"sn":{"z":"y","1":"999999"},"seasons":"S1-S99999","eps":{"1":"no","2":[1]}}'`);
  const s = await ben.stats(max);
  assert.deepEqual([s.minutes, s.decades, s.films], [0, [], 1]);
  assert.match(statsPage(s, { name: "Max" }), /ps-stats/);
});

test("Seasons are read as the app reads them, and dates are checked", async () => {
  const { db } = await setup([]);
  for (const text of ["S1-S3, S5", "S1–S3", "1, 2", "", "S4", "S3-S1", "Season 2"]) {
    const { rows: [r] } = await db.query("select public.stubs_season_numbers($1) as n", [text]);
    assert.deepEqual(r.n, [...parseSeasons(text)].sort((a, b) => a - b), text);
  }
  const { rows } = await db.query("select public.stubs_real_day(v)::text as d from unnest(array['2023-02-29','2024-02-29','2024-04-31','2024-00-10','2024-12-00','x']) v");
  assert.deepEqual(rows.map((r) => r.d), [null, "2024-02-29", null, null, null, null]);
});

test("The SQL changes nothing for people already sharing, and strangers to the account can't call it", async () => {
  const { db, max, ben } = await setup(library, badge2);
  await max.save({ sharing: { activity: "friends", badges: "friends" } });
  const before = await ben.see(max);
  await assert.rejects(max.save({ sharing: { stats: "friends" } }), /stubs_sharing_invalid/);
  await db.exec(await sql("migrations/202612280018_stat4.sql"));
  assert.deepEqual(await ben.see(max), before);
  await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role anon"); await tx.query("select public.stubs_person_insights(gen_random_uuid())"); }), /permission denied/);
});

const total = { years: [2024, 2023], films: 412, shows: 1, episodes: 3180, minutes: 44520, streak: 9, busiest: { month: "2024-10", n: 27 }, series: [{ k: "2023", n: 97 }, { k: "2024", n: 168 }], actors: [{ name: "<img onerror=1>", n: 14 }], directors: [], places: [{ name: "Japan", n: 2 }], countries: 23, decades: [{ k: 1990, n: 67 }, { k: 2010, n: 158 }] };
test("The page reads well and escapes what it is given", () => {
  const html = statsPage(total, { name: "Alex" });
  for (const words of ["Alex has watched films for", ">742<", "nearly 31 days", "show finished", "logged in October 2024", "2024 was Alex’s biggest year.", "Mostly from the 2010s", "Where they were made", '<option value="2023">']) assert.ok(html.includes(words), words);
  assert.doesNotMatch(html, /<img|NaN|undefined|Infinity|data-tab=|Most watched directors/);
  assert.match(statsPage({ ...total, series: [{ k: "2024-10", n: 27 }, { k: "2024-11", n: 0 }] }, { name: "Alex", year: 2024 }), /hours in 2024[^]*It all happened in October/);
  assert.match(statsPage({ years: [2024] }, { name: "Alex", year: 2024 }), /ps-year[^]*Nothing to count in 2024/);
  assert.match(statsPage({}, { name: "Alex" }), /Nothing to count yet/);
  assert.doesNotMatch(statsPage(total, { name: "Alex", fixed: true }), /<select/);
  const keys = (v, friend) => personTabs(v, null, friend, 2).map(([k]) => k);
  assert.deepEqual([keys({ name: "A", stats: true }, true), keys({ name: "A" }, true), keys({ name: "A" }, false)], [["profile", "stats", "challenges", "together"], ["profile", "challenges", "together"], ["profile"]]);
  assert.deepEqual(keys({ name: "A", stats: true }, false), ["profile", "stats"], "your own page has Stats without the friends' tabs");
});

test("The Challenges tab shows only what the two of them share", () => {
  const person = (pid, name, role = "member") => ({ id: pid, name, role, done: 1, photo: null }), race = (name, last, people) => ({ id: name, name, goal: 10, together: false, media: "film", genre: null, first: "2024-01-01", last, people: [{ ...person("me", "You"), me: true }, ...people], total: 2 });
  const alex = person("a", "Alex Morgan"), races = { joined: [race("Ours", "2999-01-01", [alex]), race("Theirs", "2999-01-01", [person("b", "Bo")]), race("Asked", "2999-01-01", [{ ...alex, role: "invited", done: null }]), race("Old", "2024-02-01", [alex])],
    invited: [{ ...race("New", "2999-01-01", []), person: alex }, { ...race("FromBo", "2999-01-01", []), person: person("b", "Bo") }] };
  const { count, html } = racesWith({ id: "a", name: "Alex Morgan", first: "Alex" }, races);
  assert.equal(count, 2, "finished ones aren't counted");
  for (const words of ["Ours", "Asked", "New", "Finished", "New challenge with Alex", "Alex hasn’t joined Asked yet.", 'data-person="a"']) assert.ok(html.includes(words), words);
  assert.doesNotMatch(html, /Theirs|FromBo/);
  const none = racesWith({ id: "x", name: "<b>", first: "<b>" }, races);
  assert.equal(none.count, 0);
  assert.match(none.html, /No challenges together yet/);
  assert.doesNotMatch(none.html, /with <b>/);
});

test("Class names of the friend's Stats page belong to it alone", async () => {
  const { readdir, readFile } = await import("node:fs/promises"), css = new URL("../css/", import.meta.url);
  for (const file of await readdir(css)) if (!["person-stats.css", "stats-tabs.css"].includes(file)) assert.doesNotMatch(await readFile(new URL(file, css), "utf8"), /\.ps-/, file);
});
