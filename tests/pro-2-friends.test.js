// PRO-2: the Friends page, on the shipped SQL and in the app.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { A, B, clientFor, open, pro2 } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3";
const film = (id, title, more) => ({ id, title, kind: "film", year: 1995, u: 1, added: 1, tmdb: 100 + Number(id), ...more });
const day = (back) => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
async function setup({ max = [], ben = [], cat = [] }) {
  const db = await open(pro2), people = {};
  await db.exec(`insert into auth.users values ('${C}')`);
  for (const [name, uid, entries] of [["max", A, max], ["ben", B, ben], ["cat", C, cat]]) {
    const client = clientFor(db, uid);
    const call = async (fn, args = {}) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const save = (changes) => call("stubs_save_profile", { changes });
    const { public_id: id } = await save({ username: name, name, sharing: { activity: "friends", reviews: "friends" } });
    people[name] = { id, call, save, act: (p, action) => call("stubs_connect", { person: p.id, action }), feed: async (pick = {}, after = null) => (await call("stubs_friends_activity", { pick, after })).items,
      glance: () => call("stubs_friends_glance"), like: (p, review = "1") => call("stubs_review_act", { person: p.id, review, action: "like" }), say: (p, body, review = "1") => call("stubs_review_comment", { person: p.id, review, body, id: randomUUID() }),
      seen: (review = "1") => call("stubs_review_act", { person: null, review, action: "seen" }) };
    const cloud = createSupabaseProvider(client, uid);
    if (entries.length) await cloud.push({ entries, lists: [], tomb: {} }, await cloud.pull());
  }
  const befriend = async (a, b) => { await a.act(b, "ask"); await b.act(a, "accept"); };
  return { db, befriend, ...people };
}
const titles = (rows) => rows.map((x) => x.title);
const log = [
  film("1", "Heat", { watched: day(1), rating: 5, liked: true, review: "GOOD", note: "SECRET" }),
  film("2", "Arcane", { kind: "tv", watched: day(2), rating: 4.5, seasons: "S1", rewatch: true, status: "completed" }),
  film("3", "Casino", { watched: day(3), rating: 3 }),
  film("4", "SECRET", { watched: day(0), rating: 5, review: "SECRET", priv: true }),
  film("5", "Old", { watched: day(500), rating: 5 }),
  film("6", "Undated", { watched: "", rating: 4.5 }),
  film("7", "Odd", { kind: "tv", watched: day(4), seasons: "SECRET", status: "completed" }),
];

test("Activity can be narrowed to films, TV, reviews or one friend", async () => {
  const { max, ben, cat, befriend } = await setup({ max: log, cat: [film("9", "Ronin", { watched: day(2), rating: 2 })] });
  await befriend(ben, max); await befriend(ben, cat);
  assert.deepEqual(titles(await ben.feed({ person: max.id })), ["Heat", "Arcane", "Casino", "Odd"]);
  assert.deepEqual([titles(await ben.feed({ kind: "tv" })), titles(await ben.feed({ reviews: true })), titles(await ben.feed({ person: cat.id })), titles(await ben.feed({ person: cat.id, reviews: true }))], [["Arcane", "Odd"], ["Heat"], ["Ronin"], []]);
  assert.deepEqual(titles(await ben.feed({ kind: "film" })), ["Heat", "Ronin", "Casino"]);
  assert.equal((await ben.feed({ kind: "'; drop", reviews: "yes" })).length, 5, "odd filters are ignored");
  assert.deepEqual((await ben.feed({ person: max.id })).map((x) => [x.seasons, x.liked, x.again]), [[undefined, true, undefined], ["S1", undefined, true], [undefined, undefined, undefined], [undefined, undefined, undefined]]);
  await max.save({ sharing: { activity: "friends", reviews: "me" } });
  assert.deepEqual([await ben.feed({ reviews: true }), JSON.stringify(await ben.feed()).includes("GOOD")], [[], false]);
});

test("Only friends' shared viewings reach the page, whatever is asked for", async () => {
  const { max, ben, cat, befriend } = await setup({ max: log, ben: [film("8", "Heat", { tmdb: 101, watched: day(9), rating: 3 })] });
  const blank = async (who, where) => {
    for (const pick of [{}, { kind: "film" }, { reviews: true }, { person: max.id }]) assert.deepEqual(await who.feed(pick), [], where);
    const g = await who.glance();
    assert.deepEqual([g.both, g.loved, g.friends.map((f) => [f.last, f.rated, f.gap])], [[], [], g.friends.length ? [[null, 0, null]] : []], where);
  };
  await blank(ben, "stranger");
  await max.save({ sharing: { activity: "everyone", reviews: "everyone" } });
  await blank(ben, "stranger, shared with everyone");
  await ben.act(max, "ask");
  await blank(ben, "asked");
  await max.act(ben, "accept");
  assert.equal((await ben.feed()).length, 4);
  assert.doesNotMatch(JSON.stringify([await ben.feed(), await ben.feed({ reviews: true }), await ben.glance()]), /SECRET/);
  await max.save({ sharing: { activity: "me", reviews: "everyone" } });
  await blank(ben, "friend, sharing nothing");
  await max.save({ sharing: { activity: "friends", reviews: "friends" }, shared_from: day(1) });
  assert.deepEqual([titles(await ben.feed({ kind: "film" })), titles((await ben.glance()).loved)], [["Heat"], []]);
  await max.act(ben, "block");
  await blank(ben, "blocked");
  await blank(cat, "somebody else");
});

test("The side parts say what friends watched last, what you share and what they loved", async () => {
  const mine = [film("8", "Heat", { tmdb: 101, watched: day(9), rating: 3 }), film("9", "Casino", { tmdb: 103, watched: day(9) })];
  const { max, ben, cat, befriend } = await setup({ max: log, ben: mine, cat: [film("a1", "Heat", { tmdb: 101, watched: day(5), rating: 1 }), film("a2", "Arcane", { kind: "tv", tmdb: 102, watched: day(9), rating: 5 }), film("a3", "Loose", { tmdb: 0, watched: day(8), rating: 5 })] });
  await befriend(ben, max); await befriend(ben, cat);
  const g = await ben.glance(), who = new Map([[max.id, "max"], [cat.id, "cat"]]);
  assert.deepEqual(Object.fromEntries(g.friends.map((f) => [who.get(f.id), [f.last.title, f.rated, Number(f.gap)]])), { max: ["Heat", 1, 2], cat: ["Heat", 1, 2] });
  assert.deepEqual(g.both.map((t) => [t.title, who.get(t.person), Number(t.theirs), Number(t.mine)]), [["Heat", "max", 5, 3]], "a title once, with the friend who saw it last; unrated ones stay out");
  assert.deepEqual(g.loved.map((t) => [t.title, who.get(t.person), Number(t.rating)]), [["Arcane", "cat", 5], ["Old", "max", 5], ["Undated", "max", 4.5]]);
  const c = await ben.call("stubs_compare", { person: max.id });
  assert.deepEqual([c.rated, Number(c.gap)], [1, 2], "the same figures as on the comparison");
});

test("Likes and comments on a review become one line for each person", async () => {
  const { max, ben, cat, befriend } = await setup({ max: [log[0], film("2", "Hid", { watched: day(1), review: "x" })] });
  await befriend(max, ben); await befriend(max, cat);
  await ben.like(max); await ben.say(max, "First"); await ben.say(max, "Second"); await cat.say(max, "Hello");
  const events = async () => (await max.glance()).events.map((e) => [e.name, e.title, e.liked, e.said, e.fresh]);
  assert.deepEqual(await events(), [["cat", "Heat", false, "Hello", true], ["ben", "Heat", true, "Second", true]]);
  assert.deepEqual([(await ben.glance()).events, JSON.stringify(await max.glance()).includes("GOOD")], [[], false]);
  await max.seen();
  assert.deepEqual((await events()).map((e) => e[4]), [false, false], "still there once read, but not as new");
  await max.act(cat, "block");
  assert.deepEqual((await events()).map((e) => e[0]), ["ben"]);
  await max.call("stubs_review_act", { person: null, review: "1", action: "off" });
  assert.deepEqual(await events(), [["ben", "Heat", true, null, false]], "comments are off, the like stays");
});

test("A filtered feed can be read to the end without gaps or repeats", async () => {
  const many = Array.from({ length: 95 }, (_, i) => film(String(i + 1), "T" + i, { watched: day(1 + Math.floor(i / 20)), kind: i % 2 ? "tv" : "film", ...(i % 2 ? { status: "completed" } : {}) }));
  const { max, ben, befriend } = await setup({ max: many });
  await befriend(max, ben);
  const got = [];
  for (let after = null, n = 0; n < 5; n++) { const rows = await ben.feed({ kind: "film" }, after); got.push(...rows); if (rows.length < 30) break; after = { watched: rows.at(-1).watched, person: rows.at(-1).person, id: rows.at(-1).id }; }
  assert.deepEqual([got.length, new Set(got.map((x) => x.id)).size, got.every((x) => x.kind === "film")], [48, 48, true]);
});

test("Nothing works without signing in", async () => {
  const { db } = await setup({});
  for (const q of ["stubs_friends_activity()", "stubs_friends_glance()"]) await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role anon"); await tx.query("select public." + q); }), /permission denied/, q);
});

/* ---------- in the app ---------- */
globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.localStorage = { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} };
const { age, bothHtml, faceStrip, feedHtml, feedRows, feedTools, friendRows, lovedHtml, mineHtml, seasonWords } = await import("../js/components/friend-feed.js");
const { profileProblem } = await import("../js/services/profile.js");
const pal = (id) => ({ id, name: id + " Lee", username: id });
const seen = (id, watched, who = "Ann", more = {}) => ({ id, title: id, kind: "film", tmdb: 7, year: 1999, watched, rating: 4, person: pal(who), ...more });
const shape = (list) => list.map((r) => (r.event ? "event " + r.event.id : r.items.map((x) => x.id).join("+")));
const opts = { mine: (t) => mineHtml(t, { seen: false }, {}), covered: () => true, under: () => "", person: (e) => ({ ...pal("Ann"), known: true, id: e.person }) };

test("Three or more titles a friend logged for one day share a row, and reviews keep their own", () => {
  const list = [seen("a", "2026-05-03"), seen("b", "2026-05-03"), seen("r", "2026-05-03", "Ann", { review: "Hm" }), seen("c", "2026-05-03"), seen("d", "2026-05-03", "Bo"), seen("e", "2026-05-02", "Bo"), seen("f", "2026-05-02", "Bo")];
  assert.deepEqual(shape(feedRows(list)), ["a+b+c", "r", "d", "e", "f"]);
  assert.match(feedHtml(feedRows(list), opts), /<b>Ann<\/b> logged <b>3 titles<\/b>/);
});
test("A day that may go on in the unread part waits until it is complete", () => {
  const list = [seen("a", "2026-05-03"), ...["b", "c", "d"].map((id) => seen(id, "2026-05-02"))];
  assert.deepEqual([shape(feedRows(list, [], false)), shape(feedRows(list, [], true)), shape(feedRows(list.slice(1), [], false))], [["a"], ["a", "b+c+d"], ["b+c+d"]]);
});
test("Likes and comments sit among the viewings by date", () => {
  const e = (id, at) => ({ id, at: at + "T10:00:00+00:00", person: "Ann", title: "Heat", liked: true, said: null });
  const list = [seen("a", "2026-05-03"), seen("b", "2026-05-01")], events = [e("new", "2026-05-04"), e("mid", "2026-05-02"), e("old", "2026-04-01")];
  assert.deepEqual(shape(feedRows(list, events)), ["event new", "a", "event mid", "b", "event old"]);
  assert.deepEqual(shape(feedRows([...list, seen("z", "2026-04-30")], events, false)), ["event new", "a", "event mid", "b"], "an old one waits for its place");
  assert.deepEqual(shape(feedRows([], events)), ["event new", "event mid", "event old"]);
  const said = (more) => feedHtml(feedRows([], [{ ...e("x", "2026-05-04"), ...more }]), opts);
  assert.match(said({}), /liked your review of <b>Heat<\/b>.*>View</s);
  assert.match(said({ said: "Yes", fresh: true }), /liked and commented on your review.*New.*“Yes”.*>Reply</s);
  assert.match(said({ liked: false, said: "Yes" }), /<\/b> commented on your review/);
});
test("Seasons are read out in words, and ages are short", () => {
  assert.deepEqual(["S1", "S1–S3", "S1, S4", "S1–S2, S4, S6–S7", "", "S1 <b>", undefined].map(seasonWords), ["season 1", "seasons 1 to 3", "seasons 1 and 4", "seasons 1 to 2, 4 and 6 to 7", "", "", ""]);
  const local = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };
  assert.equal(age(local(0)), "Today");
  assert.match(age(local(3)), />3d<.*3 days ago/);
  assert.match(age(local(15)), />2w<.*2 weeks ago/);
  assert.match(age("2020-02-01"), /2020/);
  assert.equal(age("nonsense"), "");
});
test("A row says whether it is on your side too, and a covered review stays covered", () => {
  assert.match(mineHtml(seen("a"), { seen: true, rating: 3 }, {}), /You .*★★★/);
  assert.match(mineHtml(seen("a"), { saved: true }, {}), /On your watchlist/);
  assert.match(mineHtml(seen("a"), {}, { tmdb: 7 }), /data-want=.*\+ Watchlist/);
  assert.equal(mineHtml(seen("a", "", "Ann", { tmdb: 0 }), {}, {}), "");
  assert.match(feedHtml(feedRows([seen("a", "2026-05-03", "Ann", { review: "HE DIED" })]), opts), /<details class="review-cover">.*HE DIED/s);
});
test("Friends show a match only once it means something", () => {
  const glance = new Map([["Ann", { last: { title: "Heat" }, rated: 5, gap: "0.50" }], ["Bo", { last: null, rated: 4, gap: 0 }], ["Cy", { last: null, rated: 0, gap: null }]]);
  assert.deepEqual([...friendRows(["Ann", "Bo", "Cy"].map(pal), glance).matchAll(/fr-match".*?<b>([^<]+)/g)].map((m) => m[1]), ["75%", "–", "–"]);
  assert.doesNotMatch(friendRows([pal("Ann")], null), /match/, "before the SQL is run");
});
test("Everything on the page escapes what other people wrote", () => {
  const bad = '"><img src=x onerror="a">', person = { id: bad, name: bad, username: bad }, t = seen(bad, "2026-05-03", "Ann", { person, po: bad, seasons: bad, kind: "tv" });
  const event = { id: bad, person: bad, name: bad, title: bad, said: bad, at: "2026-05-04", liked: true };
  for (const html of [feedHtml(feedRows([t, { ...t, id: "2", review: bad, watched: "2026-05-02" }, ...[1, 2, 3].map((id) => ({ ...t, id, watched: "2026-05-01" }))], [event]), { ...opts, person: () => person }), bothHtml([{ ...t, theirs: 4, mine: 3 }], () => person, person), lovedHtml([t], () => person), friendRows([person], new Map([[bad, { last: { title: bad }, rated: 1, gap: 1 }]])), faceStrip([person]), feedTools({ kind: "", person: bad }, [person, person])])
    assert.doesNotMatch(html, /<img src=x/);
});
test("A project without this SQL says what to do", () => {
  assert.match(profileProblem({ code: "PGRST202", message: "stubs_friends_glance" }, 404, "PRO-2"), /run the PRO-2 SQL file/);
});

// Two pages once used the same name for different things, and one page's posters covered the other.
test("Profile and Friends styles share no class names with the Lists page", async () => {
  const { readFile } = await import("node:fs/promises");
  const names = async (file) => new Set([...(await readFile(new URL("../css/" + file, import.meta.url), "utf8")).replace(/\/\*[^]*?\*\//g, "").matchAll(/[^{}]+(?=\{)/g)].flatMap(([selector]) => selector.match(/\.[a-z][\w-]*/gi) || []));
  const lists = await names("list-page.css"), common = new Set([".btn", ".chip", ".i", ".title", ".card", ".collection-progress", ".page-tabs"]);
  for (const file of ["profile-page.css", "friend-feed.css", "friends.css"]) assert.deepEqual([...(await names(file))].filter((c) => lists.has(c) && !common.has(c)), [], file);
});
