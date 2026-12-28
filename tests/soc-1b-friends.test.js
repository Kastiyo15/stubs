// SOC-1B: friends, requests and blocks, on the shipped SQL.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, clientFor, open, soc1b } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3";
const film = (id, title, more) => ({ id, title, kind: "film", year: 1995, u: 1, added: 1, ...more });
const parts = ["favourites", "activity", "reviews", "watchlist"];
async function setup() {
  const db = await open(soc1b);
  await db.exec(`insert into auth.users values ('${C}')`);
  const people = {};
  for (const [name, uid] of [["max", A], ["ben", B], ["cat", C]]) {
    const client = clientFor(db, uid);
    const call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const { public_id: id } = await call("stubs_save_profile", { changes: { username: name, name } });
    people[name] = { uid, id, call, client, save: (changes) => call("stubs_save_profile", { changes }), see: (p) => call("stubs_view_person", { person: p.id }),
      act: (p, action) => call("stubs_connect", { person: p.id, action }), find: async (words) => (await call("stubs_find_people", { words })).map((x) => x.username), mine: () => call("stubs_my_people"), count: () => call("stubs_request_count") };
  }
  const cloud = createSupabaseProvider(people.max.client, A);
  await cloud.push({ entries: [film("1", "Heat", { tmdb: 949, watched: "2026-05-01", rating: 4, review: "GOOD", note: "SECRET" }), film("2", "Hid", { tmdb: 5, watched: "2026-05-02", review: "SECRET", priv: true }), film("3", "Ronin", { wl: true, note: "SECRET" })],
    lists: [{ id: "l1", name: "Heists", items: [film("x", "Heat")] }], tomb: {} }, await cloud.pull());
  return { db, cloud, ...people };
}
const names = (rows) => rows.map((p) => p.username);

test("Each connection sees exactly what each setting allows", async () => {
  const { db, max, ben, cat } = await setup();
  const states = {
    stranger: [async () => {}, 1], asked: [() => ben.act(max, "ask"), 1], friend: [() => max.act(ben, "accept"), 2],
    removed: [() => max.act(ben, "remove"), 1], "was asked": [() => max.act(ben, "ask"), 1], "friend again": [() => ben.act(max, "accept"), 2],
    "blocked by them": [() => max.act(ben, "block"), 0],
    "blocker": [async () => { await db.exec("delete from stubs_blocks"); await ben.act(max, "block"); }, 0],
  };
  await max.save({ favourites: [{ kind: "film", tmdb: 949 }] });
  for (const [state, [enter, viewer]] of Object.entries(states)) {
    await enter();
    for (const [level, need] of [["me", 3], ["friends", 2], ["everyone", 1]]) {
      await max.save({ sharing: Object.fromEntries(parts.map((p) => [p, level])), lists: { l1: level } });
      const v = await ben.see(max), where = state + " / " + level;
      if (!viewer) { assert.equal(v, null, where); continue; }
      const yes = viewer >= need;
      assert.deepEqual([v.name, "favourites" in v, "activity" in v, "reviewed" in v, "watchlist" in v, v.lists.length, JSON.stringify(v).includes("GOOD")], ["max", yes, yes, yes, yes, +yes, yes], where);
      assert.doesNotMatch(JSON.stringify(v), /SECRET|Hid"/, where);
    }
  }
  // Being friends with one person changes nothing for another.
  await max.save({ sharing: { activity: "friends" } });
  assert.equal("activity" in (await cat.see(max)), false);
});

test("Requests can only be answered by the person asked", async () => {
  const { max, ben, cat } = await setup();
  assert.equal(await ben.act(max, "ask"), "sent");
  assert.equal(await ben.act(max, "ask"), "sent");
  await assert.rejects(ben.act(max, "accept"), /stubs_request_gone/);
  await assert.rejects(cat.act(max, "accept"), /stubs_request_gone/);
  assert.equal(await ben.act(max, "decline"), "sent");
  assert.equal(await max.act(ben, "cancel"), "received");
  assert.equal(await max.act(ben, "remove"), "received");
  assert.deepEqual([await max.count(), await ben.count(), await cat.count()], [1, 0, 0]);
  assert.deepEqual([names((await max.mine()).received), names((await ben.mine()).sent), (await cat.mine()).received], [["ben"], ["max"], []]);
  assert.equal(await max.act(ben, "decline"), "none");
  assert.deepEqual([(await ben.mine()).sent, await max.count()], [[], 0]);
  assert.equal(await ben.act(max, "ask"), "sent");
  assert.equal(await ben.act(max, "cancel"), "none");
  await assert.rejects(max.act(ben, "accept"), /stubs_request_gone/);
});

test("Asking each other makes friends, and either side can end it", async () => {
  const { max, ben } = await setup();
  await ben.act(max, "ask");
  assert.equal(await max.act(ben, "ask"), "friends");
  assert.equal(await max.act(ben, "accept"), "friends");
  assert.deepEqual([names((await max.mine()).friends), names((await ben.mine()).friends)], [["ben"], ["max"]]);
  assert.equal(await ben.act(max, "remove"), "none");
  assert.deepEqual([(await max.mine()).friends, (await ben.mine()).friends], [[], []]);
});

test("A block ends the friendship, hides both people and looks like nobody is there", async () => {
  const { max, ben, cat } = await setup();
  await ben.act(max, "ask"); await max.act(ben, "accept");
  assert.equal(await max.act(ben, "block"), "blocked");
  assert.deepEqual([await ben.find("max"), await max.find("ben"), await cat.find("max")], [[], [], ["max"]]);
  assert.deepEqual([await ben.see(max), await max.see(ben), (await ben.mine()).friends, (await ben.mine()).blocked], [null, null, [], []]);
  for (const action of ["ask", "accept", "remove"]) {
    const blocked = await ben.act(max, action).catch((e) => e.message), missing = await ben.act({ id: C }, action).catch((e) => e.message);
    assert.equal(blocked, missing, action);
  }
  const [row] = (await max.mine()).blocked;
  assert.equal(row.username, "ben");
  assert.equal(await ben.act(row, "unblock"), "none"); // not theirs to lift
  assert.equal(await ben.see(max), null);
  await max.act(row, "unblock");
  assert.deepEqual([(await ben.see(max)).connection, (await max.mine()).friends], ["none", []]);
});

test("Search finds people who allow it, and needs a profile", async () => {
  const { db, max, ben } = await setup();
  await max.save({ name: "Max 100% Bé_d" });
  assert.deepEqual([await ben.find("@MA"), await ben.find("bé"), await ben.find("m"), await ben.find("%%"), await ben.find("0%"), await ben.find("__"), await ben.find("ben"), await ben.find(null)], [["max"], ["max"], [], [], ["max"], [], [], []]);
  await max.save({ findable: false });
  assert.deepEqual(await ben.find("max"), []);
  assert.equal((await ben.see(max)).username, "max");
  await db.exec(`delete from stubs_profiles where user_id = '${B}'`);
  await assert.rejects(ben.find("max"), /stubs_needs_profile/);
  await assert.rejects(ben.act(max, "ask"), /stubs_needs_profile/);
  assert.deepEqual([await ben.mine(), await ben.count()], [null, 0]);
});

test("Searches and requests have limits, for each person separately", async () => {
  const { db, max, ben, cat } = await setup();
  await db.exec(`insert into stubs_social_usage values ('${B}', 'search', floor(extract(epoch from now()) / 60), 39), ('${B}', 'ask', floor(extract(epoch from now()) / 86400), 30)`);
  await ben.find("max");
  await assert.rejects(ben.find("max"), /stubs_slow_down_search/);
  await assert.rejects(ben.act(max, "ask"), /stubs_slow_down_ask/);
  assert.equal(await cat.act(max, "ask"), "sent");
  await db.exec("update stubs_social_usage set period = period - 1");
  assert.equal(await ben.act(max, "ask"), "sent");
});

test("Removing a profile ends friendships and keeps blocks", async () => {
  const { max, ben, cat } = await setup();
  await ben.act(max, "ask"); await max.act(ben, "accept"); await cat.act(max, "ask"); await max.act(cat, "block");
  await max.call("stubs_delete_profile");
  assert.deepEqual([(await ben.mine()).friends, await ben.see(max)], [[], null]);
  const again = await max.save({ username: "max", name: "Max" });
  assert.notEqual(again.public_id, max.id);
  assert.deepEqual([(await max.mine()).friends, names((await max.mine()).blocked), await cat.find("max")], [[], ["cat"], []]);
});

test("Deleting an account removes its friendships, requests and blocks", async () => {
  const { db, max, ben, cat } = await setup();
  await ben.act(max, "ask"); await max.act(ben, "accept"); await max.act(cat, "block"); await cat.act(ben, "block");
  await db.exec(`delete from auth.users where id = '${A}'`);
  assert.deepEqual((await db.query("select (select count(*)::int from stubs_friends) f, (select count(*)::int from stubs_blocks) b")).rows, [{ f: 0, b: 1 }]);
  assert.deepEqual((await ben.mine()).friends, []);
});

test("A photo that is already known isn't sent again", async () => {
  const { max, ben } = await setup(), photo = "data:image/jpeg;base64,AAAA";
  await max.save({ photo });
  const [first] = await ben.call("stubs_find_people", { words: "max" });
  assert.equal(first.photo, photo);
  const [second] = await ben.call("stubs_find_people", { words: "max", known: { [max.id]: first.mark } });
  assert.deepEqual(["photo" in second, second.mark], [false, first.mark]);
  await max.save({ photo: photo + "BBBB" });
  assert.equal((await ben.call("stubs_find_people", { words: "max", known: { [max.id]: first.mark } }))[0].photo, photo + "BBBB");
});

test("Tables and inner functions can't be reached, and answers hold no account details", async () => {
  const { db, max, ben, cloud } = await setup();
  await ben.act(max, "ask"); await max.act(ben, "accept");
  for (const role of ["anon", "authenticated"]) for (const q of ["select 1 from stubs_friends", "select 1 from stubs_blocks", "delete from stubs_social_usage", `insert into stubs_friends values ('${A}', '${C}', '${C}', now())`, `select stubs_viewer_level('${B}', '${A}')`, `select stubs_connection('${B}', '${A}')`, `select stubs_social_allowance('${A}', 'ask', 60, 1)`])
    await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role " + role); await tx.query(q); }), /permission denied/, role + q);
  const said = JSON.stringify([await ben.see(max), await ben.mine(), await ben.call("stubs_find_people", { words: "max" })]);
  for (const id of [A, B]) assert.ok(!said.includes(id));
  assert.doesNotMatch(said, /sharing|findable|user_id|email/);
  for (const bad of ["steal", null]) await assert.rejects(ben.act(max, bad), /stubs_action_invalid/);
  await assert.rejects(ben.act(ben, "ask"), /stubs_person_missing/);
  assert.equal((await ben.see(ben)).connection, "self");
});

test("The account download names friends and requests, without photos, IDs or anyone else's account", async () => {
  const { max, ben, cat, cloud } = await setup();
  await ben.save({ photo: "data:image/jpeg;base64,AAAA" });
  await ben.act(max, "ask"); await max.act(ben, "accept"); await max.act(cat, "block");
  const { friends } = (await cloud.everything()).other;
  assert.match(friends.friends[0].since, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual([names(friends.friends), names(friends.blocked), friends.sent, friends.received], [["ben"], ["cat"], [], []]);
  assert.doesNotMatch(JSON.stringify(friends), /photo|mark|[0-9a-f]{8}-/);
});
