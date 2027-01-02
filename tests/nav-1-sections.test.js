import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SECTIONS, pressSection, rememberTab, sectionOf, tabsFor } from "../js/core/sections.js";

const read = (p) => readFile(new URL("../" + p, import.meta.url), "utf8");

test("Every page in the side menu belongs to one phone section", async () => {
  const html = await read("index.html");
  const pages = [...html.matchAll(/id="v-(\w+)"/g)].map((m) => m[1]);
  assert.equal(pages.length, 10);
  assert.deepEqual(SECTIONS.flatMap((s) => s.tabs.map(([v]) => v)).sort(), pages.sort());
  for (const s of SECTIONS) assert.ok(html.includes('data-phone-section="' + s.id + '"'), s.id);
  assert.equal(sectionOf("settings").id, "profile");
  assert.equal(sectionOf("tags").id, "profile");
});

test("Tabs show only where a section has several pages", () => {
  assert.deepEqual(tabsFor("watch").map(([, label]) => label), ["Diary", "Watched", "Watchlist", "Lists"]);
  for (const view of ["friends", "settings", "tags"]) assert.deepEqual(tabsFor(view), []);
});

test("A section opens on its first tab, then on the one last used", () => {
  assert.equal(pressSection("library", "home"), "diary");
  rememberTab("watch");
  rememberTab("friends");
  assert.equal(pressSection("library", "friends"), "watch");
});

test("Pressing the current section goes up, then out, then to its first tab", () => {
  assert.equal(pressSection("library", "lists", { inside: true, scrolled: true }), "top");
  assert.equal(pressSection("library", "lists", { inside: true }), "lists");
  assert.equal(pressSection("library", "lists"), "diary");
  assert.equal(pressSection("library", "diary"), "diary");
});

test("Settings is never the remembered tab, so Profile leads back to a tab", () => {
  rememberTab("stats");
  rememberTab("settings");
  assert.equal(pressSection("profile", "home"), "stats");
  assert.equal(pressSection("profile", "settings"), "stats");
});
