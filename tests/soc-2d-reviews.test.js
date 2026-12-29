// SOC-2D: likes and comments on friends' reviews, on the shipped SQL.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { A, B, clientFor, open, soc2d } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3";
async function setup() {
  const db = await open(soc2d), people = {};
  await db.exec(`insert into auth.users values ('${C}')`);
  for (const [name, uid] of [["max", A], ["ben", B], ["cat", C]]) {
    const client = clientFor(db, uid);
    const call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const { public_id: id } = await call("stubs_save_profile", { changes: { username: name, name, sharing: { activity: "friends", reviews: "friends" } } });
    people[name] = { uid, id, call, client, friend: (p, action) => call("stubs_connect", { person: p.id, action }), save: (changes) => call("stubs_save_profile", { changes }),
      write: (data, base = 0) => call("stubs_push", { changes: [{ c: "entries", id: data.id, base, ...(data.deleted ? { deleted: data.deleted } : { data }) }] }),
      thread: (p, review = "r1") => call("stubs_review_thread", { person: p?.id ?? null, review }), marks: (p, id = "r1") => call("stubs_review_marks", { reviews: [{ person: p?.id ?? null, id }] }),
      act: (p, action, more = {}) => call("stubs_review_act", { person: p?.id ?? null, review: "r1", action, ...more }), say: (p, body, id = randomUUID()) => call("stubs_review_comment", { person: p?.id ?? null, review: "r1", body, id }),
      unsay: (comment) => call("stubs_review_uncomment", { comment }), news: () => call("stubs_review_news"), count: () => call("stubs_request_count") };
  }
  const { max, ben, cat } = people;
  const review = { id: "r1", title: "Heat", kind: "film", year: 1995, tmdb: 949, watched: "2026-05-01", rating: 4.5, review: "Great", note: "SECRET" };
  const [{ rev }] = await max.write(review);
  await max.write({ id: "r2", title: "Ronin", kind: "film", tmdb: 8195, watched: "2026-05-02", review: "HIDDEN", priv: true });
  await max.write({ id: "r3", title: "Casino", kind: "film", tmdb: 524, watched: "2026-05-03" });
  return { db, review, rev, befriend: async (...all) => { for (const p of all) { await p.friend(max, "ask"); await max.friend(p, "accept"); } }, ...people };
}
const missing = (work) => assert.rejects(work, /stubs_review_missing/);
const said = (t) => t.comments.map((c) => c.text);

test("Only friends who can see a review can read, like or comment on it", async () => {
  const { db, befriend, max, ben } = await setup();
  const shut = async () => { assert.equal(await ben.thread(max), null); assert.deepEqual(await ben.marks(max), []); await missing(ben.act(max, "like")); await missing(ben.say(max, "hi")); };
  await shut();
  // Not even when everyone may read the review itself.
  await max.save({ sharing: { activity: "everyone", reviews: "everyone" } }); await shut();
  await ben.friend(max, "ask"); await shut();
  await max.friend(ben, "accept");
  await ben.act(max, "like"); await ben.act(max, "like"); await ben.say(max, "  Agreed\n ");
  const t = await ben.thread(max);
  assert.deepEqual([t.title, t.review, t.mine, t.liked, t.likes, said(t), t.comments[0].mine, t.comments[0].person], ["Heat", "Great", false, true, [ben.id], ["Agreed"], true, ben.id]);
  assert.ok(!JSON.stringify(t).includes("SECRET"));
  assert.deepEqual(await ben.marks(max), [{ person: max.id, id: "r1", mine: false, liked: true, likes: 1, comments: 1 }]);
  // Private viewings, entries without a review and made-up ones.
  for (const id of ["r2", "r3", "nope"]) { assert.equal(await ben.thread(max, id), null); assert.deepEqual(await ben.marks(max, id), []); assert.equal(await max.thread(null, id), null); }
  // Every setting that hides the review hides this too, and nothing is lost.
  for (const changes of [{ sharing: { activity: "friends", reviews: "me" } }, { sharing: { activity: "me", reviews: "friends" } }, { sharing: { activity: "friends", reviews: "friends" }, shared_from: "2026-06-01" }]) { await max.save(changes); await shut(); assert.deepEqual([await max.news(), await max.count()], [[], 0]); }
  await max.save({ shared_from: null });
  assert.deepEqual(said(await ben.thread(max)), ["Agreed"]);
  await db.close();
});

test("Writers delete their own comments, and the review's author can delete any or turn them off", async () => {
  const { befriend, max, ben, cat } = await setup();
  await befriend(ben, cat);
  await ben.say(max, "one"); await cat.say(max, "two"); await max.say(null, "three");
  const ids = Object.fromEntries((await max.thread()).comments.map((c) => [c.text, c.id]));
  await ben.unsay(ids.two); await ben.unsay(ids.three);
  assert.deepEqual(said(await cat.thread(max)), ["one", "two", "three"]);
  await ben.unsay(ids.one); await max.unsay(ids.two);
  assert.deepEqual(said(await cat.thread(max)), ["three"]);
  await missing(ben.act(max, "off")); await missing(max.act(null, "like"));
  await max.act(null, "off");
  assert.deepEqual([(await ben.thread(max)).off, said(await ben.thread(max)), (await ben.marks(max))[0].comments], [true, [], null]);
  await assert.rejects(ben.say(max, "still"), /stubs_comments_off/);
  await ben.act(max, "like");
  await max.act(null, "on");
  assert.deepEqual([said(await ben.thread(max)), (await ben.thread(max)).likes], [["three"], [ben.id]]);
});

test("The author is told what is new, once", async () => {
  const { befriend, max, ben, cat } = await setup();
  await befriend(ben, cat);
  await max.say(null, "mine"); assert.deepEqual([await max.news(), await max.count()], [[], 0]);
  await ben.act(max, "like"); await ben.say(max, "hi"); await cat.say(max, "yo");
  const [n, ...rest] = await max.news();
  assert.deepEqual([rest.length, n.id, n.title, n.likes, n.comments, await max.count(), await ben.count()], [0, "r1", "Heat", ["ben"], ["ben", "cat"], 1, 0]);
  await cat.act(max, "like");
  // Seeing it covers only what was there at that moment, and is for the author alone.
  await ben.act(null, "seen"); await max.act(null, "seen", { upto: n.at });
  assert.deepEqual((await max.news()).map((x) => [x.likes, x.comments]), [[["cat"], []]]);
  await max.act(null, "seen"); assert.deepEqual([await max.news(), await max.count()], [[], 0]);
});

test("Ending a friendship removes what each left on the other's reviews", async () => {
  for (const action of ["remove", "block"]) {
    const { db, befriend, max, ben, cat } = await setup();
    await befriend(ben, cat);
    await ben.write({ id: "r1", title: "Heat", kind: "film", tmdb: 949, watched: "2026-05-01", review: "Mine" });
    await ben.act(max, "like"); await ben.say(max, "gone"); await cat.say(max, "stays"); await max.say(ben, "gone too"); await max.act(ben, "like");
    await ben.friend(max, action);
    assert.deepEqual([said(await max.thread()), (await max.thread()).likes, said(await ben.thread()), await ben.count()], [["stays"], [], [], 0]);
    await db.close();
  }
});

test("Two friends of the author who blocked each other aren't shown to each other", async () => {
  const { befriend, max, ben, cat } = await setup();
  await befriend(ben, cat);
  await ben.act(max, "like"); await cat.act(max, "like"); await ben.say(max, "from ben"); await cat.say(max, "from cat");
  await cat.friend(ben, "block");
  for (const [p, other] of [[ben, cat], [cat, ben]]) {
    const t = await p.thread(max);
    assert.deepEqual([t.comments.length, t.likes, (await p.marks(max))[0].likes], [1, [p.id], 1]);
    assert.ok(!JSON.stringify(t).includes(other.id));
  }
  assert.equal((await max.thread()).comments.length, 2);
});

test("Content and limits are checked, and sending twice posts once", async () => {
  const { db, befriend, max, ben, cat } = await setup();
  await befriend(ben, cat);
  for (const bad of ["", " \n ", null, "x".repeat(1001)]) await assert.rejects(ben.say(max, bad), /stubs_comment_invalid/);
  await assert.rejects(ben.say(max, "x", null), /stubs_comment_invalid/); await assert.rejects(ben.act(max, "steal"), /stubs_action_invalid/);
  const id = randomUUID();
  await ben.say(max, "once", id); await ben.say(max, "once", id);
  await assert.rejects(cat.say(max, "taken", id));
  assert.deepEqual(said(await max.thread()), ["once"]);
  await assert.rejects(ben.call("stubs_review_marks", { reviews: Array.from({ length: 61 }, () => ({ person: max.id, id: "r1" })) }), /stubs_action_invalid/);
  await db.exec(`insert into stubs_review_comments (id, owner, record_id, person, body) select gen_random_uuid(), '${A}', 'r1', '${C}', 'x' from generate_series(1, 299)`);
  await assert.rejects(ben.say(max, "more"), /stubs_comments_full/);
  await db.exec(`delete from stubs_review_comments; update stubs_social_usage set used = 100 where user_id = '${B}' and action = 'comment'`);
  await assert.rejects(ben.say(max, "more"), /stubs_slow_down_comment/);
});

test("Deleting the entry hides everything, undoing brings it back, and it goes for good after 30 days", async () => {
  const { db, review, rev, befriend, max, ben } = await setup();
  await befriend(ben); await ben.say(max, "hello"); await ben.act(max, "like");
  const [gone] = await max.write({ id: "r1", deleted: Date.now() }, rev);
  assert.equal(gone.ok, true);
  assert.deepEqual([await ben.thread(max), await max.news(), await max.count()], [null, [], 0]);
  const [back] = await max.write(review, gone.rev);
  assert.equal(back.ok, true);
  assert.deepEqual(said(await ben.thread(max)), ["hello"]);
  await max.write({ id: "r1", deleted: Date.now() - 31 * 86400000 }, back.rev);
  await max.news();
  assert.equal((await db.query("select (select count(*) from stubs_review_comments) + (select count(*) from stubs_review_likes) as n")).rows[0].n, 0);
});

test("Profiles and accounts take everything with them, and the download includes it", async () => {
  const { db, befriend, max, ben, cat } = await setup();
  await befriend(ben, cat);
  await ben.say(max, "from ben"); await ben.act(max, "like"); await cat.say(max, "from cat"); await max.say(null, "from max"); await max.act(null, "off"); await max.act(null, "on");
  const { review_comments: got, review_likes: likes } = (await createSupabaseProvider(ben.client, B).everything()).other;
  assert.deepEqual([got.map((c) => [c.on, c.title, c.text]), likes.map((l) => [l.on, l.title])], [[["max", "Heat", "from ben"]], [["max", "Heat"]]]);
  await db.exec(`delete from auth.users where id = '${C}'`);
  assert.deepEqual(said(await max.thread()), ["from ben", "from max"]);
  await ben.call("stubs_delete_profile");
  assert.deepEqual([said(await max.thread()), (await max.thread()).likes], [["from max"], []]);
  await max.act(null, "off"); await max.call("stubs_delete_profile");
  assert.equal((await db.query("select (select count(*) from stubs_review_comments) + (select count(*) from stubs_review_likes) + (select count(*) from stubs_review_closed) as n")).rows[0].n, 0);
});

test("Tables and inner functions can't be reached, and answers hold no account IDs", async () => {
  const { db, befriend, max, ben } = await setup();
  await befriend(ben); await ben.say(max, "x"); await ben.act(max, "like");
  for (const role of ["anon", "authenticated"]) for (const q of ["select 1 from stubs_review_likes", "select 1 from stubs_review_comments", "delete from stubs_review_closed", `select stubs_review_owner('${A}', null, 'r1')`, `select stubs_review_fresh('${A}')`, `select stubs_shared_viewings('${A}', 2)`])
    await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role " + role); await tx.query(q); }), /permission denied/, role + q);
  const all = JSON.stringify([await max.thread(), await max.news(), await ben.thread(max), await ben.marks(max), await ben.call("stubs_my_remarks")]);
  for (const id of [A, B]) assert.ok(!all.includes(id));
});
