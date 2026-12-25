import test from "node:test";
import assert from "node:assert/strict";
import { shelfPosition, shelfOffset } from "../js/components/home-scroll.js";

test("home shelves restore a card and relative offset after reorder or responsive resize", () => {
  const saved = shelfPosition(225, 200, ["a", "b", "c", "d"]);
  assert.equal(saved.key, "b");
  assert.equal(shelfOffset(saved, 200, ["a", "b", "c", "d"], 600), 225);
  assert.equal(shelfOffset(saved, 160, ["a", "b", "c", "d"], 480), 180);
  assert.equal(shelfOffset(saved, 200, ["x", "a", "b", "c", "d"], 800), 425);
  // If the anchor was removed, hold the nearest surviving ordinal and clamp.
  assert.equal(shelfOffset(saved, 200, ["a", "c", "d"], 400), 225);
  assert.equal(shelfOffset(saved, 160, ["a", "c"], 100), 100);
});
test("start positions stay at the start when a fresh item arrives; no overflow is safe", () => {
  const saved = shelfPosition(0, 200, ["a", "b"]);
  assert.equal(shelfOffset(saved, 200, ["x", "a", "b"], 400), 0);
  const other = shelfPosition(200, 200, ["a", "b"]);
  assert.equal(shelfOffset(other, 200, ["b"], 0), 0);
  assert.equal(shelfOffset(undefined, 200, ["a", "b"], 200), 0);
});
