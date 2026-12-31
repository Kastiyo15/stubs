import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Browser } from "./support/browser.js";

const browser = new Browser(), map = browser.disk;
const { isTmdbKey, loadCfg } = (await browser.open()).app.storage;
const KEY = "0123456789abcdef0123456789ABCDEF", TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJ4In0.a-b_c";

test("only TMDB's own kinds of key are accepted", () => {
  for (const key of [KEY, TOKEN]) assert.ok(isTmdbKey(key));
  for (const key of ["", "friend-secret-1", "Password123!", KEY + "0", KEY.slice(1), "eyJ.only"]) assert.ok(!isTmdbKey(key), key);
});

test("a password saved as the TMDB key is removed, and nothing else changes", () => {
  const rest = { region: "US", home: true, omdb: "abcd1234", repo: "me/data", path: "diary.json", token: "github_pat_x" };
  map.set("stubs:cfg", JSON.stringify({ ...rest, tmdb: "friend-secret-1" }));
  assert.equal(loadCfg().tmdb, "");
  assert.deepEqual(JSON.parse(map.get("stubs:cfg")), { ...rest, tmdb: "" });
  assert.equal(loadCfg().omdb, "abcd1234");
  for (const tmdb of [KEY, TOKEN]) {
    const saved = JSON.stringify({ ...rest, tmdb });
    map.set("stubs:cfg", saved);
    assert.equal(loadCfg().tmdb, tmdb);
    assert.equal(map.get("stubs:cfg"), saved);
  }
});

test("password boxes are only used for account passwords, and Settings is emptied on leaving", async () => {
  const read = (file) => readFile(new URL("../" + file, import.meta.url), "utf8");
  const settings = await read("js/pages/settings.js");
  assert.doesNotMatch(settings, /"password"|type="password/);
  assert.equal(settings.match(/^ {6}"key",$/gm).length, 3);
  assert.match(await read("js/core/navigation.js"), /settingsBuilt = false;\s+\$\("#settings"\)\.replaceChildren\(\)/);
});
