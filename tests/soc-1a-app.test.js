// SOC-1A: the app's side of profiles and private viewings.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { A } from "./support/database.js";
import { Device } from "./support/device.js";

globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = globalThis;
globalThis.localStorage = { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} };
const { norm } = await import("../js/core/library.js");
const { mergeAccount } = await import("../js/core/account-merge.js");
const { cleanUsername, okUsername, pickable, safePhoto, shareable, suggestUsername, levelOf } = await import("../js/core/profile.js");
const { profileProblem } = await import("../js/services/profile.js");
const { profileOverview, reviewsTab, watchlistTab, listLinks, diaryRows, statStrip, personTabBar, personTabs } = await import("../js/components/profile-page.js");
const pages = (v, s, opts) => [profileOverview(v, s, opts), reviewsTab(opts.reviews ?? v.activity, opts), watchlistTab(v, opts), listLinks(v.lists, opts.listHref), diaryRows(v.activity, {}, opts), statStrip(v, s, null), personTabBar(personTabs(v, s, true), "profile", v.name)].join("");
const film = (id, title, more) => ({ id, title, kind: "film", year: 1995, u: 1, added: 1, ...more });
const entries = [
  film("1", "Heat", { tmdb: 949, watched: "2026-05-01", rating: 4.5, review: "REVIEW-SHARED", po: "/heat.jpg", note: "SECRET-NOTE", tags: ["SECRET-TAG"], gp: { theme: "SECRET-REFLECTION" }, scores: { Story: 5 }, imdb: "tt0113277", custom: "SECRET-UNKNOWN" }),
  film("2", "Casino", { tmdb: 524, watched: "2020-01-01", rating: 4, review: "REVIEW-OLD" }),
  film("3", "Hidden", { tmdb: 77, watched: "2026-06-01", rating: 1, review: "SECRET-PRIVATE", priv: true }),
  film("4", "Undated", { watched: "", rating: 3 }),
  film("5", "Ronin", { tmdb: 8195, wl: true, note: "SECRET-WISH" }),
  film("6", "Surprise", { wl: true, priv: true }),
];

test("Private marks survive tidying, and doubt keeps a viewing private", () => {
  assert.equal("priv" in norm({ id: "1", title: "Heat" }), false);
  assert.deepEqual([norm({ id: "1", title: "Heat", priv: true }).priv, norm({ id: "1", title: "Heat", priv: false }).priv, "priv" in norm({ id: "1", title: "Heat", priv: "x" })], [true, false, false]);
  const e = (more) => ({ id: "1", title: "Heat", kind: "film", u: 1, ...more }), store = (r) => ({ entries: [r], lists: [], tomb: {} });
  const merge = (base, a, b) => { const r = mergeAccount(store(a), store(b), base && store(base)); return [r.data.entries[0].priv, r.conflicts.length]; };
  assert.deepEqual(merge(e(), e({ priv: true, u: 2 }), e({ rating: 4, u: 3 })), [true, 0]);
  assert.deepEqual(merge(e(), e({ rating: 4, u: 2 }), e({ priv: true, u: 3 })), [true, 0]);
  assert.deepEqual(merge(e({ priv: true }), e({ priv: false, u: 2 }), e({ priv: true, rating: 2, u: 3 })), [false, 0]);
  assert.deepEqual(merge(null, e({ priv: true, u: 2 }), e({ priv: false, u: 3 })), [true, 0]);
  assert.deepEqual(merge(null, e({ priv: false, u: 2 }), e({ priv: true, u: 3 })), [true, 0]);
});

test("Saving without the private field keeps it, and only an explicit choice clears it", async () => {
  const d = new Device(null, A), read = () => d.store.entries[0].priv;
  d.app.saveEntry({ id: "1", title: "Heat", kind: "film", priv: true }, true);
  d.app.saveEntry({ id: "1", title: "Heat (edited)", kind: "film" }, true);
  assert.equal(read(), true);
  d.app.saveEntry({ id: "1", title: "Heat", kind: "film", priv: false }, true);
  assert.equal(read(), false);
});

test("Profile rules match the database's", () => {
  assert.deepEqual([cleanUsername(" @Max_B "), okUsername("max_b"), okUsername("ab"), okUsername("a-b-c"), suggestUsername("Zoë O'Neil!")], ["max_b", true, false, false, "zoe_o_neil"]);
  assert.deepEqual([levelOf({ activity: "friends" }, "activity"), levelOf({}, "activity"), levelOf({ activity: "constructor" }, "activity"), levelOf(null, "x")], ["friends", "me", "me", "me"]);
  assert.equal(safePhoto("data:image/jpeg;base64,AAAA"), "data:image/jpeg;base64,AAAA");
  for (const bad of ["https://x.example/a.jpg", 'data:image/jpeg;base64,AA" onerror="x', "data:text/html;base64,AAAA", null, {}]) assert.equal(safePhoto(bad), "");
  const rows = entries.map(norm);
  assert.deepEqual(pickable(rows).map((t) => t.title), ["Heat", "Casino"]);
  assert.deepEqual([shareable(rows), shareable(rows, "2026-01-01")], [{ ratings: 3, reviews: 2 }, { ratings: 1, reviews: 1 }]);
  assert.match(profileProblem({ code: "PGRST202" }, 404), /SOC-1A SQL/);
  assert.match(profileProblem({ code: "PGRST202" }, 404, "SOC-1B"), /Friends.*SOC-1B SQL/);
  for (const m of ["needs_profile", "person_missing", "request_gone", "too_many_people", "slow_down_search", "slow_down_ask"]) assert.doesNotMatch(profileProblem({ message: "stubs_" + m }, 400), /stubs_|couldn’t complete/i);
  assert.match(profileProblem({ message: "stubs_username_taken" }, 409), /taken/);
  assert.match(profileProblem({}, 0), /connection/);
});

test("Text in a profile can't become code", () => {
  const x = '"><img src=x onerror=alert(1)>', title = { title: x, kind: "film", year: x, po: x, watched: x, rating: x, review: x };
  const v = { name: x, username: x, bio: x, photo: x, favourites: [title], activity: [title], watched: x, rated: x, average: x, reviewed: 1, watchlist: [title], saved: 1, lists: [{ id: x, name: x, desc: x, count: x, items: [title] }] };
  const odd = { months: x, ratings: [x], genres: [x, { name: x, n: 3 }], loved: [title], years: x, dated: x };
  for (const s of [null, odd]) for (const opts of [{}, { fixed: true }, { open: true, more: true, reviews: [title], listHref: (id) => id }]) assert.doesNotMatch(pages(v, s, opts), /<img src=x|" onerror/);
  for (const strange of [{}, { name: 1, activity: "x", lists: {}, watchlist: null, favourites: 3 }, { activity: [{}], lists: [{}] }]) for (const s of [null, {}, odd]) assert.equal(typeof pages(strange, s, {}), "string");
});

test("The privacy page describes profiles", async () => {
  const text = await readFile(new URL("../js/components/privacy-text.js", import.meta.url), "utf8");
  assert.match(text, /unless you create a profile/);
  assert.match(text, /never shared/);
});
