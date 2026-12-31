// FIX-12: Watch Tonight drops film runtime for TV shows, and highlighted rows have room.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = (p) => readFile(new URL("../" + p, import.meta.url), "utf8");

test("TV shows hides the Film runtime box and its note", async () => {
  const js = await read("js/features/watch-tonight.js");
  assert.match(js, /time\.disabled = time\.closest\("label"\)\.hidden = kind === "tv"/);
  assert.match(js, /kind === "tv" \? "" : "Runtime applies to films\. "/);
  assert.match(js, /updateKind\(\);updateScore\(\);updateHint\(\);/);
});
test("Highlighted search rows and picks have space either side of their contents", async () => {
  const rule = (await read("css/tools.css")).match(/:is\(#global-results, #my-pick\) \.tool-row \{([^}]*)\}/)[1];
  assert.match(rule, /margin-inline: -10px;\s*padding-inline: 10px/);
});
