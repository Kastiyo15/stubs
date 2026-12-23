import test from "node:test";
import assert from "node:assert/strict";
import { normList } from "../js/core/lists.js";
import {
  matchingRows, ruleSummary, ruleIcon, listArtwork, matchesSearch, compareLists, copyName,
} from "../js/core/smart-list-model.js";

const entry = (id, extra = {}) => ({
  id, title: id, kind: "film", year: 2025, watched: "2026-12-20", rating: 4.5,
  runtime: 85, genres: ["Sci-Fi"], tags: ["Comfort"], fav: true, wl: false, ...extra,
});
const entries = [
  entry("a", { tmdb: 1, po: "/a.jpg", bd: "/a-b.jpg" }),
  entry("a-rewatch", { tmdb: 1, po: "/a.jpg", watched: "2025-01-01" }),
  entry("b", { tmdb: 2, po: "/b.jpg", wl: true, rating: 0, fav: false }),
  entry("c", { runtime: 0, rating: 3, fav: false }),
  entry("d", { kind: "tv", year: 2020, genres: ["Drama"], tags: [] }),
];

test("Existing Smart List rules preserve AND matching and watchlist/diary sources", () => {
  assert.deepEqual(matchingRows({ source: "diary", kind: "film", genre: "Sci-Fi", tag: "Comfort",
    rating: "4.5", length: "90", fav: "yes", year: "2025" }, entries).map(e => e.id), ["a", "a-rewatch"]);
  assert.deepEqual(matchingRows({ source: "watch", length: "90" }, entries).map(e => e.id), ["b"]);
  assert.equal(matchingRows({ length: "90" }, entries).some(e => e.id === "c"), false);
  assert.equal(entries[1].id, "a-rewatch"); // Input is not mutated by sort.
});

test("Artwork does not duplicate rewatched titles and uses backdrop for single match", () => {
  assert.deepEqual(listArtwork(entries), [
    { path: "/a.jpg", backdrop: false }, { path: "/b.jpg", backdrop: false },
  ]);
  assert.deepEqual(listArtwork(entries.slice(0, 2)), [{ path: "/a-b.jpg", backdrop: true }]);
  assert.deepEqual(listArtwork([entries[3]]), []);
  assert.deepEqual(listArtwork([entry("x", { bd: "/x.jpg" })]), [{ path: "/x.jpg", backdrop: true }]);
});

test("Rule summaries describe active rules and are searchable", () => {
  const l = { name: "Short evening picks", rule: { source: "watch", length: 90, tag: "Comfort" } };
  assert.equal(ruleSummary(l.rule), "Watchlist · Tag: Comfort · Up to 90 min");
  assert.equal(ruleSummary({}), "All diary and watchlist entries");
  assert.equal(ruleIcon(l.rule), "clock");
  assert.ok(matchesSearch(l, entries, "comfort"));
  assert.ok(matchesSearch(l, entries, "short evening"));
  assert.ok(matchesSearch(l, entries, "a-rewatch"));
  assert.equal(matchesSearch(l, entries, "missing"), false);
});

test("Pinned Smart Lists sort first; remaining lists honor sort choice", () => {
  const rows = [
    { l: { name: "A", u: 3 }, size: 9, progress: 20 },
    { l: { name: "B", u: 1 }, size: 2, progress: 100 },
    { l: { name: "Z", u: 2, pinned: true }, size: 0, progress: 0 },
  ];
  assert.deepEqual([...rows].sort((a,b) => compareLists(a,b,"name")).map(r => r.l.name), ["Z","A","B"]);
  assert.deepEqual([...rows].sort((a,b) => compareLists(a,b,"size")).map(r => r.l.name), ["Z","A","B"]);
  assert.deepEqual([...rows].sort((a,b) => compareLists(a,b,"progress")).map(r => r.l.name), ["Z","B","A"]);
  assert.deepEqual([...rows].sort((a,b) => compareLists(a,b,"recent")).map(r => r.l.name), ["Z","A","B"]);
});

test("Pin survives normalization for both Smart and Custom Lists", () => {
  const l = { id: "s", name: "Smart", rule: { year: "1970" }, pinned: true };
  const normalized = normList(l);
  assert.equal(normalized.pinned, true);
  assert.deepEqual(normalized.rule, l.rule);
  assert.equal(Object.hasOwn(normList({ ...l, pinned: false }), "pinned"), false);
  assert.equal(normList({ id: "c", name: "Custom", pinned: true }).pinned, true);
  assert.equal(Object.hasOwn(normList({ id: "c", name: "Custom" }), "rule"), false);
});

test("Duplicate names are unique, case insensitive and bounded to 80 characters", () => {
  assert.equal(copyName("Favorites", [{ name: "favorites (COPY)" }]), "Favorites (copy 2)");
  assert.equal(copyName("x".repeat(80), []).length, 80);
});

test("Smart titles deduplicate repeat viewings and count the complete diary history", async () => {
  const { smartIndex, smartTitles } = await import("../js/core/smart-list-model.js");
  const data = [
    entry("new", { title: "Same Film", tmdb: 100, watched: "2026-12-20", rating: 5, fav: true }),
    entry("old", { title: "Same Film", tmdb: 100, watched: "2022-04-05", rating: 3, fav: false }),
    entry("legacy", { title: "Same Film", tmdb: 0, watched: "", fav: false }),
    entry("wl", { title: "Same Film", tmdb: 100, wl: true, watched: "", rating: 0, fav: false }),
  ];
  const before = structuredClone(data);
  const rows = smartTitles({ fav: "yes" }, smartIndex(data));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "new");
  assert.equal(rows[0].views, 3);
  assert.equal(rows[0].firstSeen, "2022-04-05");
  assert.equal(rows[0].rating, 5);
  assert.equal(rows[0].seen, true);
  const wl = smartTitles({ source: "watch" }, smartIndex(data));
  assert.equal(wl.length, 1);
  assert.equal(wl[0].id, "wl"); // Actions still point at a matching watchlist record.
  assert.equal(wl[0].views, 3);
  assert.equal(wl[0].rating, 0); // A watchlist card opens the watchlist record, not an older diary rating.
  assert.deepEqual(data, before);
});

test("Deduplication does not accidentally combine different titles or separate rule matches", async () => {
  const { smartIndex, smartTitles } = await import("../js/core/smart-list-model.js");
  const data = [
    entry("a", { title: "Same", tmdb: 1, rating: 5, genres: ["Drama"], year: 2020 }),
    entry("b", { title: "Same", tmdb: 1, rating: 2, genres: ["Sci-Fi"], year: 2020 }),
    entry("remake", { title: "Same", tmdb: 2, year: 2025, rating: 5, genres: ["Sci-Fi"] }),
    entry("show", { title: "Same", kind: "tv", tmdb: 1, rating: 5, genres: ["Sci-Fi"], year: 2020 }),
    entry("no-id", { title: "Separate", tmdb: 0, year: 2000 }),
    entry("no-id-remake", { title: "Separate", tmdb: 0, year: 2010 }),
  ];
  const index = smartIndex(data);
  assert.equal(smartTitles({}, index).length, 5);
  const results = smartTitles({ genre: "Sci-Fi", rating: "4.5" }, index);
  assert.equal(results.some((e) => e.id === "a" || e.id === "b"), false);
  assert.ok(results.some((e) => e.id === "remake"));
  assert.ok(results.some((e) => e.id === "show"));
});

test("Viewing statistics use recorded data only and filters/sorts operate on titles", async () => {
  const { smartIndex, smartTitles, filterSmartTitles } = await import("../js/core/smart-list-model.js");
  const data = [
    entry("unwatched", { wl: true, watched: "", rating: 0, runtime: 60 }),
    entry("undated", { watched: "", rating: 3, runtime: 0 }),
    entry("first", { watched: "2024-01-01", rating: 4, runtime: 120 }),
    entry("first-again", { title: "first", watched: "2025-01-01", rating: 5, runtime: 120 }),
  ];
  const rows = smartTitles({}, smartIndex(data));
  const undated = rows.find((e) => e.id === "undated");
  assert.equal(undated.seen, true);
  assert.equal(undated.firstSeen, "");
  assert.equal(rows.find((e) => e.id === "unwatched").views, 0);
  assert.deepEqual(filterSmartTitles(rows, "", "unwatched", "title").map(e => e.id), ["unwatched"]);
  assert.equal(filterSmartTitles(rows, "", "watched", "views")[0].views, 2);
  assert.equal(filterSmartTitles(rows, "", "all", "runtime").at(-1).id, "undated");
  assert.equal(filterSmartTitles(rows, "", "all", "first")[0].firstSeen, "2024-01-01");
  assert.equal(filterSmartTitles(rows, "comfort", "all", "title").length, 3);
});

test("Dynamic rule builder restores active filters and supports legacy values", async () => {
  const { ruleFields, activeRules, buildRule, completeRule } = await import("../js/core/smart-rule-builder.js");
  const saved = { kind: "film", rating: 2.5, length: "100", genre: "Missing", year: "1970", fav: "", future: "keep" };
  const fields = ruleFields(entries, saved);
  const rows = activeRules(fields, saved);
  assert.equal(rows.length, 5);
  assert.ok(rows.every((r) => completeRule(fields, r)));
  const rule = buildRule(fields, rows, saved);
  assert.equal(rule.rating, "2.5");
  assert.equal(rule.length, "100");
  assert.equal(rule.genre, "Missing");
  assert.equal(rule.year, "1970");
  assert.equal(rule.future, "keep");
  assert.equal(buildRule(fields, rows.filter((r) => r.field !== "genre"), saved).genre, "");
  assert.equal(saved.genre, "Missing");
});

test("Dynamic rules prevent duplicate categories and incomplete rows do not affect previews", async () => {
  const { ruleFields, availableFields, completeRule, buildRule } = await import("../js/core/smart-rule-builder.js");
  const { smartIndex, smartTitles } = await import("../js/core/smart-list-model.js");
  const fields = ruleFields(entries);
  const selected = { field: "fav", value: "yes" }, pending = { field: "kind", value: "" };
  const rows = [selected, pending];
  assert.ok(!availableFields(fields, rows, pending).includes("fav"));
  assert.ok(availableFields(fields, rows, pending).includes("kind"));
  assert.equal(completeRule(fields, pending), false);
  assert.ok(!availableFields(ruleFields([]), []).includes("genre"));
  assert.ok(availableFields(ruleFields([], { genre: "Saved" }), []).includes("genre"));
  assert.equal(smartTitles(buildRule(fields, rows), smartIndex(entries)).length, 2);
  pending.value = "film";
  assert.equal(smartTitles(buildRule(fields, rows), smartIndex(entries)).length, 1);
});

test("Custom titles retain order, rank, missing titles and history without changing membership", async () => {
  const { smartIndex, customTitles, filterSmartTitles } = await import("../js/core/smart-list-model.js");
  const data = [
    entry("new", { title: "Arrival", tmdb: 1, watched: "2026-12-20", rating: 5, po: "/arrival.jpg" }),
    entry("old", { title: "Arrival", tmdb: 1, watched: "2020-01-01", rating: 3 }),
    entry("watch", { title: "Severance", kind: "tv", tmdb: 2, wl: true, watched: "", rating: 0 }),
  ];
  const list = { ranked: true, items: [
    { title: "Unlogged", kind: "film", year: 2000, tmdb: 3, po: "" },
    { title: "Arrival", kind: "film", year: 2025, tmdb: 0, po: "" },
    { title: "Severance", kind: "tv", year: 2025, tmdb: 2, po: "" },
    { title: "Arrival", kind: "film", year: 2025, tmdb: 1, po: "" },
  ] };
  const before = structuredClone(list);
  const rows = customTitles(list, smartIndex(data, list.items));
  assert.deepEqual(rows.map(e => [e.title, e.id, e.rank, e.views]), [
    ["Unlogged", "", 1, 0], ["Arrival", "new", 2, 2], ["Severance", "watch", 3, 0], ["Arrival", "new", 4, 2],
  ]);
  assert.equal(rows[1].firstSeen, "2020-01-01");
  assert.equal(rows[1].po, "/arrival.jpg");
  assert.equal(new Set(rows.map(e => e.key)).size, rows.length);
  assert.deepEqual(filterSmartTitles(rows, "", "all", "manual").map(e => e.rank), [1,2,3,4]);
  assert.deepEqual(filterSmartTitles(rows, "", "watched", "manual").map(e => e.rank), [2,4]);
  assert.deepEqual(list, before);
});

test("Additional rules distinguish entry filters from lifetime history", async () => {
  const { smartIndex, smartTitles, ruleSummary } = await import("../js/core/smart-list-model.js");
  const data = [
    entry("new", { title: "Film", tmdb: 1, year: 1998, liked: false, watched: "2026-03-01" }),
    entry("old", { title: "Film", tmdb: 1, year: 1998, liked: true, watched: "2024-03-01" }),
    entry("wl", { title: "Film", tmdb: 1, year: 1998, wl: true, watched: "", rating: 0 }),
    entry("unseen", { title: "Unseen", tmdb: 2, wl: true, watched: "", rating: 0 }),
    entry("tv", { title: "TV", tmdb: 3, kind: "tv", status: "watching", watched: "2026-05-01" }),
    entry("tv-old", { title: "TV", tmdb: 3, kind: "tv", status: "hold", watched: "2025-05-01" }),
  ];
  const index = smartIndex(data);
  const ids = (rule) => smartTitles(rule, index).map(e => e.id);
  assert.deepEqual(ids({ source: "watch", seen: "no" }), ["unseen"]);
  assert.deepEqual(ids({ source: "watch", seen: "yes", viewCount: "2" }), ["wl"]);
  assert.deepEqual(ids({ liked: "yes", decade: "1990", watchedYear: "2024" }), ["old"]);
  assert.deepEqual(ids({ liked: "yes", watchedYear: "2026" }), []);
  assert.deepEqual(ids({ tvStatus: "watching" }), ["tv"]);
  assert.deepEqual(ids({ tvStatus: "hold" }), []);
  assert.match(ruleSummary({ decade: "1990", viewCount: "2" }), /1990s releases.*2\+ diary logs/);
});

test("Each template can populate the dynamic editor even with an empty library", async () => {
  const { smartTemplates, ruleFields, activeRules, completeRule, buildRule } = await import("../js/core/smart-rule-builder.js");
  const fields = ruleFields([]);
  for (const template of smartTemplates()) {
    const rows = activeRules(fields, template.rule);
    assert.equal(rows.length, Object.keys(template.rule).length);
    assert.ok(rows.every(r => completeRule(fields, r)), template.name);
    const saved = buildRule(fields, rows);
    for (const [key, value] of Object.entries(template.rule)) assert.equal(saved[key], value);
  }
});
