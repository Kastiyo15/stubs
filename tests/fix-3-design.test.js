import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const styles = {};
for (const name of await readdir(new URL("../css/", import.meta.url))) styles[name] = (await readFile(new URL("../css/" + name, import.meta.url), "utf8")).replace(/\/\*[^]*?\*\//g, "");
const every = (pattern) => Object.entries(styles).flatMap(([name, css]) => [...css.matchAll(pattern)].map((m) => [name, ...m]));

test("Text comes in one set of sizes, and none smaller than 12px", () => {
  const sizes = new Set([12, 13, 14, 15, 16, 18, 21, 24, 28, 34, 40, 52]);
  for (const [name, all, size] of every(/\bfont(?:-size)?\s*:\s*(?:[1-9]00 |var\(--\w+\) )?([\d.]+)px/g)) assert.ok(sizes.has(+size), name + " " + all);
});
test("Corners use the shared set", () => {
  for (const [name, all, value] of every(/border(?:-[a-z]+)*-radius\s*:\s*([^;}]+)/g))
    for (const [, px] of value.matchAll(/(?<![\w.-])(\d+)px/g)) assert.ok([2, 3, 30, 99].includes(+px), name + " " + all);
});
test("Every colour name in use is defined", () => {
  const known = new Set(every(/(--[\w-]+)\s*:/g).map((m) => m[2]));
  for (const [name, , used] of every(/var\((--(?:soft|link|deep|no-poster|r-\w+|section-head|panel-head))\b/g)) assert.ok(known.has(used), name + " " + used);
});
