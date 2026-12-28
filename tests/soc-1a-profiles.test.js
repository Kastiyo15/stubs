// SOC-1A: profiles and privacy choices, on the shipped SQL.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, clientFor, open, soc1a } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const film = (id, title, more) => ({ id, title, kind: "film", year: 1995, u: 1, added: 1, ...more });
const entries = [
  film("1", "Heat", { tmdb: 949, watched: "2026-05-01", rating: 4.5, review: "REVIEW-SHARED", po: "/heat.jpg", note: "SECRET-NOTE", tags: ["SECRET-TAG"], gp: { theme: "SECRET-REFLECTION" }, scores: { Story: 5 }, imdb: "tt0113277", custom: "SECRET-UNKNOWN" }),
  film("2", "Casino", { tmdb: 524, watched: "2020-01-01", rating: 4, review: "REVIEW-OLD" }),
  film("3", "Hidden", { tmdb: 77, watched: "2026-06-01", rating: 1, review: "SECRET-PRIVATE", priv: true }),
  film("4", "Undated", { watched: "", rating: 3 }),
  film("5", "Ronin", { tmdb: 8195, wl: true, note: "SECRET-WISH" }),
  film("6", "Surprise", { wl: true, priv: true }),
];
const lists = [
  { id: "l1", name: "Heists", desc: "Best ones", ranked: true, items: [film("x", "Heat", { tmdb: 949, note: "SECRET-ITEM" })] },
  { id: "l2", name: "SECRET-LIST", items: [film("x", "Casino")] },
  { id: "l3", name: "SECRET-SMART", items: [], rule: { a: 1 } },
];
const everything = { favourites: "everyone", activity: "everyone", reviews: "everyone", watchlist: "everyone" };
async function setup() {
  const db = await open(soc1a), a = clientFor(db, A), b = clientFor(db, B), cloud = createSupabaseProvider(a, A);
  await cloud.push({ entries, lists, tomb: {} }, await cloud.pull());
  const save = (changes, who = a) => who.rpc("stubs_save_profile", { changes });
  const view = async (friend = true, who = a) => { const r = await who.rpc("stubs_preview_profile", { friend }); assert.equal(r.error, null); return r.data; };
  return { db, a, b, cloud, save, view };
}

test("A new profile shares only its name until something is chosen", async () => {
  const { save, view } = await setup();
  assert.equal(await view(), null);
  const { data } = await save({ username: " Max_B ", name: " Max ", bio: "Hello\n" });
  assert.deepEqual([data.username, data.display_name, data.bio, data.sharing, "user_id" in data], ["max_b", "Max", "Hello", {}, false]);
  assert.deepEqual(await view(), { username: "max_b", name: "Max", bio: "Hello", photo: null, lists: [] });
});

test("Every setting reaches exactly the people it names", async () => {
  const { save, view } = await setup();
  await save({ username: "max", name: "Max", favourites: [{ kind: "film", tmdb: 949 }] });
  const part = { favourites: "favourites", activity: "activity", watchlist: "watchlist" };
  for (const [setting, key] of Object.entries(part)) for (const [level, friend, member] of [["me", false, false], ["friends", true, false], ["everyone", true, true]]) {
    await save({ sharing: { favourites: "me", activity: "me", reviews: "me", watchlist: "me", [setting]: level } });
    const seen = [await view(true), await view(false)];
    assert.deepEqual(seen.map((v) => key in v), [friend, member], setting + " " + level);
    for (const v of seen) assert.deepEqual(Object.keys(v).filter((k) => Object.values(part).includes(k) && k !== key), []);
  }
  for (const [level, friend, member] of [["me", 0, 0], ["friends", 1, 0], ["everyone", 1, 1]]) {
    await save({ lists: { l1: level } });
    assert.deepEqual([(await view(true)).lists.length, (await view(false)).lists.length], [friend, member], "list " + level);
  }
});

test("Reviews never travel further than the titles they are about", async () => {
  const { save, view } = await setup();
  await save({ username: "max", name: "Max" });
  for (const activity of ["me", "friends", "everyone"]) for (const reviews of ["me", "friends", "everyone"]) {
    await save({ sharing: { activity, reviews } });
    const rank = { me: 3, friends: 2, everyone: 1 };
    for (const viewer of [1, 2]) assert.equal(JSON.stringify(await view(viewer === 2)).includes("REVIEW-SHARED"), viewer >= rank[activity] && viewer >= rank[reviews], activity + reviews + viewer);
  }
});

test("With everything shared, private details and private viewings still never leave", async () => {
  const { save, view } = await setup();
  await save({ username: "max", name: "Max", sharing: everything, lists: { l1: "everyone", l3: "everyone" }, favourites: [{ kind: "film", tmdb: 77 }, { kind: "film", tmdb: 949 }, { kind: "tv", tmdb: 949 }] });
  const v = await view(false), text = JSON.stringify(v);
  assert.doesNotMatch(text, /SECRET|Hidden|Surprise|tt0113277|scores/);
  assert.deepEqual(v.activity.map((x) => [x.title, x.watched, x.rating]), [["Heat", "2026-05-01", 4.5], ["Casino", "2020-01-01", 4]]);
  assert.deepEqual([v.watched, v.rated, v.reviewed, v.saved], [3, 3, 2, 1]);
  assert.deepEqual(v.favourites, [{ title: "Heat", kind: "film", year: 1995, tmdb: 949, po: "/heat.jpg" }]);
  assert.deepEqual(v.watchlist.map((x) => x.title), ["Ronin"]);
  assert.deepEqual(v.lists.map((l) => [l.name, l.desc, l.ranked, l.count, l.items.length]), [["Heists", "Best ones", true, 1, 1]]);
});

test("A start date leaves out older and undated viewings", async () => {
  const { save, view } = await setup();
  await save({ username: "max", name: "Max", sharing: everything, shared_from: "2026-01-01" });
  const v = await view();
  assert.deepEqual([v.activity.map((x) => x.title), v.watched, v.rated, v.reviewed], [["Heat"], 1, 1, 1]);
  await save({ shared_from: null });
  assert.equal((await view()).watched, 3);
});

test("Changes, deletions and private marks apply to the next look", async () => {
  const { save, view, cloud } = await setup();
  await save({ username: "max", name: "Max", sharing: everything, lists: { l1: "friends" } });
  const old = await cloud.pull();
  await cloud.push({ entries: entries.filter((e) => e.id !== "2").map((e) => (e.id === "1" ? { ...e, priv: true, u: 2 } : e)), lists: [], tomb: { 2: 5, l1: 5 } }, old);
  const v = await view();
  assert.deepEqual([v.activity, v.lists], [[], []]);
  await save({ sharing: { activity: "me" } });
  assert.equal("activity" in (await view()), false);
});

test("Invalid values are refused and change nothing", async () => {
  const { db, save } = await setup();
  await save({ username: "max", name: "Max" });
  const row = async () => (await db.query("select * from stubs_profiles")).rows;
  const before = await row(), jpeg = "data:image/jpeg;base64,";
  for (const bad of [null, [], "x", { user_id: B }, { username: "ab" }, { username: "a b c" }, { username: null }, { username: "<b>x</b>" }, { username: "admin" }, { name: "" }, { name: null }, { name: "x".repeat(51) }, { name: "a\u0007b" }, { bio: "x".repeat(301) },
    { photo: "https://evil.example/x.jpg" }, { photo: "data:image/svg+xml;base64,AAAA" }, { photo: jpeg + 'A" onerror="x' }, { photo: jpeg + "A".repeat(60000) },
    { favourites: {} }, { favourites: [{ kind: "film" }] }, { favourites: [{ kind: "book", tmdb: 1 }] }, { favourites: [1, 1].map((tmdb) => ({ kind: "film", tmdb })) }, { favourites: [1, 2, 3, 4, 5].map((tmdb) => ({ kind: "film", tmdb })) },
    { sharing: { activity: "world" } }, { sharing: { activity: null } }, { sharing: { email: "everyone" } }, { sharing: [] }, { lists: { l1: "x" } }, { lists: { "": "me" } }, { shared_from: "soon" }, { shared_from: "2026-02-31" }, { findable: "yes" }, { findable: null }]) {
    const { error } = await save(bad);
    assert.ok(error, JSON.stringify(bad)?.slice(0, 80));
    assert.deepEqual(await row(), before, JSON.stringify(bad)?.slice(0, 80));
  }
  assert.equal((await save({ photo: jpeg + "AAAA" })).error, null);
  assert.equal((await save({ photo: null })).data.photo, null);
});

test("A first save without a username leaves no half-made profile", async () => {
  const { db, save } = await setup();
  assert.match((await save({ sharing: everything })).error.message, /stubs_username_invalid/);
  assert.equal((await db.query("select 1 from stubs_profiles")).rows.length, 0);
});

test("Usernames are unique whatever the capitals, and free again after removal", async () => {
  const { a, b, save, view } = await setup();
  await save({ username: "max", name: "Max" });
  assert.match((await save({ username: "MAX", name: "B" }, b)).error.message, /stubs_username_taken/);
  assert.equal((await a.rpc("stubs_delete_profile")).error, null);
  assert.equal(await view(), null);
  assert.equal((await save({ username: "MAX", name: "B" }, b)).data.username, "max");
});

test("Nobody can reach another account's profile or library", async () => {
  const { db, a, b, save, view } = await setup();
  await save({ username: "max", name: "Max", sharing: everything, lists: { l1: "everyone" } });
  assert.equal(await view(true, b), null);
  assert.deepEqual((await b.from("stubs_profiles").select("user_id").eq("user_id", A)).data, []);
  await save({ username: "ben", name: "Ben", sharing: everything, lists: { l1: "everyone" }, favourites: [{ kind: "film", tmdb: 949 }] }, b);
  assert.deepEqual([(await view(true, b)).activity, (await view(true, b)).lists, (await view(true, b)).favourites], [[], [], []]);
  assert.ok((await a.from("stubs_profiles").update({ username: "x" }).eq("user_id", A).select("username")).error);
  for (const role of ["anon", "authenticated"]) for (const call of [`stubs_shared_view('${A}', 2)`, "stubs_shared_title('{}')", "stubs_may_see('everyone', 2)"])
    await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role " + role); await tx.query("select public." + call); }), /permission denied/, role + call);
  for (const call of ["stubs_save_profile('{}')", "stubs_delete_profile()", "stubs_preview_profile(true)"])
    await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role anon"); await tx.query("select public." + call); }), /permission denied/);
});

test("Damaged library values can't break or widen a profile", async () => {
  const { db, save, view } = await setup();
  await db.exec(`insert into stubs_records (user_id, record_id, record_data) values ('${A}', 'odd', '{"id":"odd","title":{"a":1},"year":"x","rating":"9e9","po":"https://evil.example/a.jpg","tmdb":"1; drop","watched":"2026-07-01","review":["x"]}');
    insert into stubs_lists (user_id, list_id, list_data) values ('${A}', 'odd', '{"id":"odd","items":"none"}')`);
  await save({ username: "max", name: "Max", sharing: everything, lists: { odd: "everyone" } });
  const v = await view();
  assert.deepEqual([v.activity[0].year, v.activity[0].rating, v.activity[0].po, v.activity[0].tmdb], [null, null, null, null]);
  assert.deepEqual(v.lists[0].items, []);
});

test("A profile is part of the account download and goes with the account", async () => {
  const { db, cloud, save } = await setup();
  await save({ username: "max", name: "Max" });
  assert.equal((await cloud.everything()).other.stubs_profiles[0].username, "max");
  await db.exec(`delete from auth.users where id = '${A}'`);
  assert.equal((await db.query("select 1 from stubs_profiles")).rows.length, 0);
});
