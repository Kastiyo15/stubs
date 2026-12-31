import test from "node:test";
import assert from "node:assert/strict";
import { completedSeasonProgress, epProgress, fmtSeasons, parseSeasons, resumeIncomplete } from "../js/features/progress.js";
import { loggedFrom } from "../js/core/viewing-context.js";

const tv = (more = {}) => ({ kind: "tv", status: "completed", seasons: "", eps: {}, sn: {}, ...more });
const aired = (e) => ({ e, d: "2020-01-01" });
const future = (e) => ({ e, d: "2999-01-01" });
const catalog = { seasons: [{ n: 1, eps: [aired(1), aired(2)] }, { n: 2, eps: [aired(1), future(2)] }, { n: 3, eps: [future(1)] }] };

test("Completing a show marks all its known regular seasons, without inventing gaps", () => {
  assert.equal(completedSeasonProgress(tv({ ns: 4 })).seasons, "S1–S4");
  assert.equal(completedSeasonProgress(tv({ availableSeasons: [0, 1, 3], ns: 4 })).seasons, "S1, S3");
  assert.equal(completedSeasonProgress(tv({ manualCount: 2 })).seasons, "S1–S2");
  assert.equal(completedSeasonProgress(tv()).seasons, "");
  for (const e of [tv({ status: "watching" }), tv({ status: "caught" }), tv({ wl: true }), tv({ kind: "film" })]) assert.deepEqual(completedSeasonProgress(e), {});
});

test("Known aired episodes count without assigning dates, future-only seasons stay unticked", () => {
  const e = tv({ availableSeasons: [1, 2, 3], eps: { 1: [1] }, epd: { "1.1": "2020-05-01" }, epr: { "1.1": 4 }, sr: { 1: 3 } });
  const original = structuredClone(e);
  const done = { ...e, ...completedSeasonProgress(e, catalog) };
  assert.equal(done.seasons, "S1–S2");
  assert.deepEqual(done.sn, { 1: 2, 2: 1 });
  assert.deepEqual(done.eps, {});
  assert.deepEqual(done.epd, original.epd);
  assert.deepEqual(done.epr, original.epr);
  assert.deepEqual(done.sr, original.sr);
  assert.deepEqual(e, original, "no writes to original entry");
  assert.equal(epProgress(done, catalog).w, 3);
  assert.equal(epProgress(done, { seasons: [{ n: 2, eps: [aired(1), aired(2)] }] }).w, 1, "a future episode is not automatically marked watched");
});

test("Quick logging a completed title saves seasons, whereas just started does not", () => {
  const w = tv({ wl: true, ns: 3, status: "" });
  assert.equal(loggedFrom(w, { status: "completed" }, catalog).seasons, "S1–S2");
  assert.equal(loggedFrom(w, { status: "completed" }).seasons, "S1–S3");
  assert.equal(loggedFrom(w, { status: "watching" }).seasons, "");
  assert.equal(w.seasons, "");
});

test("Removing a tick from a completed show allows edits without re-completing it", () => {
  const e = tv({ sel: parseSeasons("S1–S3"), _completeSeasons: true });
  resumeIncomplete(e);
  e.sel.delete(2);
  assert.equal(e.status, "watching");
  assert.equal(e.ongoing, true);
  assert.equal(e._completeSeasons, false);
  assert.equal(fmtSeasons(e.sel), "S1, S3");
  assert.deepEqual(completedSeasonProgress(e), {});
});

test("The editor updates visible season chips when Completed is clicked and allows correcting a tick", async () => {
  const statuses = ["watching", "completed"].map((status) => ({ dataset: { status }, setAttribute(k, v) { this[k] = v; } }));
  const box = { innerHTML: "", querySelectorAll: () => [], querySelector: () => null }, note = {};
  globalThis.document = { documentElement: { dataset: {}, style: { setProperty() {} } }, querySelector: (s) => s === "#s-chips" ? box : s === "#season-note" ? note : null, querySelectorAll: (s) => s === "[data-status]" ? statuses : [], getElementById: () => null, addEventListener() {} };
  globalThis.window = globalThis;
  globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
  globalThis.addEventListener = () => {};
  globalThis.location = { protocol: "https:", hostname: "test.example" };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const { editor } = await import("../js/core/state.js");
  const { handleEditor } = await import("../js/features/review-editor.js");
  const { completeDraftSeasons } = await import("../js/features/seasons.js");
  editor.draft = tv({ status: "watching", ns: 3, availableSeasons: [1, 2, 3], sel: new Set([1]), epd: { "1.1": "2020-01-01" } });
  handleEditor(statuses[1]);
  assert.equal(statuses[1]["aria-pressed"], "true");
  assert.equal([...box.innerHTML.matchAll(/aria-pressed="true"/g)].length, 3);
  assert.deepEqual(editor.draft.epd, { "1.1": "2020-01-01" });
  completeDraftSeasons(editor.draft, catalog);
  assert.deepEqual([...editor.draft.sel], [1, 2], "metadata arriving before save excludes newly discovered unaired season");
  handleEditor({ dataset: { s: "2" } });
  assert.equal(statuses[0]["aria-pressed"], "true");
  assert.deepEqual([...editor.draft.sel], [1]);
  editor.draft = null;
});
