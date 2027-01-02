import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
globalThis.document = { documentElement: { dataset: {}, style: { setProperty() {} } }, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} };
globalThis.window = globalThis;
const { norm } = await import("../js/core/library.js");
const { groupDays, projectDiary, viewingsIn, episodeLabel } = await import("../js/core/episode-diary.js");
const { libraryCard } = await import("../js/components/title-card.js");
const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const show = (extra = {}) => norm({ id: "show", kind: "tv", title: "A <b>show</b>", tmdb: 5, status: "watching", eps: { 1: [1, 2, 3, 4] }, epd: { "1.1": "2026-01-02", "1.2": "2026-01-02", "1.3": "2026-01-02", "1.4": "2026-01-03" }, epr: { "1.1": 4, "1.3": 5 }, ...extra });

test("A show's episodes on one day share a card, and a single episode keeps its own", () => {
  const rows = projectDiary([show(), norm({ id: "film", kind: "film", title: "Film", watched: "2026-01-02" })]), days = groupDays(rows);
  assert.equal(rows.length, 5);
  assert.equal(days.length, 3);
  assert.equal(viewingsIn(days), 5);
  const day = days.find((e) => e.episodes);
  assert.equal(episodeLabel(day), "S1 E1–E3");
  assert.equal(day.rating, 4.5);
  assert.equal(day.episode, undefined);
  assert.equal(days.find((e) => e.episode).episode.number, 4);
});
test("Different shows, and records of the same show, group by title and day", () => {
  const rows = projectDiary([show({ epd: { "1.1": "2026-01-02" } }), show({ id: "twin", epd: { "1.2": "2026-01-02" } }), show({ id: "other", tmdb: 9, title: "Other", epd: { "1.1": "2026-01-02" } })]);
  assert.deepEqual(groupDays(rows).map((e) => e.episodes?.length || 1).sort(), [1, 2]);
});
test("A card for a day opens that day and shows each rating, with names escaped", () => {
  const html = libraryCard(groupDays(projectDiary([show()])).find((e) => e.episodes));
  assert.match(html, /data-episode-day="day show 2026-01-02"/);
  assert.match(html, /S1 E1–E3 · 3 episodes/);
  assert.equal((html.match(/<li>/g) || []).length, 2);
  assert.doesNotMatch(html, /<b>show|data-episode-date/);
  const one = libraryCard(projectDiary([show()]).find((e) => e.episode.number === 4));
  assert.match(one, /data-episode-date="2026-01-03"/);
});
test("Continue has one button for each show, and no form says optional", async () => {
  const { nextAction } = await import("../js/features/continue-watching.js");
  const e = show(), html = nextAction(e, { next: { s: 1, e: 5 } }, null);
  assert.equal((html.match(/<button/g) || []).length, 1);
  assert.match(html, /Mark S1 E5 watched/);
  assert.match(nextAction(e, null, null), /Log an episode/);
  for (const file of ["js/features/episode-log.js", "js/features/review-editor.js"]) assert.doesNotMatch(await read(file), /(episode|rating|review)[^"']*optional/i);
});
test("Popups close from the background, and typed words are checked first", async () => {
  const code = await read("js/components/dialog.js");
  assert.match(code, /onBackground\(tool, background\)/);
  assert.match(code, /Close without saving\?/);
  assert.match(await read("js/components/confirm-panel.js"), /onBackground\(box, /);
});
