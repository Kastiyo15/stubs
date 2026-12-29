// FEAT-1C: goals.
import test from "node:test";
import assert from "node:assert/strict";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
const { countGoal, goalOver, goalPace, goalRange, goalTitle, normGoal, normGoals } = await import("../js/core/goals.js");
const { norm } = await import("../js/core/library.js");
const { mergeProfiles } = await import("../js/core/preference-sync.js");
const { isJsonPreference, preferenceProfile } = await import("../js/core/preference-store.js");

const goal = (more) => normGoal({ id: "g", count: "film", target: 100, span: "year", of: "2027", ...more });
const film = (id, watched, more) => norm({ id, title: id, kind: "film", watched, runtime: 120, ...more });
const show = (id, more) => norm({ id, title: id, kind: "tv", status: "watching", ...more });
const count = (more, rows, lengths) => { const g = goal(more); return countGoal(g, goalRange(g, "2027-05-10"), rows, lengths); };

test("Only whole, sensible goals are kept, and the last copy of one wins", () => {
  for (const bad of [null, {}, { id: "a", count: "film", target: 0, span: "year" }, { id: "a", count: "film", target: 5, span: "month", of: "2027" }, { id: "a", count: "film", target: 5, span: "month", of: "2027-13" }, { id: "a", count: "other", target: 5, span: "year" }, { id: "a", count: "franchise" }]) assert.equal(normGoal(bad), null);
  assert.equal(goal({ genre: "<b>" }).genre, "");
  assert.deepEqual(normGoals([goal(), "x", goal({ target: 50 })]).map((g) => g.target), [50]);
  assert.deepEqual(normGoals("nonsense"), []);
});

test("Films count once in the period, or every time when rewatches count", () => {
  const rows = [film("A", "2027-01-01", { tmdb: 1, genres: ["Horror"] }), film("A", "2027-12-31", { id: "A2", tmdb: 1, rewatch: true }), film("B", "2026-12-31", { tmdb: 2 }), film("B", "2027-02-01", { id: "B2", tmdb: 2 }), film("C", "2028-01-01"), film("D", ""), film("E", "", { wl: true }), show("F", { watched: "2027-03-01", status: "completed" })];
  assert.equal(count({}, rows).done, 2);
  assert.equal(count({ again: true }, rows).done, 3);
  assert.equal(count({ genre: "Horror", again: true }, rows).done, 2, "a genre on one viewing covers the title");
  assert.equal(count({ span: "month", of: "2027-02" }, rows).done, 1);
  assert.equal(count({ span: "month", of: "" }, rows).done, 0, "every month means the month it is now");
});

test("Shows count when finished, and episodes by their own dates", () => {
  const eps = { eps: { 1: [1, 2, 3] }, epd: { "1.1": "2026-05-01 2027-05-01", "1.2": "2027-05-02", "1.3": "", "1.4": "2027-05-04" } };
  const rows = [show("S", { ...eps, watched: "2027-05-03", tmdb: 5 }), show("S", { ...eps, id: "S2", tmdb: 5 }), show("T", { status: "completed", watched: "2027-04-01" }), show("U", { status: "completed", watched: "2026-04-01" })];
  assert.equal(count({ count: "tv" }, rows).done, 1);
  assert.equal(count({ count: "episode" }, rows).done, 2, "unticked and undated episodes, and the same day in two entries, add nothing");
  const again = [show("R", { eps: { 1: [1] }, epd: { "1.1": "2027-05-01 2027-05-09" } })];
  assert.equal(count({ count: "episode" }, again).done, 1);
  assert.equal(count({ count: "episode", again: true }, again).done, 2);
});

test("Hours add up films and dated episodes, and say what has no length", () => {
  const rows = [film("A", "2027-01-01"), film("B", "2027-01-02", { runtime: 95 }), film("C", "2027-01-03", { runtime: 0 }), show("S", { eps: { 1: [1, 2] }, epd: { "1.1": "2027-05-01", "1.2": "2027-05-02" } })];
  const list = { seasons: [{ n: 1, eps: [{ e: 1, m: 50 }, { e: 2 }] }] };
  assert.deepEqual(count({ count: "hour" }, rows, () => list), { done: 4.4, unknown: 2 });
  assert.deepEqual(count({ count: "hour" }, rows), { done: 3.5, unknown: 3 });
});

test("Pace follows the days gone, not counting today", () => {
  const pace = (done, now, more) => { const g = goal({ target: 365, ...more }); return goalPace(g, goalRange(g, now), done, now); };
  assert.deepEqual([pace(0, "2027-01-01").behind, pace(0, "2027-01-01").left], [0, 365]);
  assert.equal(pace(10, "2027-01-11").behind + pace(10, "2027-01-11").ahead, 0, "exactly on pace");
  assert.equal(pace(6, "2027-01-11").behind, 4);
  assert.equal(pace(13, "2027-01-11").ahead, 3);
  assert.equal(pace(365, "2027-03-01").state, "reached");
  assert.equal(pace(1, "2028-01-01").state, "ended");
  assert.deepEqual([pace(0, "2026-12-29").state, pace(0, "2026-12-29").starts], ["waiting", 3]);
  assert.equal(pace(0, "2027-12-31").left, 1, "the last day still counts");
  assert.equal(pace(38, "2027-06-03", { target: 100 }).aWeek, 3);
  assert.equal(goalRange(goal({ span: "month", of: "2028-02" }), "2027-01-01").last, "2028-02-29");
  assert.deepEqual([goalOver(goal(), "2027-12-31"), goalOver(goal(), "2028-01-01"), goalOver(goal({ of: "" }), "2028-01-01")], [false, true, false]);
});

test("Titles read naturally", () => {
  assert.equal(goalTitle(goal(), "2026-12-29"), "100 films in 2027");
  assert.equal(goalTitle(goal({ genre: "Horror", target: 1 }), "2027-01-01"), "1 horror film in 2027");
  assert.equal(goalTitle(goal({ count: "episode", target: 30, span: "month", of: "2027-05" }), "2027-01-01"), "30 episodes in May");
  assert.equal(goalTitle(goal({ count: "hour", target: 20, span: "month", of: "", genre: "Drama" }), "2027-01-01"), "20 hours of drama every month");
});

test("Goals follow the account, and two devices adding one each keep both", () => {
  assert.ok(isJsonPreference("goals"));
  disk.set("stubs:goals", JSON.stringify([goal()]));
  assert.equal(preferenceProfile({}).values.goals.length, 1);
  const p = (...ids) => ({ version: 1, settings: {}, values: { goals: ids.map((id) => goal({ id })) } });
  const { remote } = mergeProfiles(p("a", "b"), p("a", "c"), p("a"));
  assert.deepEqual(remote.values.goals.map((g) => g.id).sort(), ["a", "b", "c"]);
  assert.deepEqual(mergeProfiles(p("b"), p("a", "b", "c"), p("a", "b")).remote.values.goals.map((g) => g.id).sort(), ["b", "c"], "a goal deleted here stays deleted");
});
