import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { keyboardState, onGlass, TYPING_ZOOM, viewportGeometry } from "../js/components/mobile-viewport.js";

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

test("installed app ignores stale keyboard geometry once focus has left", async () => {
  const { standaloneKeyboardState } = await import("../js/components/mobile-viewport.js");
  let state = standaloneKeyboardState(null, { width: 390, height: 844, layoutHeight: 844, editing: false });
  const sample = { width: 390, height: 510, layoutHeight: 844 };
  state = standaloneKeyboardState(state, { ...sample, editing: true });
  assert.equal(state.open, true);
  state = standaloneKeyboardState(state, { ...sample, editing: false }, 100);
  assert.equal(state.open, true, "allow the native keyboard close animation to finish");
  state = standaloneKeyboardState(state, { ...sample, editing: false }, 850);
  assert.equal(state.open, false, "a stale visual viewport must not keep navigation hidden");
  state = standaloneKeyboardState(state, { ...sample, editing: false }, 1600);
  assert.equal(state.open, false);
  state = standaloneKeyboardState(state, { ...sample, editing: true });
  assert.equal(state.open, true, "a subsequent editor can still detect the keyboard");
  state = standaloneKeyboardState(state, { ...sample, height: 844, editing: true });
  assert.equal(state.open, false);
});

test("the zoom an iPhone adds while typing doesn't switch the keyboard handling off", () => {
  const fixed = { top: 0, bottom: 844 }, zoomed = { height: 446, scale: 1.14 };
  assert.equal(viewportGeometry(fixed, zoomed), null);
  assert.deepEqual(viewportGeometry(fixed, zoomed, TYPING_ZOOM), { height: 446, top: 0, bottom: 398 });
  assert.equal(viewportGeometry(fixed, { height: 422, scale: 2 }, TYPING_ZOOM), null);
  assert.ok(TYPING_ZOOM >= 16 / 12, "12px is the smallest text in the app");
});
test("popups with a text box keep their top edge still, and no box is small enough to zoom", async () => {
  const css = await readFile(new URL("../css/mobile.css", import.meta.url), "utf8");
  assert.match(css, /#tools:modal:has\(input[^{]*textarea\) \{\s*margin: 12px auto auto;/);
  assert.match(css, /:is\(#app, #sheet, #eps, #tools\) :is\(input[^{]*select, textarea[^{]*\{\s*font-size: 16px;/);
});

test("a panel in the installed app ignores the page sliding up behind the keyboard", () => {
  // From a recording on a real iPhone: the page slid up 350px and the panel went down 350px.
  const fixed = { top: 0, bottom: 926 }, still = { height: 580, top: 0, bottom: 346 };
  for (const offsetTop of [0, 28, 350, 402]) assert.deepEqual(viewportGeometry(fixed, onGlass({ height: 580, offsetTop }), TYPING_ZOOM), still);
});
