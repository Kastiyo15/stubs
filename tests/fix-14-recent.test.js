// FIX-14: Recently logged on Home, and the headings on the Lists page.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (file) => readFile(new URL("../" + file, import.meta.url), "utf8");
// Class names a stylesheet uses in rules that aren't tied to one page by an id.
const loose = async (file) => new Set([...(await read("css/" + file)).replace(/\/\*[^]*?\*\//g, "").matchAll(/[^{}]+(?=\{)/g)]
  .flatMap(([rule]) => rule.trim().startsWith("@") ? [] : rule.split(",")).filter((s) => !s.includes("#")).flatMap((s) => s.match(/\.[a-z][\w-]*/gi) || []));

test("The Diary, Home and Lists pages never share a loose style name", async () => {
  // Parts every page uses.
  const common = new Set([".btn", ".chip", ".i", ".fi", ".title", ".card", ".cmain", ".cbody", ".cimg", ".tile-score", ".stars", ".kind", ".hint", ".plink", ".search", ".bar", ".collection-progress"]);
  const files = ["diary.css", "home.css", "list-page.css"], names = await Promise.all(files.map(loose));
  for (let i = 0; i < files.length; i++) for (let j = i + 1; j < files.length; j++)
    assert.deepEqual([...names[i]].filter((c) => names[j].has(c) && !common.has(c)), [], files[i] + " and " + files[j]);
});
test("Franchises and Collections have their filters in the heading row, like Your lists", async () => {
  const page = await read("index.html");
  for (const [title, attr, all] of [["Your lists", "data-list-kind", 3], ["Franchises", "data-franchise-filter", 4], ["Your collections", "data-collection-filter", 6]]) {
    const head = page.split('<div class="list-head">').slice(1).map((x) => x.split("</div></div>")[0]).find((x) => x.includes(">" + title + "</h2>"));
    assert.equal(head?.split(attr + "=").length, all + 1, title);
    assert.equal(page.split(attr + "=").length, all + 1, title);
  }
});
