// SHARE-1: a new profile starts with badges, stats and level shared with friends, and
// nothing changes for one that already exists.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, clientFor, open, xp3 } from "./support/database.js";
import { STARTING, levelOf } from "../js/core/profile.js";

const earned = { total: 500, month: "2027-01", gained: 100 }, badge = { id: "triple", n: "3×", name: "Triple bill", look: "gold" };
async function pair() {
  const db = await open(xp3), people = [];
  for (const [user, name] of [[A, "max"], [B, "ben"]]) {
    const client = clientFor(db, user), call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw Error(r.error.message); return r.data; };
    people.push({ call, id: (await call("stubs_save_profile", { changes: { username: name, name } })).public_id });
  }
  const [max, ben] = people;
  await ben.call("stubs_connect", { person: max.id, action: "ask" });
  await max.call("stubs_connect", { person: ben.id, action: "accept" });
  return { max, see: () => ben.call("stubs_view_person", { person: max.id }) };
}

test("Friends see the badges, stats and level of someone who keeps the starting choices", async () => {
  const { max, see } = await pair();
  await max.call("stubs_save_profile", { changes: { sharing: STARTING } });
  assert.equal(await max.call("stubs_save_badges", { earned: [badge], choices: { level: "friends", from: null, lists: {} } }), true);
  assert.equal(await max.call("stubs_save_level", { earned, choices: { level: "friends", from: null } }), true);
  const v = await see();
  assert.deepEqual([v.badges.length, v.stats, v.xp.total, v.watchlist], [1, true, 500, undefined]);
});

test("A profile that never chose, or chose Only me, still shares none of them", async () => {
  const { max, see } = await pair();
  for (const sharing of [{}, { badges: "me", stats: "me", level: "me" }]) {
    await max.call("stubs_save_profile", { changes: { sharing } });
    assert.equal(await max.call("stubs_save_level", { earned, choices: { level: "friends", from: null } }), false);
    const v = await see();
    assert.deepEqual([v.badges, v.stats, v.xp], [undefined, undefined, undefined]);
    for (const key of ["badges", "stats", "level"]) assert.equal(levelOf(sharing, key), "me");
  }
});
