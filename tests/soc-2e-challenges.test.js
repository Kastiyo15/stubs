// SOC-2E: challenges counted from each person's diary, on the shipped SQL.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { A, B, clientFor, open, soc2e } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3";
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const RULES = { goal: 10, together: false, media: "film", genre: "Horror", first: day(-10), last: day(10) };
async function setup(rules = {}) {
  const db = await open(soc2e), people = {};
  await db.exec(`insert into auth.users values ('${C}')`);
  for (const [name, uid] of [["max", A], ["ben", B], ["cat", C]]) {
    const client = clientFor(db, uid);
    const call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    // Nothing on these profiles is shared.
    const { public_id: id } = await call("stubs_save_profile", { changes: { username: name, name, sharing: { activity: "me", reviews: "me" } } });
    let n = 0;
    people[name] = { uid, id, call, client, friend: (p, action) => call("stubs_connect", { person: p.id, action }), all: () => call("stubs_my_challenges"), see: (which) => call("stubs_challenge", { which }),
      make: (which = randomUUID(), more = {}, title = "October") => call("stubs_challenge_save", { which, name: title, rules: more && { ...RULES, ...rules, ...more } }).then(() => which),
      act: (which, action, p) => call("stubs_challenge_act", { which, action, person: p?.id ?? null }), count: () => call("stubs_request_count"),
      log: async (...rows) => { const r = await call("stubs_push", { changes: rows.map((x) => { const id = name + ++n; return { c: "entries", id, base: 0, data: { id, title: "SECRET " + id, kind: "film", year: 1980, tmdb: 1000 + n, watched: day(-1), genres: ["Horror"], ...x } }; }) }); assert.ok(r.every((x) => x.ok)); } };
  }
  const { max, ben, cat } = people;
  for (const p of [ben, cat]) { await p.friend(max, "ask"); await max.friend(p, "accept"); }
  const id = await max.make();
  const join = async (...all) => { for (const p of all) { await max.act(id, "invite", p); await p.act(id, "join"); } };
  return { db, id, join, ...people };
}
const missing = (work) => assert.rejects(work, /stubs_challenge_missing/);
const scores = (c) => c.people.map((p) => p.name + ":" + p.done);

test("Only finished, dated, matching titles count, each once", async () => {
  const { id, max } = await setup();
  await max.log({}, { tmdb: 7, watched: day(-3) }, { tmdb: 7, watched: day(-2), rewatch: true }, { tmdb: 0, title: "Home Video" }, { tmdb: 0, title: " home video" }, { watched: day(-10) },
    // None of these count.
    { priv: true }, { watched: day(-11) }, { watched: day(5) }, { watched: "" }, { genres: ["Comedy"] }, { genres: undefined }, { kind: "tv" }, { wl: true });
  const c = await max.see(id);
  assert.deepEqual([c.total, scores(c), c.titles.map((t) => t.watched)], [4, ["max:4"], [day(-1), day(-1), day(-2), day(-10)]]);
  assert.ok(!("genres" in c.titles[0]));
  // Any kind or genre, and shows only once they are finished.
  await max.log({ kind: "tv", genres: ["Drama"], status: "completed" }, { kind: "tv", genres: ["Drama"] }, { kind: "tv", status: "watching" }, { kind: "tv", ongoing: true }, { kind: "tv", status: "dropped" });
  assert.equal((await max.see(await max.make(undefined, { media: "tv", genre: null }))).total, 3);
  assert.equal((await max.see(await max.make(undefined, { media: null, genre: "Drama" }))).total, 2);
  await max.call("stubs_save_profile", { changes: { shared_from: day(-2) } });
  assert.equal((await max.see(id)).total, 3);
});

test("People who joined see how many count, never which, and nobody else sees anything", async () => {
  const { id, max, ben, cat } = await setup();
  await max.log({}, {}); await ben.log({ review: "SECRET" });
  const shut = async (p) => { assert.equal(await p.see(id), null); assert.deepEqual((await p.all()).joined, []); await missing(p.make(id, null)); };
  await shut(ben); await missing(ben.act(id, "join"));
  await max.act(id, "invite", ben); await shut(ben);
  const { invited: [asked] } = await ben.all();
  assert.deepEqual([asked.name, asked.goal, asked.genre, asked.person.name, asked.total, await ben.count(), await cat.count()], ["October", 10, "Horror", "max", undefined, 1, 0]);
  assert.deepEqual(scores(await max.see(id)), ["max:2", "ben:null"]);
  await ben.act(id, "join");
  const seen = await ben.see(id);
  assert.deepEqual([scores(seen), seen.total, seen.mine, await ben.count()], [["max:2", "ben:1"], 3, false, 0]);
  assert.deepEqual(seen.titles.map((t) => t.title), ["SECRET ben1"]);
  assert.ok(!JSON.stringify([await max.see(id), await max.all()]).includes("ben1"));
  await shut(cat);
  await ben.act(id, "leave"); await shut(ben);
  assert.deepEqual(scores(await max.see(id)), ["max:2"]);
});

test("Only the owner can invite, remove, rename or delete, and the rules never change", async () => {
  const { id, join, max, ben, cat } = await setup();
  await join(ben);
  await ben.friend(cat, "ask"); await cat.friend(ben, "accept");
  await missing(ben.act(id, "invite", cat)); await missing(ben.act(id, "remove", max)); await missing(ben.make(id, null, "Taken")); await ben.act(id, "delete");
  await assert.rejects(max.act(id, "leave"), /stubs_action_invalid/); await assert.rejects(max.act(id, "steal"), /stubs_action_invalid/); await assert.rejects(max.act(id, "invite", max), /stubs_person_missing/);
  // Sending the same one again changes the name at most.
  await max.make(id, { goal: 99, genre: null, first: day(-30) }, " Spooky \n month ");
  const c = await ben.see(id);
  assert.deepEqual([c.name, c.goal, c.genre, c.first, (await max.all()).joined.length], ["Spooky month", 10, "Horror", day(-10), 1]);
  await max.act(id, "remove", ben); assert.equal(await ben.see(id), null);
  await max.act(id, "delete"); await max.act(id, "delete"); assert.equal(await max.see(id), null);
});

test("Ending a friendship with the owner ends the place in the challenge", async () => {
  for (const action of ["remove", "block"]) {
    const { db, id, join, max, ben, cat } = await setup();
    await join(ben, cat); await max.act(await max.make(), "invite", ben);
    await ben.friend(max, action);
    assert.deepEqual([await ben.see(id), await ben.all(), await ben.count()], [null, { joined: [], invited: [] }, 0]);
    assert.equal((await cat.see(id)).people.length, 2);
    await db.close();
  }
});

test("People who blocked each other aren't shown to each other, but still count together", async () => {
  const { id, join, max, ben, cat } = await setup({ together: true });
  await join(ben, cat); await ben.log({}); await cat.log({});
  await cat.friend(ben, "block");
  for (const [p, other] of [[ben, cat], [cat, ben]]) {
    const c = await p.see(id);
    assert.deepEqual([c.total, c.people.length], [2, 2]);
    assert.ok(!JSON.stringify([c, await p.all()]).includes(other.id));
  }
  assert.equal((await max.see(id)).people.length, 3);
});

test("Rules and limits are checked", async () => {
  const { db, id, max, ben } = await setup();
  for (const bad of [{ goal: 0 }, { goal: 1000 }, { goal: "x" }, { goal: null }, { media: "book" }, { genre: "" }, { genre: "x".repeat(41) }, { first: day(-40) }, { first: "soon" }, { first: null }, { last: null }, { first: day(2), last: day(1) }, { first: day(-9), last: day(-5) }, { first: day(0), last: day(367) }, { first: day(400), last: day(401) }])
    await assert.rejects(max.make(undefined, bad), /stubs_challenge_invalid/, JSON.stringify(bad));
  await assert.rejects(max.make(undefined, {}, " "), /stubs_name_invalid/); await missing(max.make(undefined, null));
  await assert.rejects(ben.make(id));
  await db.exec(`insert into stubs_challenges select gen_random_uuid(), '${A}', 'x', 1, true, null, null, current_date, current_date from generate_series(1, 19)`);
  await assert.rejects(max.make(), /stubs_too_many_challenges/);
  await db.exec(`insert into auth.users select ('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid from generate_series(1, 19) i; insert into stubs_challenge_members (challenge, member) select '${id}', id from auth.users where id::text like '00000000%'`);
  await assert.rejects(max.act(id, "invite", ben), /stubs_challenge_full/);
});

test("Profiles and accounts take their challenges with them, and the download includes them", async () => {
  const { db, id, join, max, ben, cat } = await setup();
  await join(ben, cat); await ben.log({}); const own = await ben.make();
  const { challenges } = (await createSupabaseProvider(ben.client, B).everything()).other;
  assert.deepEqual(challenges.map((c) => [c.goal, c.genre, c.people.length]).sort(), [[10, "Horror", 1], [10, "Horror", 3]]);
  await db.exec(`delete from auth.users where id = '${C}'`);
  await ben.call("stubs_delete_profile");
  assert.deepEqual([scores(await max.see(id)), (await db.query(`select count(*)::int n from stubs_challenges where id = '${own}'`)).rows[0].n], [["max:0"], 0]);
  await db.exec(`delete from auth.users where id = '${A}'`);
  assert.equal((await db.query("select (select count(*) from stubs_challenges) + (select count(*) from stubs_challenge_members) as n")).rows[0].n, 0);
});

test("Tables and inner functions can't be reached, and answers hold no account IDs", async () => {
  const { db, id, join, max, ben } = await setup();
  await join(ben);
  for (const role of ["anon", "authenticated"]) for (const q of ["select 1 from stubs_challenges", "delete from stubs_challenge_members", `select stubs_counted_titles('${A}', null, null, '2000-01-01', '2030-01-01')`, `select stubs_challenge_role('${id}', '${A}')`])
    await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role " + role); await tx.query(q); }), /permission denied/, role + q);
  const all = JSON.stringify([await max.see(id), await max.all(), await ben.see(id), await ben.all()]);
  for (const x of [A, B]) assert.ok(!all.includes(x));
});
