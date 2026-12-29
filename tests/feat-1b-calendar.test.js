// FEAT-1B: the release calendar.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
const { filmDates, followed, groupEvents, openSeasons, plusDays, releaseEvents, showSeasons } = await import("../js/core/releases.js");
const { buildLibraryDomains } = await import("../js/core/library-domains.js");
const { norm } = await import("../js/core/library.js");
const { appState } = await import("../js/core/state.js");
const { today } = await import("../js/core/format.js");
const { parseRoute, routeHash } = await import("../js/core/routes.js");
const { checkReleases, keptDates, needsCheck } = await import("../js/services/releases.js");
const { plan } = await import("../supabase/functions/stubs-film/index.ts");

const entry = (id, more) => norm({ id, title: id, kind: "film", tmdb: 1, ...more });
const out = (country, ...rows) => ({ iso_3166_1: country, release_dates: rows.map(([type, date]) => ({ type, release_date: date + "T00:00:00.000Z" })) });

test("Only titles that could have dates ahead are checked", () => {
  const rows = [entry("new", { wl: true, tmdb: 1, year: 2027 }), entry("undated", { wl: true, tmdb: 2 }), entry("old", { wl: true, tmdb: 3, year: 1995 }), entry("unlinked", { wl: true, tmdb: 0, year: 2027 }),
    entry("seen", { tmdb: 4, year: 2027, watched: "2026-01-01" }), entry("queued show", { wl: true, kind: "tv", tmdb: 5, year: 1999 }), entry("watching", { kind: "tv", tmdb: 6, status: "watching", watched: "2026-01-01" }),
    entry("caught", { kind: "tv", tmdb: 7, status: "caught", watched: "2026-01-01" }), entry("dropped", { kind: "tv", tmdb: 8, status: "dropped", watched: "2026-01-01" })];
  assert.deepEqual(followed(buildLibraryDomains(rows), 2027).map((x) => [x.e.id, x.episodes]), [["new", false], ["undated", false], ["queued show", false], ["watching", true], ["caught", true]]);
});

test("Film dates are for the chosen country, with cinema and digital kept apart", () => {
  const data = { release_date: "2027-01-01", release_dates: { results: [out("US", [3, "2027-01-02"]), out("GB", [1, "2026-12-01"], [4, "2027-03-01"], [3, "2027-01-08"], [3, "2027-01-20"], [2, "2027-01-05"], [5, "2027-05-01"])] } };
  assert.deepEqual(filmDates(data, "GB"), { cinema: "2027-01-08", digital: "2027-03-01", television: "", any: "" });
  assert.deepEqual(filmDates(data, "FR"), { cinema: "", digital: "", television: "", any: "2027-01-01" }, "no local date falls back to the film's own");
  assert.deepEqual(filmDates({}, "GB"), { cinema: "", digital: "", television: "", any: "" });
});

test("Only seasons that could still have episodes coming are loaded", () => {
  const s = (season_number, air_date, episode_count = 8) => ({ season_number, air_date, episode_count });
  assert.deepEqual(openSeasons({ seasons: [s(0, "2026-12-01"), s(1, "2024-01-01"), s(2, "2026-12-01"), s(3, "2027-06-01"), s(4, null)] }, "2026-12-29"), [2, 3]);
  assert.deepEqual(openSeasons({ seasons: [s(1, "2020-01-01")] }, "2026-12-29"), [], "a show that stopped years ago needs no episode lookups");
  assert.deepEqual(showSeasons({ seasons: [s(2, "2027-06-01"), s(1, "2024-01-01"), s(3, null)] }), [[1, "2024-01-01"], [2, "2027-06-01"]]);
});

test("Events group same-day episodes and don't repeat a season that has them", () => {
  const show = entry("show", { kind: "tv", tmdb: 6, status: "watching" }), film = entry("film", { wl: true }), later = entry("later", { kind: "tv", wl: true, tmdb: 9 });
  const kept = { show: { seasons: [[2, "2027-01-08"], [3, "2027-09-01"]], episodes: [[2, 1, "2027-01-08", "One"], [2, 2, "2027-01-08", "Two"], [2, 3, "2027-01-15", "Three"], [1, 9, "2026-01-01", "Old"]] },
    film: { film: { cinema: "2027-01-08", digital: "2027-03-01" } }, later: { seasons: [[1, "2027-02-01"]] } };
  const events = releaseEvents([{ e: show, episodes: true }, { e: film }, { e: later }], (e) => kept[e.id], "2026-12-01");
  assert.deepEqual(events.map((x) => [x.date, x.id, x.what, x.name]), [["2027-01-08", "film", "In cinemas", ""], ["2027-01-08", "show", "S2 E1–E2", ""], ["2027-01-15", "show", "S2 E3", "Three"],
    ["2027-02-01", "later", "Series starts", ""], ["2027-03-01", "film", "Digital release", ""], ["2027-09-01", "show", "Season 3 starts", ""]]);
  // 6 January 2027 is a Wednesday.
  assert.deepEqual(groupEvents(events, "2027-01-06").map(([k, v]) => [k, v.length]), [["week", 2], ["next", 1], ["2027-02", 1], ["2027-03", 1], ["2027-09", 1]]);
  assert.equal(groupEvents(events, "2027-01-08")[0][0], "today");
  assert.equal(plusDays("2026-12-31", 1), "2027-01-01");
});

test("Dates are looked up once, kept for the day and looked up again for another country", async () => {
  appState.config = { tmdb: "k", omdb: "", region: "GB" };
  const asked = [], soon = plusDays(today(), 5);
  globalThis.fetch = async (url) => {
    const u = new URL(url), path = u.pathname.replace("/3", "");
    asked.push(path);
    const params = Object.fromEntries([...u.searchParams].filter(([k]) => k !== "api_key"));
    assert.ok(plan(path, params), "the shared film service allows " + path);
    const body = path === "/movie/1" ? { release_dates: { results: [out("GB", [3, soon])] } } : path === "/tv/6" ? { seasons: [{ season_number: 1, episode_count: 2, air_date: plusDays(today(), -2) }] }
      : path === "/tv/6/season/1" ? { episodes: [{ episode_number: 1, name: "A", air_date: plusDays(today(), -2) }, { episode_number: 2, name: "B", air_date: soon }] } : null;
    return new Response(JSON.stringify(body || {}), { status: body ? 200 : 404 });
  };
  const titles = [{ e: entry("film", { wl: true }), episodes: false }, { e: entry("show", { kind: "tv", tmdb: 6, status: "watching" }), episodes: true }, { e: entry("gone", { wl: true, tmdb: 99 }), episodes: false }];
  assert.deepEqual(await checkReleases(titles), { checked: 3, failed: 0, error: "" });
  assert.deepEqual(asked, ["/movie/1", "/tv/6", "/tv/6/season/1", "/movie/99"]);
  assert.ok(releaseEvents(titles, keptDates, today()).length === 2);
  assert.equal((await checkReleases(titles)).checked, 0, "nothing is asked twice in a day");
  assert.ok(disk.has("stubs:air:movie:1"), "kept on the device for offline use");
  appState.config.region = "US";
  assert.equal(keptDates(titles[0].e), null);
  assert.ok(needsCheck(titles[0]) && !needsCheck(titles[1]));
  // A connection that keeps failing stops the run instead of trying every title.
  globalThis.fetch = async () => { throw new Error("offline"); };
  const many = Array.from({ length: 9 }, (_, i) => ({ e: entry("m" + i, { wl: true, tmdb: 200 + i }), episodes: false }));
  const r = await checkReleases(many);
  assert.ok(r.error && r.failed === 3 && r.checked <= 3);
});

test("The page has an address, a menu entry and a place on the page", async () => {
  assert.deepEqual(parseRoute("#/calendar"), { view: "calendar" });
  assert.equal(routeHash("calendar"), "#/calendar");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  for (const part of ['id="v-calendar"', '<section id="calendar" hidden>', "css/calendar.css"]) assert.ok(html.includes(part), part);
});
