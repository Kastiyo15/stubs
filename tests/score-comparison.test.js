import test from "node:test";
import assert from "node:assert/strict";
import { comparisonPair, comparisonGroup, comparisonSummary, comparisonPoints, signedDifference } from "../js/stats/score-comparison.js";

test("public and personal scores use the same ten-point scale and displayed precision", () => {
  const entry = { id: "a", rating: 4 };
  assert.deepEqual(comparisonPair(entry, { vote_average: 7.25, vote_count: 5 }), { e: entry, pub: 7.3, mine: 8, diff: .7 });
  assert.equal(comparisonPair(entry, { vote_average: 8.01, vote_count: 5 }).diff, 0);
  assert.equal(comparisonPair(entry, { vote_average: 8.4, vote_count: 5 }).diff, -.4);
  assert.equal(comparisonPair(entry, { vote_average: 9, vote_count: 0 }), null);
  assert.equal(comparisonPair(entry, { vote_average: 11, vote_count: 1 }), null);
  assert.equal(comparisonPair({ rating: 0 }, { vote_average: 8, vote_count: 1 }), null);
});

test("higher, same and lower summaries count each title, not each graph point", () => {
  const pairs = [
    comparisonPair({ id: "a", rating: 4 }, { vote_average: 7 }),
    comparisonPair({ id: "b", rating: 4 }, { vote_average: 7 }),
    comparisonPair({ id: "c", rating: 4 }, { vote_average: 8 }),
    comparisonPair({ id: "d", rating: 4 }, { vote_average: 9 }),
  ];
  assert.deepEqual(comparisonSummary(pairs), { higher: 2, equal: 1, lower: 1 });
  const points = comparisonPoints(pairs);
  assert.equal(points.length, 3);
  assert.deepEqual(points[0].entries.map(e => e.id), ["a", "b"]);
  assert.deepEqual(points.map(p => comparisonGroup(p.diff)), ["higher", "equal", "lower"]);
  assert.deepEqual(points.map(p => signedDifference(p.diff)), ["+1.0", "0.0", "-1.0"]);
  assert.deepEqual(comparisonSummary([]), { higher: 0, equal: 0, lower: 0 });
});
