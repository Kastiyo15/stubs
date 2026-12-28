// SOC-2B: recommending titles, on the shipped SQL.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, clientFor, open, soc2b } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3";
const heat = { title: "Heat", kind: "film", year: 1995, tmdb: 949, po: "/heat.jpg" };
async function setup() {
  const db = await open(soc2b), people = {};
  await db.exec(`insert into auth.users values ('${C}')`);
  for (const [name, uid] of [["max", A], ["ben", B], ["cat", C]]) {
    const client = clientFor(db, uid);
    const call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const { public_id: id } = await call("stubs_save_profile", { changes: { username: name, name } });
    people[name] = { uid, id, client, call, act: (p, action) => call("stubs_connect", { person: p.id, action }), send: (to, title = heat, note = "") => call("stubs_recommend", { people: [to].flat().map((p) => p.id), title, note }),
      inbox: async () => (await call("stubs_my_recommendations")).received, sentTo: (media = "film", title = 949) => call("stubs_recommended_to", { media, title }), answer: (r) => call("stubs_answer_recommendation", { recommendation: r.id }), count: () => call("stubs_request_count") };
  }
  const befriend = async (a, b) => { await a.act(b, "ask"); await b.act(a, "accept"); };
  return { db, befriend, ...people };
}
const rows = async (db) => (await db.query("select count(*)::int n from stubs_recommendations")).rows[0].n;

test("Only a friend can send a title, at every stage of knowing someone", async () => {
  const { db, max, ben, befriend } = await setup();
  const refused = () => assert.rejects(ben.send(max), /stubs_person_missing/);
  await refused();
  await ben.act(max, "ask"); await refused(); await assert.rejects(max.send(ben), /stubs_person_missing/);
  await max.act(ben, "accept");
  assert.equal(await ben.send(max, heat, "  Best diner scene "), 1);
  const [r] = await max.inbox();
  assert.deepEqual([r.title, r.tmdb, r.note, r.person.username, /^\d{4}-\d\d-\d\d$/.test(r.sent)], ["Heat", 949, "Best diner scene", "ben", true]);
  assert.deepEqual([await ben.inbox(), await max.count(), await ben.count()], [[], 1, 0]);
  await max.act(ben, "remove"); await refused();
  assert.deepEqual([await max.inbox(), await max.count(), await rows(db)], [[], 0, 0]);
  await befriend(ben, max); await ben.send(max);
  await max.act(ben, "block"); await refused(); await assert.rejects(max.send(ben), /stubs_person_missing/);
  assert.deepEqual([await max.inbox(), await rows(db)], [[], 0]);
});

test("Nobody else sees or answers a recommendation, and the sender isn't told", async () => {
  const { max, ben, cat, befriend } = await setup();
  await befriend(ben, max); await befriend(cat, max); await befriend(ben, cat);
  await ben.send(max, heat, "Hi");
  const [r] = await max.inbox();
  assert.deepEqual([await cat.inbox(), await cat.sentTo()], [[], []]);
  await ben.answer(r); await cat.answer(r);
  assert.equal((await max.inbox()).length, 1);
  const before = JSON.stringify([await ben.sentTo(), await ben.call("stubs_my_recommendations", { whole: true })]);
  await max.answer(r); await max.answer(r);
  assert.deepEqual([await max.inbox(), await max.count()], [[], 0]);
  assert.equal(JSON.stringify([await ben.sentTo(), await ben.call("stubs_my_recommendations", { whole: true })]), before);
  // Sending it again doesn't bring it back.
  assert.equal(await ben.send(max, heat, "Again"), 0);
  assert.deepEqual(await max.inbox(), []);
});

test("One title can go to several friends, or to none if one isn't a friend", async () => {
  const { db, max, ben, cat, befriend } = await setup();
  assert.equal(await ben.sentTo(), null);
  await befriend(ben, max);
  await assert.rejects(ben.send([max, cat]), /stubs_person_missing/);
  assert.equal(await rows(db), 0);
  await befriend(ben, cat);
  assert.equal(await ben.send([max, cat]), 2);
  assert.deepEqual([(await ben.sentTo()).sort(), await ben.sentTo("tv"), await ben.sentTo("film", 1)], [[max.id, cat.id].sort(), [], []]);
  assert.equal(await ben.send([max, max], { ...heat, tmdb: 1 }), 1);
});

test("What is sent is tidied, and odd or oversized requests are refused", async () => {
  const { max, ben, befriend } = await setup();
  await befriend(ben, max);
  await ben.send(max, { ...heat, po: "https://evil.example/x.jpg", note: "SECRET", review: "SECRET", rating: 5 });
  const [r] = await max.inbox();
  assert.deepEqual(Object.keys(r).sort(), ["id", "kind", "note", "person", "po", "sent", "title", "tmdb", "year"]);
  assert.deepEqual([r.po, JSON.stringify(r).includes("SECRET")], [null, false]);
  for (const title of [{ ...heat, tmdb: null }, { ...heat, title: " " }, {}, null]) await assert.rejects(ben.send(max, title), /stubs_title_invalid/);
  await assert.rejects(ben.send(max, { ...heat, tmdb: 2 }, "x".repeat(281)), /stubs_note_long/);
  await assert.rejects(ben.send([]), /stubs_action_invalid/);
  await assert.rejects(ben.send(Array(21).fill(max)), /stubs_action_invalid/);
  await assert.rejects(ben.send(ben), /stubs_person_missing/);
});

test("Fifty a day is the limit, for each sender separately", async () => {
  const { db, max, ben, cat, befriend } = await setup();
  await befriend(ben, max); await befriend(cat, max);
  await db.exec(`insert into stubs_social_usage values ('${B}', 'recommend', floor(extract(epoch from now()) / 86400), 49)`);
  await ben.send(max);
  await assert.rejects(ben.send(max, { ...heat, tmdb: 2 }), /stubs_slow_down_recommend/);
  assert.equal(await cat.send(max), 1);
});

test("Recommendations are in the account download and go with either account", async () => {
  const { db, max, ben, cat, befriend } = await setup();
  await befriend(ben, max); await befriend(cat, max);
  await ben.send(max, heat, "Hi"); await cat.send(max); await max.send(ben, { ...heat, tmdb: 5 });
  await max.answer((await max.inbox())[0]);
  const { recommendations } = (await createSupabaseProvider(max.client, A).everything()).other;
  assert.deepEqual([recommendations.received.map((r) => r.from).sort(), recommendations.sent.map((r) => [r.to, r.tmdb])], [["ben", "cat"], [["ben", 5]]]);
  assert.doesNotMatch(JSON.stringify(recommendations), /photo|mark|[0-9a-f]{8}-/);
  await db.exec(`delete from auth.users where id = '${B}'`);
  assert.equal(await rows(db), 1);
  await max.call("stubs_delete_profile");
  assert.equal(await rows(db), 0);
});

test("The table and inner functions can't be reached", async () => {
  const { db } = await setup();
  for (const role of ["anon", "authenticated"]) for (const q of ["select 1 from stubs_recommendations", "delete from stubs_recommendations", "select stubs_friendship_ended()"])
    await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role " + role); await tx.query(q); }), /permission denied/, role + q);
});
