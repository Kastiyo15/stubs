import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const css = await read("generated/app.css");
// The value the page ends up with: the last one declared.
const built = (name) => [...css.matchAll(new RegExp("[{;\\s]" + name + ":\\s*([^;}]+)", "g"))].at(-1)?.[1];
globalThis.document = { documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => built(name) || "" });
const { animate, milliseconds } = await import("../js/core/motion.js");

test("Timings are read in either unit", () => {
  for (const [text, ms] of [["220ms", 220], [" 90ms ", 90], [".22s", 220], ["0.95s", 950], [" 1s", 1000], ["1.S", 1000]]) assert.equal(Math.round(milliseconds(text)), ms, text);
});

test("Every scripted animation lasts long enough to see with the built stylesheet", async () => {
  const names = new Set();
  for (const file of await readdir(new URL("../js/", import.meta.url), { recursive: true }))
    if (file.endsWith(".js") && !file.startsWith("vendor")) for (const [, name] of (await read("js/" + file)).matchAll(/"(--[a-z]+-time)"/g)) names.add(name);
  assert.ok(names.size >= 8);
  for (const name of names) {
    let used;
    animate({ animate: (_, options) => { used = options.duration; return { finished: Promise.resolve() }; } }, [], name);
    assert.ok(used >= 80 && used <= 2000, name + " runs for " + used + " ms");
  }
});

test("Every row of page tabs has the sliding highlight", async () => {
  const motion = await read("js/events/motion.js"), kinds = new Set();
  for (const file of ["js/pages/friends.js", "js/pages/settings.js", "js/pages/stats.js", "js/components/profile-page.js"])
    for (const [, kind] of (await read(file)).matchAll(/pageTabs\([^\n]*?, "([a-z-]+)", /g)) kinds.add(kind);
  assert.deepEqual([...kinds].sort(), ["ftab", "settings-tab", "stat", "tab"]);
  for (const kind of kinds) assert.ok(motion.includes("[data-" + kind + "]"), kind);
});
