import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const files = (await readdir(new URL("../js/", import.meta.url), { recursive: true })).filter((f) => f.endsWith(".js") && !f.startsWith("vendor"));
const code = new Map(await Promise.all(files.map(async (f) => [f, await read("js/" + f)])));
const every = [...code].map(([f, text]) => [f, text]);

test("Every question uses the app's own window", () => {
  for (const [file, text] of every) assert.doesNotMatch(text, /(?<![\w.])(?:window\.)?confirm\(/, file);
});

test("Button rows end with the main action", () => {
  let rows = 0;
  for (const [file, text] of every)
    for (const [row] of text.matchAll(/<div class="act-row">[^\n]*/g)) {
      const buttons = [...row.split("</div>")[0].matchAll(/<button[^>]*class="btn([^"]*)"/g)].map((m) => m[1]);
      rows++;
      const main = buttons.findIndex((c) => /\bpri\b/.test(c));
      if (main >= 0) assert.equal(main, buttons.length - 1, file + ": " + row.slice(0, 160));
    }
  assert.ok(rows > 25);
});

test("There is one delete style and one close button", async () => {
  for (const [file, text] of every) {
    assert.doesNotMatch(text, /btn danger|" danger"/, file);
    for (const [button] of text.matchAll(/<button[^>]*aria-label="Close"[^>]*>/g)) assert.match(button, /class="x"/, file);
  }
  assert.doesNotMatch(await read("generated/app.css"), /\.danger\b/);
});

test("Buttons on a title say Log, and elsewhere Log a title", () => {
  for (const [file, text] of every) assert.doesNotMatch(text, /Log it\b|Log title|Log something|Log a film</, file);
});

test("Lists and Discover sections use the underlined tabs", async () => {
  assert.match(await read("index.html"), /class="page-tabs" aria-label="List type"/);
  assert.match(code.get("pages/discover.js"), /pageTabs\([^\n]*"discovery"/);
  assert.match(code.get("events/motion.js"), /\[data-discovery\]/);
});

test("The keyboard allows for the pinned buttons, and Back closes panels", () => {
  assert.match(code.get("components/mobile-viewport.js"), /\.act-row/);
  assert.doesNotMatch(code.get("core/navigation.js"), /Close the open panel/);
  assert.match(code.get("core/navigation.js"), /return closeTop\(\)/);
});
