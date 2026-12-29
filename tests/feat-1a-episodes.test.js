// FEAT-1A: episode lists without an OMDb key, and the dates episodes were watched.
import test from "node:test";
import assert from "node:assert/strict";
import { mock } from "node:test";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
const { canBeWatchedOn, clearSeasonDates, datedInSeason, datesOf, episodeHistory, okDates, setDates } = await import("../js/core/episode-dates.js");
const { episodeHelp, episodesOf, fromTmdb, hasEpisodes, loadEpisodes, markUnaired } = await import("../js/services/episodes.js");
const { airedEp, epProgress } = await import("../js/features/progress.js");
const { norm } = await import("../js/core/library.js");
const { patchEntryDomain } = await import("../js/core/entry-domains.js");
const { mergeAccount } = await import("../js/core/account-merge.js");
const { appState } = await import("../js/core/state.js");
const { plan, trim } = await import("../supabase/functions/stubs-film/index.ts");
const { today } = await import("../js/core/format.js");

const show = (more) => norm({ id: "s", title: "Show", kind: "tv", tmdb: 5, imdb: "tt5", watched: "2026-01-01", status: "watching", ...more });
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });

test("Episode dates are kept tidy and survive a round trip", () => {
  assert.equal(okDates(["2026-02-30", "2026-02-02", "2026-01-01", "2026-02-02"]), "2026-01-01 2026-02-02");
  assert.equal(okDates("nonsense"), "");
  const e = show({ epd: { "1.4": "2026-02-02 2026-01-01", "1.5": "bad", "x": "2026-01-01" } });
  assert.deepEqual(e.epd, { "1.4": "2026-01-01 2026-02-02" });
  assert.deepEqual(norm(JSON.parse(JSON.stringify(e))).epd, e.epd);
  assert.ok(!("epd" in norm({ id: "f", title: "Film", kind: "film", epd: { 1.4: "2026-01-01" } })), "films never have them");
  assert.deepEqual(show().epd, {}, "a show saved before this version has none");
  assert.deepEqual(patchEntryDomain(e, "progress", { ...e, epd: {} }).epd, {}, "saving progress can remove the last date");
  assert.ok(canBeWatchedOn(today()) && !canBeWatchedOn("0002-01-01") && !canBeWatchedOn("2999-01-01"));
});

test("Episode history is newest first and leaves out episodes no longer ticked", () => {
  const e = show({ eps: { 1: [1, 2] }, seasons: "S2", sn: { 2: 3 }, epd: { "1.1": "2026-01-01 2026-03-01", "1.2": "2026-01-02", "1.9": "2026-01-05", "2.3": "2026-02-01", "2.4": "2026-02-02" } });
  assert.deepEqual(episodeHistory(e).map((x) => [x.s, x.n, x.date, x.again]), [[1, 1, "2026-03-01", true], [2, 3, "2026-02-01", false], [1, 2, "2026-01-02", false], [1, 1, "2026-01-01", false]]);
  assert.equal(datedInSeason(e, 1), 3);
  clearSeasonDates(e, 1);
  assert.deepEqual(Object.keys(e.epd), ["2.3", "2.4"]);
  setDates(e, 2, 3, []);
  assert.deepEqual(datesOf(e, 2, 3), []);
});

test("Dates added on two devices are both kept", () => {
  const base = show({ epd: { "1.1": "2026-01-01" }, eps: { 1: [1, 2, 3] } });
  const here = { ...base, u: 5, epd: { ...base.epd, "1.2": "2026-01-02" } }, there = { ...base, u: 6, epd: { ...base.epd, "1.3": "2026-01-03" } };
  const side = (e) => ({ entries: [e], lists: [], tomb: {} });
  const r = mergeAccount(side(here), side(there), side(base));
  assert.equal(r.conflicts.length, 0);
  assert.deepEqual(r.data.entries[0].epd, { "1.1": "2026-01-01", "1.2": "2026-01-02", "1.3": "2026-01-03" });
});

test("An episode TMDB hasn't dated is unaired only when nothing after it has aired", () => {
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const seasons = markUnaired([fromTmdb(1, [{ episode_number: 2, name: "Two", air_date: day(-9), runtime: 41.6 }, { episode_number: 1, name: "One", air_date: null }]),
    fromTmdb(2, [{ episode_number: 1, name: "Soon", air_date: day(9) }, { episode_number: 2, name: "TBA", air_date: "" }])]);
  assert.deepEqual(seasons.map((s) => s.eps.map(airedEp)), [[true, true], [false, false]]);
  assert.equal(seasons[0].eps[1].m, 42);
  const pr = epProgress(show({ eps: { 1: [1] } }), { seasons });
  assert.deepEqual([pr.w, pr.t, pr.next], [1, 2, { s: 1, e: 2, t: "Two" }]);
});

test("Lists come from TMDB without an OMDb key, and refreshing skips finished seasons", async () => {
  const asked = [];
  let count = 1;
  globalThis.fetch = async (url) => {
    const path = new URL(url).pathname.replace("/3", "");
    asked.push(path);
    if (path === "/tv/77") return reply({ id: 77, status: "Returning Series", seasons: [{ season_number: 0, episode_count: 4 }, { season_number: 1, episode_count: 1 }, { season_number: 2, episode_count: count }] });
    return reply({ episodes: Array.from({ length: path.endsWith("/2") ? count : 1 }, (_, i) => ({ episode_number: i + 1, name: "E" + (i + 1), air_date: "2020-01-0" + (i + 1), runtime: 30 })) });
  };
  appState.config = { tmdb: "k", omdb: "" };
  const e = show({ tmdb: 77, imdb: "" });
  assert.equal(episodesOf(e), null);
  const data = await loadEpisodes(e);
  assert.deepEqual(data.seasons.map((s) => [s.n, s.eps.length]), [[1, 1], [2, 1]], "specials are left out");
  assert.equal(episodesOf(e), data);
  assert.equal(asked.length, 3);
  await loadEpisodes(e);
  assert.equal(asked.length, 3, "a recent list isn't loaded again");
  asked.length = 0; count = 2;
  mock.timers.enable({ apis: ["Date"], now: Date.now() + 5 * 864e5 });
  try { assert.equal((await loadEpisodes(e)).seasons[1].eps.length, 2); } finally { mock.timers.reset(); }
  assert.deepEqual(asked, ["/tv/77", "/tv/77/season/2"]);
  assert.equal(episodesOf({ kind: "film", tmdb: 77 }), null, "a film with the same number has no episodes");
});

test("With an OMDb key its list stays in charge, and TMDB only adds lengths", async () => {
  globalThis.fetch = async (url) => {
    const u = new URL(url), path = u.pathname.replace("/3", "");
    if (u.hostname.includes("omdb")) return reply({ Response: "True", totalSeasons: "1", Episodes: [{ Episode: "1", Title: "Pilot", Released: "2020-01-01", imdbRating: "8.1" }] });
    if (path === "/tv/88") return reply({ id: 88, status: "Ended", seasons: [{ season_number: 1, episode_count: 2 }, { season_number: 2, episode_count: 1 }] });
    return reply({ episodes: [{ episode_number: 1, name: "Other name", air_date: "2020-01-01", runtime: 58 }, { episode_number: 2, name: "Extra", air_date: "2020-01-02", runtime: 50 }] });
  };
  appState.config = { tmdb: "k", omdb: "o" };
  const e = show({ tmdb: 88, imdb: "tt88" });
  await loadEpisodes(e);
  await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual(episodesOf(e).seasons, [{ n: 1, eps: [{ e: 1, t: "Pilot", d: "2020-01-01", r: 8.1, m: 58 }] }]);
  assert.equal(episodesOf(e), episodesOf(e), "drawing again doesn't rebuild it");
});

test("Someone who can't look titles up is told what to do, and an old film service says so", async () => {
  appState.config = { tmdb: "", omdb: "" };
  assert.match(episodeHelp(show()), /Settings to load episodes/);
  assert.match(episodeHelp(show({ tmdb: 0 })), /search results/);
  assert.ok(hasEpisodes(show({ tmdb: 0 })) && !hasEpisodes(show({ tmdb: 0, imdb: "" })));
  await assert.rejects(loadEpisodes(show({ tmdb: 99 })), /Settings/);
  appState.config = { tmdb: "k", omdb: "" };
  globalThis.fetch = async (url) => String(url).includes("/season/") ? reply({}, 400) : reply({ seasons: [{ season_number: 1, episode_count: 3 }] });
  await assert.rejects(loadEpisodes(show({ tmdb: 99 })), /needs updating/);
  assert.equal(episodesOf(show({ tmdb: 99 })), null, "half a list is never kept");
});

test("The film service allows one season at a time and sends back only what Stubs shows", () => {
  assert.equal(plan("/tv/5/season/12", {}).request, "/tv/5/season/12");
  for (const path of ["/tv/5/season/0", "/tv/5/season/61", "/movie/5/season/1", "/tv/5/season/1/episode/1", "/tv/5/season/1x"]) assert.equal(plan(path, {}), null, path);
  assert.equal(plan("/tv/5/season/1", { append_to_response: "credits" }), null);
  assert.deepEqual(trim("/tv/5/season/1", { season_number: 1, overview: "x", episodes: [{ episode_number: 1, name: "A", air_date: "2020-01-01", runtime: 40, crew: [{}], guest_stars: [{}], still_path: "/x.jpg" }] }),
    { season_number: 1, episodes: [{ episode_number: 1, name: "A", air_date: "2020-01-01", runtime: 40 }] });
});
