// SOC-2C: watchlists edited by several friends, on the shipped SQL.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, clientFor, open, soc2c } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3";
const film = (tmdb, more) => ({ title: "Film " + tmdb, kind: "film", year: 1995, tmdb, po: null, ...more });
async function setup() {
  const db = await open(soc2c), people = {};
  await db.exec(`insert into auth.users values ('${C}')`);
  for (const [name, uid] of [["max", A], ["ben", B], ["cat", C]]) {
    const client = clientFor(db, uid);
    const call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const { public_id: id } = await call("stubs_save_profile", { changes: { username: name, name } });
    people[name] = { uid, id, client, call, friend: (p, action) => call("stubs_connect", { person: p.id, action }), make: (name = "Friday", which = null) => call("stubs_group_save", { which, name }), lists: (more = {}) => call("stubs_my_group_lists", more),
      see: (which) => call("stubs_group_list", { which }), act: (which, action, p) => call("stubs_group_act", { which, action, person: p?.id ?? null }), add: (which, title) => call("stubs_group_item", { which, title, present: true }), drop: (which, title) => call("stubs_group_item", { which, title, present: false }), count: () => call("stubs_request_count") };
  }
  const { max, ben, cat } = people;
  for (const p of [ben, cat]) { await p.friend(max, "ask"); await max.friend(p, "accept"); }
  const list = await max.make();
  const join = async (p) => { await max.act(list, "invite", p); await p.act(list, "join"); };
  return { db, list, join, ...people };
}
const missing = (work) => assert.rejects(work, /stubs_list_missing/);
const names = (v) => v.people.map((p) => p.name + ":" + p.role);

test("A list opens and changes only for people who have joined", async () => {
  const { list, max, ben, cat } = await setup();
  await max.add(list, film(1));
  const shut = async (p) => { assert.equal(await p.see(list), null); assert.deepEqual((await p.lists()).joined, []); await missing(p.add(list, film(2))); await missing(p.drop(list, film(1))); await missing(p.make("Mine", list)); };
  await shut(ben); await missing(ben.act(list, "join"));
  await max.act(list, "invite", ben);
  await shut(ben);
  assert.deepEqual([(await ben.lists()).invited.map((x) => [x.name, x.person.name]), await ben.count(), await cat.count()], [[["Friday", "max"]], 1, 0]);
  await ben.act(list, "join");
  await ben.add(list, film(2)); await ben.drop(list, film(1));
  const seen = await max.see(list);
  assert.deepEqual([names(seen), seen.items.map((i) => [i.title, i.by])], [["max:owner", "ben:member"], [["Film 2", ben.id]]]);
  assert.deepEqual([await ben.count(), (await ben.lists()).joined.map((l) => [l.name, l.mine, l.count, l.has])], [0, [["Friday", false, 1, false]]]);
  assert.deepEqual((await ben.lists({ media: "film", title: 2 })).joined[0].has, true);
  await ben.act(list, "leave"); await shut(ben);
  // The title stays, without the name of someone who has left.
  assert.deepEqual((await max.see(list)).items.map((i) => [i.title, i.by]), [["Film 2", null]]);
});

test("Only the owner can invite, remove, rename or delete, and only friends can be invited", async () => {
  const { list, join, max, ben, cat } = await setup();
  await join(ben);
  await ben.friend(cat, "ask"); await cat.friend(ben, "accept");
  await missing(ben.act(list, "invite", cat)); await missing(ben.act(list, "remove", max)); await missing(ben.make("Taken", list));
  await ben.act(list, "delete");
  assert.equal((await max.see(list)).name, "Friday");
  await max.friend(cat, "remove");
  await assert.rejects(max.act(list, "invite", cat), /stubs_person_missing/);
  await assert.rejects(max.act(list, "invite", max), /stubs_person_missing/);
  await assert.rejects(max.act(list, "leave"), /stubs_action_invalid/);
  await max.make("  Saturday \n night ", list);
  assert.equal((await ben.see(list)).name, "Saturday night");
  await max.act(list, "remove", ben);
  assert.equal(await ben.see(list), null);
  await max.act(list, "delete"); await max.act(list, "delete");
  assert.equal(await max.see(list), null);
});

test("Ending a friendship with the owner ends the place on the list", async () => {
  for (const end of [({ max, ben }) => max.friend(ben, "remove"), ({ max, ben }) => ben.friend(max, "remove"), ({ max, ben }) => max.friend(ben, "block"), ({ max, ben }) => ben.friend(max, "block")]) {
    const s = await setup();
    await s.join(s.ben); await s.join(s.cat); await s.max.act(await s.max.make("Second"), "invite", s.ben);
    await end(s);
    assert.deepEqual([await s.ben.see(s.list), await s.ben.lists(), await s.ben.count()], [null, { joined: [], invited: [] }, 0]);
    assert.deepEqual(names(await s.cat.see(s.list)), ["max:owner", "cat:member"]);
    await s.db.close();
  }
});

test("Members who blocked each other keep the list but don't see each other", async () => {
  const { list, join, max, ben, cat } = await setup();
  await join(ben); await join(cat);
  await ben.add(list, film(1)); await cat.add(list, film(2));
  await ben.friend(cat, "block");
  for (const [p, other] of [[ben, cat], [cat, ben]]) {
    const seen = await p.see(list);
    assert.deepEqual([names(seen).length, seen.items.length, seen.items.filter((i) => i.by === null).length], [2, 2, 1]);
    assert.ok(!JSON.stringify([seen, await p.lists()]).includes(other.id));
  }
  assert.equal(names(await max.see(list)).length, 3);
});

test("Waiting invitations are shown to the owner only", async () => {
  const { list, join, max, ben, cat } = await setup();
  await join(ben); await max.act(list, "invite", cat); await max.act(list, "invite", cat);
  assert.deepEqual([names(await max.see(list)), names(await ben.see(list))], [["max:owner", "ben:member", "cat:invited"], ["max:owner", "ben:member"]]);
  await cat.act(list, "leave");
  assert.deepEqual([names(await max.see(list)).length, await cat.count()], [2, 0]);
});

test("Titles are tidied, never doubled, and limits hold", async () => {
  const { db, list, join, max, ben } = await setup();
  await join(ben);
  await max.add(list, film(1, { note: "SECRET", rating: 5, po: "https://evil.example/x.jpg" })); await ben.add(list, film(1));
  const [item, ...rest] = (await ben.see(list)).items;
  assert.deepEqual([rest.length, item.by, item.po, Object.keys(item).sort()], [0, max.id, null, ["added", "by", "kind", "po", "title", "tmdb", "year"]]);
  for (const bad of [film(null), film(3, { title: " " }), {}, null]) await assert.rejects(max.add(list, bad), /stubs_title_invalid/);
  for (const name of ["", "  ", null, "x".repeat(81)]) await assert.rejects(max.make(name), /stubs_name_invalid/);
  await db.exec(`insert into stubs_group_items (list, media, tmdb, title_data) select '${list}', 'tv', i, '{}' from generate_series(1, 499) i`);
  await assert.rejects(ben.add(list, film(2)), /stubs_list_full/);
  await ben.add(list, film(1));
  await db.exec(`insert into stubs_group_lists (owner, name) select '${A}', 'x' from generate_series(1, 19)`);
  await assert.rejects(max.make(), /stubs_too_many_groups/);
  await db.exec(`insert into auth.users select ('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid from generate_series(1, 18) i; insert into stubs_group_members (list, member) select '${list}', id from auth.users where id::text like '00000000%'`);
  await assert.rejects(max.act(list, "invite", (await setupCat(max))), /stubs_group_full/);
});
const setupCat = async (max) => (await max.call("stubs_my_people")).friends.find((p) => p.name === "cat");

test("Profiles and accounts take their lists with them, and the download includes them", async () => {
  const { db, list, join, max, ben, cat } = await setup();
  await join(ben); await join(cat); await ben.add(list, film(1)); await cat.add(list, film(2));
  const own = await ben.make("Ben's");
  const { shared_watchlists: got } = (await createSupabaseProvider(ben.client, B).everything()).other;
  assert.deepEqual(got.map((l) => [l.name, l.people, l.titles.map((t) => [t.title, t.by])]), [["Ben's", ["ben"], []], ["Friday", ["max", "ben", "cat"], [["Film 2", "cat"], ["Film 1", "ben"]]]]);
  await db.exec(`delete from auth.users where id = '${C}'`);
  assert.deepEqual((await max.see(list)).items.map((i) => i.by), [null, ben.id]);
  await ben.call("stubs_delete_profile");
  assert.deepEqual([names(await max.see(list)), (await db.query(`select count(*)::int n from stubs_group_lists where id = '${own}'`)).rows[0].n], [["max:owner"], 0]);
  await db.exec(`delete from auth.users where id = '${A}'`);
  assert.equal((await db.query("select (select count(*) from stubs_group_lists) + (select count(*) from stubs_group_items) + (select count(*) from stubs_group_members) as n")).rows[0].n, 0);
});

test("Tables and inner functions can't be reached, and answers hold no account IDs", async () => {
  const { db, list, join, max, ben } = await setup();
  await join(ben); await ben.add(list, film(1));
  for (const role of ["anon", "authenticated"]) for (const q of ["select 1 from stubs_group_lists", "select 1 from stubs_group_members", "delete from stubs_group_items", `select stubs_group_role('${list}', '${A}')`, `select stubs_group_people('${list}', '${A}', '{}')`])
    await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role " + role); await tx.query(q); }), /permission denied/, role + q);
  const said = JSON.stringify([await max.see(list), await max.lists(), await ben.see(list), await ben.lists()]);
  for (const id of [A, B]) assert.ok(!said.includes(id));
  await assert.rejects(max.act(list, "steal"), /stubs_action_invalid/);
});
