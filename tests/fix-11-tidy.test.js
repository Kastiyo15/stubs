// FIX-11: Up next pictures line up, and Recent activity starts closed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const saved = new Map(), box = { hidden: true, firstElementChild: null, set innerHTML(html) { this.html = html; this.firstElementChild = html ? { open: / open>/.test(html) } : null; } };
globalThis.document = { querySelector: (s) => (s === "#diary-recent" ? box : null), querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = globalThis;
globalThis.localStorage = { get length() { return saved.size; }, key: (i) => [...saved.keys()][i] ?? null, getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, String(v)), removeItem: (k) => saved.delete(k) };
const { PREFIX } = await import("../js/core/library-scope.js");
const { appState, ui } = await import("../js/core/state.js");
ui.extra = {};
const { norm } = await import("../js/core/library.js");
const { drawRecent } = await import("../js/features/recent-activity.js");

test("Recent activity starts closed, even where the old setting said open, and remembers being opened", () => {
  saved.set(PREFIX + "recentclosed", "0");
  appState.store = { ...appState.store, entries: [norm({ id: "a", title: "Heat", kind: "film", watched: "2026-12-25" })], lists: [] };
  drawRecent();
  assert.match(box.html, /Heat/);
  assert.equal(box.firstElementChild.open, false);
  for (const open of [true, false]) {
    box.firstElementChild.open = open;
    box.firstElementChild.ontoggle();
    drawRecent();
    assert.equal(box.firstElementChild.open, open);
  }
});
test("An Up next card keeps its picture at the top, whatever the length of the title", async () => {
  const css = await readFile(new URL("../css/upnext.css", import.meta.url), "utf8"), rule = (name) => css.match(new RegExp("\\" + name + " \\{([^}]*)\\}"))[1];
  assert.match(rule(".upnext-main"), /flex-direction: column; justify-content: flex-start/);
  assert.match(rule(".upnext-art"), /flex: none;.*height: 104px/);
});
