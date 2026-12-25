import test from "node:test";
import assert from "node:assert/strict";
import { keyboardState, viewportGeometry } from "../js/components/mobile-viewport.js";

test("fixed mobile chrome follows the visual viewport, including offset and a signed correction", () => {
  assert.deepEqual(viewportGeometry({ top: 0, bottom: 844 }, { height: 844 }), { height: 844, top: 0, bottom: 0 });
  assert.deepEqual(viewportGeometry({ top: 0, bottom: 844 }, { height: 520, offsetTop: 60 }), { height: 520, top: 60, bottom: 264 });
  assert.deepEqual(viewportGeometry({ top: 0, bottom: 760 }, { height: 844 }), { height: 844, top: 0, bottom: -84 });
  assert.deepEqual(viewportGeometry({ top: 40, bottom: 760 }, { height: 720, offsetTop: 40 }), { height: 720, top: 0, bottom: 0 });
  assert.equal(viewportGeometry({ top: 0, bottom: 844 }, { height: 422, scale: 2 }), null);
  assert.equal(viewportGeometry({ top: 0, bottom: 844 }, { height: 0 }), null);
});
test("browser toolbars aren't keyboards; keyboard dismissal waits for the viewport to settle", () => {
  let s = keyboardState(null, { width: 390, height: 844, layoutHeight: 844, editing: false });
  const next = (height, editing, layoutHeight = 844, width = 390) =>
    s = keyboardState(s, { width, height, layoutHeight, editing });
  assert.equal(next(770, true).open, false); // browser chrome only
  assert.equal(next(510, true).open, true);
  assert.equal(next(510, false).open, true); // blur arrives first
  assert.equal(next(844, false).open, false);
  assert.equal(next(760, false).open, false);
  assert.equal(next(450, true, 450).open, true); // layout resized too
  assert.equal(next(760, true, 760).open, false); // keyboard dismissed without blur
  assert.equal(next(400, false, 400, 844).open, false); // rotation resets reference
});
