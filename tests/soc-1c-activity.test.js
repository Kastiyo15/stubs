// SOC-1C: friends' activity, titles and longer profiles, on the shipped SQL.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, clientFor, open, soc1c } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3";
const film = (id, title, more) => ({ id, title, kind: "film", year: 1995, u: 1, added: 1, ...more });
const day = (back) => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
const heat = { tmdb: 949 };
const mine = [
  film("1", "Heat", { ...heat, watched: day(3), rating: 4, review: "GOOD", note: "SECRET", tags: ["SECRET"] }),
  film("2", "Heat", { ...heat, watched: day(1), rating: 0 }),
  film("3", "Heat", { ...heat, watched: day(0), rating: 1, review: "SECRET", priv: true }),
  film("4", "Casino", { tmdb: 524, watched: day(400), rating: 3 }),
  film("5", "Undated", { tmdb: 7, watched: "" }),
  film("6", "Future", { tmdb: 8, watched: day(-30) }),
  film("7", "Ronin", { tmdb: 9, wl: true, note: "SECRET" }),
];
async function setup(entries = mine, lists = []) {
  const db = await open(soc1c), people = {};
  await db.exec(`insert into auth.users values ('${C}')`);
  for (const [name, uid] of [["max", A], ["ben", B], ["cat", C]]) {
    const client = clientFor(db, uid);
    const call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const { public_id: id } = await call("stubs_save_profile", { changes: { username: name, name } });
    people[name] = { uid, id, call, client, save: (changes) => call("stubs_save_profile", { changes }), act: (p, action) => call("stubs_connect", { person: p.id, action }),
      feed: (after = null) => call("stubs_friend_feed", { after }), title: (media = "film", title = 949) => call("stubs_title_friends", { media, title }),
      more: (p, part, after = null, list = null) => call("stubs_person_more", { person: p.id, part, after, list }), see: (p) => call("stubs_view_person", { person: p.id }) };
  }
  const push = async (p, data) => { const cloud = createSupabaseProvider(p.client, p.uid); await cloud.push({ entries: data, lists: p === people.max ? lists : [], tomb: {} }, await cloud.pull()); };
  await push(people.max, entries);
  const befriend = async (a, b) => { await a.act(b, "ask"); await b.act(a, "accept"); };
  return { db, push, befriend, ...people };
}
const all = (level) => ({ favourites: level, activity: level, reviews: level, watchlist: level });
const titles = (rows) => rows.map((x) => x.title);

test("Only friends' activity arrives, under every setting and connection", async () => {
  const { max, ben } = await setup();
  const states = {
    stranger: [async () => {}, 1], asked: [() => ben.act(max, "ask"), 1], friend: [() => max.act(ben, "accept"), 2],
    removed: [() => max.act(ben, "remove"), 1], "was asked": [() => max.act(ben, "ask"), 1], "friend again": [() => ben.act(max, "accept"), 2], blocked: [() => max.act(ben, "block"), 0],
  };
  for (const [state, [enter, viewer]] of Object.entries(states)) {
    await enter();
    for (const [level, need] of [["me", 3], ["friends", 2], ["everyone", 1]]) {
      await max.save({ sharing: all(level) });
      const where = state + " / " + level, friend = viewer === 2 && need <= 2, may = viewer >= need;
      const { items, people } = await ben.feed(), on = await ben.title(), more = await ben.more(max, "activity"), wl = await ben.more(max, "watchlist");
      assert.deepEqual([titles(items), people.length, on.length], friend ? [["Heat", "Heat"], 1, 1] : [[], 0, 0], where);
      assert.deepEqual([titles(more), titles(wl)], may ? [["Future", "Heat", "Heat", "Casino"], ["Ronin"]] : [[], []], where);
      assert.doesNotMatch(JSON.stringify([items, people, on, more, wl]), /SECRET|Undated/, where);
    }
  }
});

test("Reviews are left out when only ratings are shared", async () => {
  const { max, ben, befriend } = await setup();
  await befriend(max, ben);
  for (const [reviews, seen] of [["me", false], ["friends", true]]) {
    await max.save({ sharing: { activity: "friends", reviews } });
    for (const got of [await ben.feed(), await ben.title(), await ben.more(max, "activity"), await ben.see(max)]) assert.equal(JSON.stringify(got).includes("GOOD"), seen, reviews);
    assert.equal((await ben.title())[0].rating, 4);
  }
  // Sharing reviews alone shares nothing, because a review names its title.
  await max.save({ sharing: { activity: "me", reviews: "everyone" } });
  assert.deepEqual([(await ben.feed()).items, await ben.title(), await ben.more(max, "activity")], [[], [], []]);
});

test("A title shows each friend once, with the viewing that says the most", async () => {
  const { max, ben, cat, befriend, push } = await setup();
  await push(cat, [film("c", "Heat", { ...heat, watched: "", rating: 5 }), film("tv", "Same number", { kind: "tv", tmdb: 949, watched: day(1), rating: 2 })]);
  for (const p of [max, cat]) { await befriend(p, ben); await p.save({ sharing: { activity: "friends", reviews: "friends" } }); }
  assert.deepEqual((await ben.title()).map((x) => [x.person.name, x.rating, x.review, x.watched, x.times]), [["max", 4, "GOOD", day(3), 2], ["cat", 5, undefined, null, 1]]);
  assert.deepEqual((await ben.title("tv")).map((x) => x.title), ["Same number"]);
  assert.deepEqual([await ben.title("film", 1), await ben.title(null, null), await max.title()], [[], [], []]);
});

test("\"Only from a day you choose\" also hides older viewings from every new place", async () => {
  const { max, ben, befriend } = await setup();
  await befriend(max, ben);
  await max.save({ sharing: all("friends"), shared_from: day(2) });
  assert.deepEqual([titles((await ben.feed()).items), titles(await ben.more(max, "activity")), (await ben.title()).map((x) => [x.watched, x.times])], [["Heat"], ["Future", "Heat"], [[day(1), 1]]]);
});

test("The feed can be read to the end without gaps or repeats", async () => {
  const many = (who, n) => Array.from({ length: n }, (_, i) => film(who + i, who + i, { tmdb: 100 + i, watched: day(1 + Math.floor(i / 20)) }));
  const { max, ben, cat, befriend, push } = await setup(many("m", 75));
  await push(cat, many("c", 40));
  for (const p of [max, cat]) { await befriend(p, ben); await p.save({ sharing: { activity: "friends" } }); }
  const read = async (page) => {
    const got = [];
    for (let after = null, n = 0; n < 9; n++) { const rows = await page(after); got.push(...rows); if (rows.length < 30) break; after = rows.at(-1); }
    return got;
  };
  const feed = await read(async (last) => (await ben.feed(last && { watched: last.watched, person: last.person, id: last.id })).items);
  assert.deepEqual([feed.length, new Set(feed.map((x) => x.person + x.id)).size], [115, 115]);
  assert.deepEqual(feed.map((x) => x.watched), feed.map((x) => x.watched).sort().reverse());
  const own = await read((last) => ben.more(max, "activity", last && { watched: last.watched, id: last.id }));
  assert.deepEqual([own.length, new Set(own.map((x) => x.id)).size], [75, 75]);
  assert.deepEqual(own.slice(0, 30), (await ben.see(max)).activity);
});

test("Long watchlists and lists arrive in pages, and unshared lists don't", async () => {
  const entries = Array.from({ length: 70 }, (_, i) => film("w" + i, "W" + String(i).padStart(2, "0"), { wl: true, note: "SECRET" }));
  const items = entries.map((e) => ({ ...e, wl: undefined }));
  const { max, ben, befriend } = await setup(entries, [{ id: "l1", name: "Long", items }, { id: "l2", name: "Hid", items }]);
  await befriend(max, ben);
  await max.save({ sharing: { watchlist: "friends" }, lists: { l1: "friends" } });
  const seen = await ben.see(max);
  assert.deepEqual([seen.saved, seen.watchlist.length, seen.lists.map((l) => [l.count, l.items.length])], [70, 60, [[70, 12]]]);
  assert.deepEqual(titles(await ben.more(max, "watchlist", { skip: 60 })), entries.slice(60).map((e) => e.title));
  assert.deepEqual([titles(await ben.more(max, "list", { skip: 12 }, "l1")).length, (await ben.more(max, "list", { skip: 60 }, "l1")).length], [58, 10]);
  for (const id of ["l2", "none", null]) assert.deepEqual(await ben.more(max, "list", null, id), []);
  assert.doesNotMatch(JSON.stringify(await ben.more(max, "list", null, "l1")), /SECRET/);
});

test("Nothing works without signing in, and odd requests are refused", async () => {
  const { db, max, ben } = await setup();
  for (const [role, qs] of [["anon", ["stubs_friend_feed()", "stubs_title_friends('film', 1)", "stubs_person_more(null, 'activity', null)"]], ["authenticated", []]])
    for (const q of [...qs, `stubs_shared_viewings('${A}', 2)`, `stubs_shared_watchlist('${A}', 2)`, `stubs_shared_view('${A}', 2)`, "stubs_viewing_json('', null, '{}', 1, '')"])
      await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role " + role); await tx.query("select public." + q); }), /permission denied/, role + q);
  await assert.rejects(ben.more(max, "notes"), /stubs_action_invalid/);
  assert.deepEqual(await ben.more({ id: C }, "activity"), []);
  assert.doesNotMatch(JSON.stringify([await max.more(max, "activity"), await ben.feed()]), new RegExp(A + "|user_id"));
});

/* ---------- in the app ---------- */
globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { reviewText } = await import("../js/components/profile-view.js");
const { profileOverview, reviewsTab, watchlistTab, listLinks, diaryRows, personHead, personTabs, personTabBar, statStrip, togetherTab } = await import("../js/components/profile-page.js");
const { seenCheck } = await import("../js/core/title-identity.js");
test("Reviews stay covered until the title has been seen", () => {
  const seen = seenCheck([film("1", "Heat", heat), film("2", "Ronin", { tmdb: 9, wl: true }), { ...film("3", "The Wire", { tmdb: 1438, status: "watching" }), kind: "tv" }, film("4", "No link", {})]);
  const ask = (title, tmdb, kind = "film") => seen({ title, tmdb, kind, year: 1995 });
  assert.deepEqual([ask("Other name", 949), ask("x", 949, "tv"), ask("Ronin", 9), ask("The Wire", 1438, "tv"), ask(" no LINK", 55), ask("x")], [true, false, false, false, true, false]);
  assert.match(reviewText("Bad <b>", true), /^<details.*Bad &lt;b&gt;/);
  assert.doesNotMatch(reviewText("Fine", false), /details/);
  assert.equal(reviewText(undefined, true), "");
});
test("What friends wrote can't become part of the page", () => {
  const bad = `"'><img src=x onerror=alert(1)>`;
  const t = { title: bad, kind: bad, year: bad, tmdb: 5, po: bad, watched: bad, rating: bad, review: bad, id: bad };
  const v = { name: bad, username: bad, bio: bad, photo: bad, favourites: [t], activity: Array(30).fill(t), watched: bad, rated: 1, watchlist: [t], saved: 9, lists: [{ id: bad, name: bad, desc: bad, count: 9, items: [t] }] };
  const s = { dated: 40, year: bad, months: Array(12).fill(1), years: [bad, 2024], ratings: Array(10).fill(1), genres: [{ name: bad, n: 2 }], loved: [t] }, c = { name: bad, seen: 1, rated: 9, gap: 0, saved: 1, titles: [t], agree: [t], differ: [t], favourites: [t], watchlist: [t] };
  const good = { ...t, watched: "2026-05-01", rating: 4, liked: true, again: true }, opts = { open: true, more: true, reviews: [t], covered: () => true, listHref: (id) => "#" + id, c, me: v };
  const html = profileOverview({ ...v, activity: [good] }, s, opts) + reviewsTab([t], opts) + watchlistTab(v, opts) + listLinks(v.lists, opts.listHref) + diaryRows([good], {}, { open: true, talk: true, person: bad }) + togetherTab(v, c, v, bad) +
    personHead({ name: bad, face: "", stats: statStrip(v, s, "") }) + personTabBar(personTabs(v, s, true), "profile", bad);
  assert.doesNotMatch(html, /<img(?! alt="")|<[^>]*[^\\\w-]onerror=(?![^"]*")/);
  assert.equal((html.match(/data-more=/g) || []).length, 2);
  assert.deepEqual(JSON.parse(/data-title="([^"]+)"/.exec(html)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")), { kind: "film", tmdb: 5, title: bad, year: "", po: "" });
  assert.doesNotMatch(profileOverview({ name: "x", activity: [good], favourites: [t], watchlist: [t], saved: 9 }, s, { fixed: true }), /data-title|data-more|data-tab|data-thread|<a /);
});
