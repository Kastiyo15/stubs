import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";

const at = (path) => new URL("../" + path, import.meta.url), read = (path) => readFile(at(path), "utf8");

test("Work that can wait happens once, and can be brought forward or dropped", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { doLater, doNow, dropLater } = await import("../js/core/later.js"), done = [];
  doLater(() => done.push("first"), 300);
  t.mock.timers.tick(200);
  doLater(() => done.push("second"), 300);
  t.mock.timers.tick(299);
  assert.deepEqual(done, []);
  t.mock.timers.tick(1);
  assert.deepEqual(done, ["second"]);
  doLater(() => done.push("early"), 300);
  doNow(); doNow();
  t.mock.timers.tick(300);
  assert.deepEqual(done, ["second", "early"]);
  doLater(() => done.push("never"), 300);
  dropLater();
  t.mock.timers.tick(300);
  assert.equal(done.length, 2);
});

test("Like and favourite show on the button before the page is redrawn", async () => {
  const code = await read("js/features/title-details.js");
  for (const act of ["d-fav", "d-like"]) {
    const block = code.slice(code.indexOf('if (a === "' + act + '")')).split("\n  }\n")[0];
    assert.ok(block.indexOf("paintMarks(") < block.indexOf("renderSoon("), act);
    assert.doesNotMatch(block, /\brender\(\)/);
  }
  assert.match(await read("js/components/sheets.js"), /function closeSheet\(\) \{\n  doNow\(\)/);
});

test("The first script leaves out the parts that can wait", async () => {
  const app = await read("generated/app.js"), page = await read("index.html"), shell = await read("generated/shell.js"), sw = await read("sw.js");
  assert.ok((await stat(at("generated/app.js"))).size < 950000);
  assert.doesNotMatch(app, /GoTrueClient|import\(/);
  assert.match(await read("generated/account.js"), /^var stubsAccount=/m);
  assert.match(await read("generated/map.js"), /Bostock[^]*^var stubsMap=/m);
  const bundles = new RegExp(/BUNDLES = \/(.+)\/g;/.exec(sw)[1], "g"), named = page.match(bundles);
  assert.equal(named.length, 6);
  for (const file of named) assert.ok(shell.includes('"' + file + '"'), file);
  for (const name of ["account", "map", "badges", "letterboxd"]) assert.match(page, new RegExp("data-" + name + '="generated/' + name + "\\.js\\?v="));
});

test("A part is asked for again after it fails", async () => {
  const code = (await read("js/core/parts.js")).replace("export const accountPart", "return () => script('map', 'fixMap'); const accountPart").replace("export const mapPart", "const mapPart").replace("export const picturesPart", "const picturesPart").replace("export const letterboxdPart", "const letterboxdPart").replaceAll(/\bimport\(/g, "void (");
  const made = [], document = { currentScript: { dataset: { map: "generated/map.js?v=1" } }, createElement: () => ({ remove() {} }), head: { append: (n) => made.push(n) } };
  const load = new Function("document", code)(document);
  const first = load();
  assert.equal(load(), first);
  made[0].onerror();
  await assert.rejects(first, TypeError);
  const second = load();
  globalThis.fixMap = { ok: true };
  made[1].onload();
  assert.deepEqual([made.length, made[1].src, await second], [2, "generated/map.js?v=1", { ok: true }]);
  delete globalThis.fixMap;
});

test("Counts are written in one place", async () => {
  const { num, plural } = await import("../js/core/format.js");
  assert.deepEqual([plural(1, "film"), plural(1204, "film"), plural(2, "entry", "entries"), num(0)], ["1 film", "1,204 films", "2 entries", "0"]);
  for (const file of await readdir(at("js/"), { recursive: true })) {
    if (!file.endsWith(".js") || file.startsWith("vendor") || file === "core/format.js") continue;
    assert.doesNotMatch(await read("js/" + file), /(?:const|,) plural = |([\w.]+) \+\s*\(\1 === 1 \? " /, file);
  }
});

test("The undo message steps aside while the More menu is open", async () => {
  assert.match(await read("css/mobile.css"), /\.nav-overflow\.is-open\) :is\(\.toast, #undo-box, #change-undo\) \{\s*visibility: hidden;/);
});
