// SOC-3A: what the friends pages gained, on the shipped SQL.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, clientFor, open, soc3a } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3";
const day = (back) => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
const film = (id, title, more) => ({ id, title, kind: "film", year: 1995, u: 1, added: 1, tmdb: 100 + Number(id), ...more });
async function setup(entries) {
  const db = await open(soc3a), people = {};
  await db.exec(`insert into auth.users values ('${C}')`);
  for (const [name, uid] of [["max", A], ["ben", B], ["cat", C]]) {
    const client = clientFor(db, uid);
    const call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const { public_id: id } = await call("stubs_save_profile", { changes: { username: name, name } });
    people[name] = { uid, id, call, client, share: (level, reviews = level) => call("stubs_save_profile", { changes: { sharing: { favourites: level, activity: level, reviews, watchlist: level } } }),
      act: (p, action) => call("stubs_connect", { person: p.id, action }), see: (p) => call("stubs_view_person", { person: p.id }), more: (p, part, after = null) => call("stubs_person_more", { person: p.id, part, after, list: null }) };
  }
  await people.max.share("friends");
  const cloud = createSupabaseProvider(people.max.client, A);
  await cloud.push({ entries, lists: [], tomb: {} }, await cloud.pull());
  return { db, ...people };
}
const diary = [
  film("1", "Heat", { watched: day(3), rating: 4, review: "GOOD", bd: "/heat-wide.jpg" }),
  film("2", "Casino", { watched: day(2), rating: 3.5, bd: 'x"/bad.jpg' }),
  film("3", "Ronin", { watched: day(1), review: "NO STARS" }),
  film("4", "Hidden", { watched: day(0), rating: 0.5, review: "SECRET", priv: true, bd: "/secret.jpg" }),
  film("5", "Undated", { watched: "", rating: 3, review: "NO DATE" }),
];

test("The average rating and the reviews follow what is shared", async () => {
  const { max, ben } = await setup(diary);
  const seen = async () => { const v = await ben.see(max), r = await ben.more(max, "reviews"); assert.doesNotMatch(JSON.stringify([v, r]), /SECRET|secret/); return [v?.average, r.map((x) => x.review)]; };
  assert.deepEqual(await seen(), [undefined, []], "a stranger");
  await ben.act(max, "ask"); await max.act(ben, "accept");
  // (4 + 3.5 + 3) / 3
  assert.deepEqual(await seen(), [3.5, ["NO STARS", "GOOD"]], "a friend");
  await max.share("friends", "me");
  assert.deepEqual(await seen(), [3.5, []], "ratings without reviews");
  await max.share("me", "everyone");
  assert.deepEqual(await seen(), [undefined, []], "reviews alone name nothing");
  await max.share("everyone");
  await ben.act(max, "remove");
  assert.deepEqual(await seen(), [3.5, ["NO STARS", "GOOD"]], "shared with everyone");
  await max.act(ben, "block");
  assert.deepEqual(await seen(), [undefined, []], "blocked");
});

test("Reviews arrive 30 at a time without gaps", async () => {
  const rows = Array.from({ length: 70 }, (_, i) => film(String(i + 1), "T" + i, { watched: day(Math.floor(i / 9)), ...(i % 2 ? {} : { review: "R" + i }) }));
  const { max, ben } = await setup(rows);
  await ben.act(max, "ask"); await max.act(ben, "accept");
  const first = await ben.more(max, "reviews"), last = first.at(-1), rest = await ben.more(max, "reviews", { watched: last.watched, id: last.id });
  assert.deepEqual([first.length, rest.length, new Set([...first, ...rest].map((x) => x.review)).size], [30, 5, 35]);
  await assert.rejects(ben.more(max, "other"), /stubs_action_invalid/);
});

test("Wide pictures are passed on only when they are TMDB paths", async () => {
  const { max, ben } = await setup(diary);
  await ben.act(max, "ask"); await max.act(ben, "accept");
  const by = Object.fromEntries((await ben.see(max)).activity.map((t) => [t.title, t.bd]));
  assert.deepEqual(by, { Ronin: undefined, Casino: undefined, Heat: "/heat-wide.jpg" });
});

test("Friends since is only known once a request is accepted", async () => {
  const { max, ben, cat } = await setup(diary);
  await ben.act(max, "ask");
  assert.equal((await max.see(ben)).since, null);
  await max.act(ben, "accept");
  assert.deepEqual([(await max.see(ben)).since, (await ben.see(max)).since, (await cat.see(max)).since], [day(0), day(0), null]);
  await max.act(ben, "remove");
  assert.equal((await ben.see(max)).since, null);
});

test("Shared watchlists show their newest posters, to members only", async () => {
  const { max, ben, cat } = await setup([]);
  for (const p of [ben, cat]) { await p.act(max, "ask"); await max.act(p, "accept"); }
  const which = await max.call("stubs_group_save", { which: null, name: "Friday" });
  assert.deepEqual((await max.call("stubs_my_group_lists")).joined[0].covers, []);
  for (const n of [1, 2, 3, 4, 5]) await max.call("stubs_group_item", { which, title: { title: "T" + n, kind: "film", year: 1995, tmdb: n, po: n === 5 ? null : "/p" + n + ".jpg" }, present: true });
  await max.call("stubs_group_act", { which, action: "invite", person: ben.id });
  assert.deepEqual((await max.call("stubs_my_group_lists")).joined[0].covers, ["/p4.jpg", "/p3.jpg", "/p2.jpg"]);
  for (const p of [ben, cat]) assert.doesNotMatch(JSON.stringify(await p.call("stubs_my_group_lists")), /\/p\d/);
});
