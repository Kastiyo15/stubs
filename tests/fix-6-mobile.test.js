// FIX-6: the order of Continue watching, and friends' activity as short rows.
import test from "node:test";
import assert from "node:assert/strict";
import { buildLibraryDomains } from "../js/core/library-domains.js";
import { watchingNow } from "../js/core/watching.js";
import { sectionNote } from "../js/core/title-filters.js";

globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = globalThis;
globalThis.localStorage = { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} };
const { feedDays } = await import("../js/components/profile-view.js");

const show = (id, watched, more) => ({ id, title: id, kind: "tv", tmdb: id.charCodeAt(0) * 100 + id.length, year: 2020, watched, status: "watching", seasons: "", eps: {}, sn: {}, epd: {}, u: 1, ...more });
const order = (...rows) => watchingNow(buildLibraryDomains(rows)).map((x) => x.row.id + " " + x.last);

test("An episode moves its show ahead of one with a newer viewing", () => {
  assert.deepEqual(order(show("Ghosts", "2026-12-25"), show("Arcane", "2026-12-20", { eps: { 2: [1, 2] }, epd: { "2.1": "2026-12-22", "2.2": "2026-12-29" } })),
    ["Arcane 2026-12-29", "Ghosts 2026-12-25"]);
});
test("Undated and unticked episodes don't move a show", () => {
  assert.deepEqual(order(show("Arcane", "2026-12-20", { eps: { 2: [1] }, u: 99 }), show("Bones", "2026-12-21", { epd: { "1.1": "2026-12-30" } }), show("Ghosts", "2026-12-25")),
    ["Ghosts 2026-12-25", "Bones 2026-12-21", "Arcane 2026-12-20"]);
});
test("The same day goes by the latest change, and shows with no dates come last", () => {
  assert.deepEqual(order(show("None", "", { u: 50 }), show("First", "2026-12-20", { u: 2 }), show("Later", "2026-12-20", { u: 3 })),
    ["Later 2026-12-20", "First 2026-12-20", "None "]);
});
test("Only shows being watched are listed, once each, with every viewing's dates", () => {
  const old = show("Again", "2025-01-01", { id: "old", eps: { 1: [1] }, epd: { "1.1": "2026-12-28" }, status: "completed" });
  assert.deepEqual(order(show("Done", "2026-12-30", { status: "completed" }), show("Caught", "2026-12-30", { status: "caught" }), old, show("Again", "2026-01-01"), show("Ghosts", "2026-12-25")),
    ["Again 2026-12-28", "Ghosts 2026-12-25"]);
});

const seen = (title, watched, more) => ({ id: "v" + title, title, kind: "film", tmdb: 7, year: 1999, watched, rating: 4, person: { id: "p1", name: "Maggie", username: "mag" }, ...more });
test("Activity is grouped by day, and a row opens the title and never the person", () => {
  const html = feedDays([seen("One", "2020-01-02"), seen("Two", "2020-01-02"), seen("Three", "2020-01-01")]);
  assert.equal(html.match(/<h3/g).length, 2);
  assert.equal(html.match(/data-title=/g).length, 3);
  assert.doesNotMatch(html, /data-friend=/);
  assert.match(html, /Maggie/);
});
test("A written review has its own button, and its words stay out of the row", () => {
  const html = feedDays([seen("One", "2020-01-02", { review: "HE WAS DEAD" }), seen("Two", "2020-01-02")]);
  assert.equal(html.match(/data-thread=/g).length, 1);
  assert.doesNotMatch(html, /HE WAS DEAD/);
});
test("Activity escapes what other people wrote", () => {
  const bad = '<img src=x onerror="a">';
  assert.doesNotMatch(feedDays([seen(bad, "2020-01-02", { review: bad, id: bad, po: bad, person: { id: bad, name: bad, username: bad } })]), /<img src=x/);
});

test("A closed filter section says what is in it, or what is chosen", () => {
  assert.equal(sectionNote([["genres", "Genre"], ["status", "TV status"], ["score", "TMDB score"]], new Map()), "Genre, TV status, TMDB score");
  assert.equal(sectionNote([["genres", "Genre"], ["release", "Release year"], ["cast", "Actor"]], new Map([["genres", "Drama"], ["cast", "Ann"]])), "Genre: Drama · Actor: Ann");
  assert.equal(sectionNote([["genres", "Genre"], ["release", "Release year"]], new Map()), "Genre, release year");
});

// Safari sized the nested groups without their fixed-width button, so it overlapped the next one.
test("A title's buttons sit directly in one row on phones", async () => {
  const css = await (await import("node:fs/promises")).readFile(new URL("../css/mobile.css", import.meta.url), "utf8");
  assert.match(css, /\.actions\.one-line > div \{\s*display: contents;/);
  assert.match(css, /\.actions\.one-line \.btn\[data-act="d-fav"\] \{\s*flex: none;\s*width: 44px;/);
});
