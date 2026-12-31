import test from "node:test";
import assert from "node:assert/strict";
import { planCompletedSeasons } from "../js/features/completed-season-repair.js";
import { patchEntryDomain } from "../js/core/entry-domains.js";
const tv = (id, more = {}) => ({ id, kind: "tv", status: "completed", ns: 3, ...more });

test("repair suggests only missing ticks on completed TV entries and skips unknown counts", () => {
  const { candidates, unknown } = planCompletedSeasons([
    tv("blank"), tv("partial", { seasons: "S1" }), tv("done", { seasons: "S1–S3" }),
    tv("unknown", { ns: 0 }), tv("watching", { status: "watching" }),
    tv("hold", { status: "hold" }), tv("film", { kind: "film" }), tv("wl", { wl: true })
  ]);
  assert.deepEqual(candidates.map(e => [e.id, e.added, e.explicit]), [
    ["blank", [1, 2, 3], false], ["partial", [2, 3], true]
  ]);
  assert.equal(candidates[0].patch.seasons, "S1–S3");
  assert.deepEqual(unknown.map(e => e.id), ["unknown"]);
});

test("repair preserves episode history and season caps, excludes known far-future seasons", () => {
  const e = tv("one", { seasons: "S1", ns: 4, sn: { 1: 2 }, eps: { 2: [1] },
    epd: { "2.1": ["2020-01-01"] }, sr: { 1: 4.5 }, epr: { "2.1": 4 }, review: "Good", rating: 4, other: true });
  const old = structuredClone(e);
  const catalog = { seasons: [
    { n: 1, eps: [{ e: 1 }, { e: 2 }, { e: 3 }] },
    { n: 2, eps: [{ e: 1 }, { e: 2 }] },
    { n: 3, eps: [{ e: 1, d: "2999-01-01" }] },
    { n: 4, eps: [{ e: 1, u: true }] }
  ] };
  const { candidates: [c] } = planCompletedSeasons([e], () => catalog);
  assert.equal(c.explicit, true);
  assert.deepEqual(c.patch, { seasons: "S1–S2", sn: { 1: 2, 2: 2 } });
  const next = patchEntryDomain(e, "progress", c.patch);
  assert.deepEqual(next, { ...e, ...c.patch });
  assert.deepEqual(e, old);
  assert.equal(planCompletedSeasons([next], () => catalog).candidates.length, 0);
});

test("explicit episode dates or episode selections require review even without season ticks", () => {
  const records = [tv("dates", { epd: { "1.1": ["2020-01-01"] } }),
    tv("eps", { eps: { 1: [1] } }), tv("ratings", { sr: { 1: 5 } })];
  assert.deepEqual(planCompletedSeasons(records).candidates.map(e => e.explicit), [true, true, false]);
});
