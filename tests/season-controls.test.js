import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
globalThis.document = { documentElement: { dataset: {}, style: { setProperty() {} } }, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} };
globalThis.window = globalThis;
globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
globalThis.addEventListener = () => {};
globalThis.location = { protocol: "https:", hostname: "test.example" };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { seasonNumbers, seasonRatingPatch, seasonRatingsHtml, seasonTogglePatch, tvStatusPatch, ratingAt, ratingKey } = await import("../js/components/season-controls.js");

const tv = (more = {}) => ({ id: "s", kind: "tv", status: "hold", seasons: "S1–S4", ns: 9, eps: {}, sn: {}, epd: {}, sr: { 1: 4.5, 2: 4.5, 3: 4, 4: 4 }, srev: {}, ...more });
const data = { seasons: [{ n: 1, eps: [{ e: 1, d: "2020-01-01" }] }, { n: 2, eps: [{ e: 1, d: "2999-01-01" }] }] };
test("Detail status completion ticks all known seasons without changing ratings or dates", () => {
  const e = tv({ epd: { "1.1": "2020-01-01" } }), patch = tvStatusPatch(e, "completed");
  assert.equal(patch.status, "completed");
  assert.equal(patch.seasons, "S1–S9");
  assert.equal(patch.ongoing, false);
  assert.ok(!("epd" in patch) && !("sr" in patch));
  assert.equal(e.seasons, "S1–S4");
  assert.equal(tvStatusPatch(e, "watching").seasons, undefined);
  assert.equal(tvStatusPatch(tv({ ns: 2, seasons: "" }), "completed", data).seasons, "S1");
});
test("Season chips preserve dates for other seasons, retain ratings, and undo completed status", () => {
  const e = tv({ status: "completed", seasons: "S1–S9", eps: { 5: [2] }, epd: { "5.2": "2020-01-01", "1.1": "2020-01-02" } });
  const off = seasonTogglePatch(e, 5);
  assert.equal(off.seasons, "S1–S4, S6–S9");
  assert.equal(off.status, "watching");
  assert.deepEqual(off.epd, { "1.1": "2020-01-02" });
  assert.deepEqual(off.eps, {});
  assert.equal(e.epd["5.2"], "2020-01-01");
  assert.ok(!("sr" in off));
  assert.equal(seasonTogglePatch(tv({ seasons: "" }), 2, data), null);
  const on = seasonTogglePatch(tv({ seasons: "", ns: 2 }), 1, data);
  assert.equal(on.seasons, "S1");
  assert.deepEqual(on.sn, { 1: 1 });
});
test("Stars support half ratings, clearing, and keyboard navigation without changing viewing progress", () => {
  const e = tv();
  assert.deepEqual(seasonRatingPatch(e, 3, 3.5), { sr: { 1: 4.5, 2: 4.5, 3: 3.5, 4: 4 } });
  assert.deepEqual(seasonRatingPatch(e, 3, 0), { sr: { 1: 4.5, 2: 4.5, 4: 4 } });
  assert.equal(e.sr[3], 4);
  assert.equal(ratingAt(10, { left: 0, width: 100 }), .5);
  assert.equal(ratingAt(91, { left: 0, width: 100 }), 5);
  assert.equal(ratingKey("ArrowDown", 4.5), 4);
  assert.equal(ratingKey("Home", 4), 0);
});
test("All seasons are accessible, watched ratings visible, and reviews remain escaped", () => {
  const e = tv({ srev: { 2: "<b>Review</b>" } });
  const html = seasonRatingsHtml(e, seasonNumbers(e));
  assert.equal((html.match(/role="slider"/g) || []).length, 9);
  assert.match(html, /aria-label="Season 1 rating"[^>]+aria-valuenow="4.5"/);
  assert.match(html, /&lt;b&gt;Review&lt;\/b&gt;/);
  assert.ok(html.indexOf('data-season-rate="4"') < html.indexOf("Rate other seasons"));
  assert.ok(html.indexOf("Rate other seasons") < html.indexOf('data-season-rate="5"'));
});
test("The review editor keeps TV status, seasons and the episode together, in that order, and the detail panel shows the same season controls", async () => {
  const source = await readFile(new URL("../js/features/review-editor.js", import.meta.url), "utf8");
  assert.ok(source.indexOf('id="f-status-w"') < source.indexOf("seasonFields +") && source.indexOf("seasonFields +") < source.indexOf('id="tv-episode-log"'));
  const { tvBlock } = await import("../js/features/title-details.js");
  const html = tvBlock(tv());
  assert.ok(html.indexOf("Status") < html.indexOf("Seasons watched") && html.indexOf("Seasons watched") < html.indexOf("Season ratings"));
  assert.equal((html.match(/data-act="d-season"/g) || []).length, 9);
  assert.match(html, /data-s="4"[^>]+aria-pressed="true"/);
  assert.match(html, /data-s="5"[^>]+aria-pressed="false"/);
});

test("Half-star fills use one fixed silhouette, not two offset glyphs", async () => {
  const html = seasonRatingsHtml(tv({ ns: 1, seasons: "S1", sr: {1: 4.5} }), [1]);
  assert.equal((html.match(/class="season-star"/g) || []).length, 5);
  assert.equal((html.match(/--fill:100%/g) || []).length, 4);
  assert.equal((html.match(/--fill:50%/g) || []).length, 1);
  assert.doesNotMatch(html, /★|<i>/);
  const css = await readFile(new URL("../css/details.css", import.meta.url), "utf8");
  const rule = css.match(/\.season-star \{[^}]*\}/)[0];
  assert.match(rule, /clip-path: polygon/);
  assert.match(rule, /linear-gradient\(to right/);
});
