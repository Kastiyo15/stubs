// CLD-3C: shared film lookups. The shipped Edge Function runs here against the
// shipped SQL on PGlite, with imitation sign-ins and an imitation TMDB.
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { A, B, cld3c, open } from "./support/database.js";
import { handle, plan, trim } from "../supabase/functions/stubs-film/index.ts";
import { KEEP_DETAILS, dropOldDetails } from "../js/core/cached-details.js";
import { creditsFor } from "../js/core/credits.js";
import { locationFromResult } from "../js/core/title-location.js";
import { personFilmography } from "../js/core/person-filmography.js";
import { fromResult } from "../js/core/title-candidates.js";
import { seasonInfo } from "../js/core/season-data.js";
import { appState } from "../js/core/state.js";
import { PER_DAY, RENEW_AFTER, dueTitles, renewed } from "../js/core/renewal.js";
import { normalizeCollection } from "../js/core/collection-model.js";

const file = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const KEY = "0123456789abcdef0123456789abcdef", SECRET = "sb_secret_for_this_test_only";
const token = { a: "token.for.person-a.0123456789", b: "token.for.person-b.0123456789" }, owner = { [token.a]: A, [token.b]: B };

async function service({ env = {}, answer = () => ({ page: 1, results: [{ id: 949, title: "Heat" }] }), status = 200 } = {}) {
  const db = await open(cld3c), sent = [];
  const values = { TMDB_KEY: KEY, SUPABASE_URL: "https://project.supabase.co", SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }), ...env };
  const json = (body, code = 200) => new Response(JSON.stringify(body), { status: code });
  const get = async (url, options = {}) => {
    url = new URL(url);
    if (url.hostname === "api.themoviedb.org") {
      sent.push(url);
      const reply = typeof status === "function" ? status(url) : status;
      if (reply instanceof Error) throw reply;
      return reply === 200 ? json(answer(url)) : json({ status_message: "Invalid API key " + KEY }, reply);
    }
    // PostgREST: works out who is calling from the headers, then runs the function.
    const name = url.pathname.split("/").pop(), body = JSON.parse(options.body), h = options.headers;
    const bearer = (h.Authorization || "").replace("Bearer ", "");
    const role = h.apikey === SECRET ? "service_role" : owner[bearer] ? "authenticated" : bearer ? null : "anon";
    if (!role) return json({ code: "PGRST301" }, 401);
    try {
      const rows = await db.transaction(async (tx) => {
        await tx.exec(`set local role ${role}; select set_config('request.jwt.claim.sub', '${owner[bearer] || ""}', true)`);
        return name === "stubs_film_ask" ? (await tx.query("select public.stubs_film_ask($1) r", [body.p_request])).rows
          : (await tx.query("select public.stubs_film_store($1, $2::jsonb, $3)", [body.p_request, JSON.stringify(body.p_answer), body.p_seconds])).rows;
      });
      return json(rows[0].r ?? null);
    } catch (e) { return json({ code: e.code }, e.code === "42501" ? 403 : e.code === "42883" ? 404 : 500); }
  };
  const ask = async (path, params, who = "a", headers) => {
    const r = await handle(new Request("https://project.supabase.co/functions/v1/stubs-film", { method: "POST", body: JSON.stringify({ path, params }),
      headers: headers || { authorization: "Bearer " + token[who], apikey: "sb_publishable_x" } }), { env: (k) => values[k], fetch: get });
    const text = await r.text();
    assert.ok(!text.includes(KEY) && !text.includes(SECRET), "no reply contains a key");
    return { status: r.status, body: JSON.parse(text) };
  };
  return { db, ask, sent, values };
}
const rows = async (db, q) => (await db.query(q)).rows;

/* ---------- who may look things up ---------- */
test("A signed-in person without a key gets results, and the answer is shared", async () => {
  const { ask, sent, db } = await service();
  const first = await ask("/search/multi", { query: "Heat", include_adult: false });
  assert.equal(first.status, 200);
  assert.equal(first.body.results[0].title, "Heat");
  assert.equal(sent[0].searchParams.get("api_key"), KEY);
  assert.equal(sent[0].searchParams.get("include_adult"), "false");
  assert.deepEqual((await ask("/search/multi", { query: " heat " }, "b")).body, first.body);
  assert.equal(sent.length, 1, "the second person was answered from the database");
  const [kept] = await rows(db, "select * from stubs_film_answers");
  assert.deepEqual(Object.keys(kept).sort(), ["answer", "expires_at", "fetched_at", "request"]);
  assert.ok(!JSON.stringify(kept).includes(A) && !JSON.stringify(kept).includes(KEY));
});
test("Anyone who isn't signed in is refused before TMDB is contacted", async () => {
  const { ask, sent, db } = await service();
  for (const headers of [{}, { apikey: "sb_publishable_x" }, { authorization: "Bearer " + token.a }, { authorization: "Bearer sb_publishable_x_long_enough", apikey: "sb_publishable_x" },
    { authorization: "Bearer made.up.token-0123456789", apikey: "sb_publishable_x" }, { authorization: "Basic abc", apikey: "x" }])
    assert.deepEqual(await ask("/movie/949", {}, "", headers), { status: 401, body: { error: "signin" } });
  assert.equal(sent.length, 0);
  // A session can outlive its account by up to an hour.
  await db.exec(`delete from auth.users where id = '${A}'`);
  assert.equal((await ask("/movie/949", {})).status, 401);
  assert.equal(sent.length, 0);
});
test("App users can't read, change or plant answers, limits or usage", async () => {
  const { db } = await service();
  for (const role of ["anon", "authenticated"]) for (const statement of [
    ...["stubs_film_answers", "stubs_film_settings", "stubs_film_usage"].flatMap((t) => [`select * from ${t}`, `delete from ${t}`]),
    "update stubs_film_settings set per_minute = 1000", `update stubs_film_usage set day_used = 0`,
    "insert into stubs_film_answers values ('/movie/1', '{}', now(), now())", "select stubs_film_store('/movie/1', '{\"title\":\"False\"}', 60)"])
    await assert.rejects(db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}; select set_config('request.jwt.claim.sub', '${A}', true)`);
      await tx.exec(statement);
    }), { code: "42501" }, role + ": " + statement);
});

/* ---------- limits ---------- */
test("Limits apply to each person, by the minute and by the day", async () => {
  const { db, ask, sent } = await service();
  await db.exec("update stubs_film_settings set per_minute = 3");
  for (let i = 1; i <= 3; i++) assert.equal((await ask("/movie/" + i, {})).status, 200);
  const over = await ask("/movie/4", {});
  assert.equal(over.status, 429);
  assert.ok(over.body.seconds >= 1 && over.body.seconds <= 60 && over.body.error === "minute");
  assert.equal((await ask("/movie/1", {})).status, 429, "stored answers count too");
  assert.equal((await ask("/movie/5", {}, "b")).status, 200, "another person is unaffected");
  assert.equal(sent.length, 4);
  await db.exec("update stubs_film_usage set minute = minute - 1");
  assert.equal((await ask("/movie/4", {})).status, 200, "a new minute starts afresh");
  await db.exec("update stubs_film_settings set per_minute = 120, per_day = 5; update stubs_film_usage set day_used = 5");
  const day = await ask("/movie/6", {});
  assert.ok(day.status === 429 && day.body.error === "day" && day.body.seconds <= 86400 && day.body.seconds > 0);
  await db.exec("update stubs_film_usage set day = day - 1");
  assert.equal((await ask("/movie/6", {})).status, 200);
});
test("Everyone together stays under TMDB's own limit", async () => {
  const { db, ask, sent } = await service();
  await ask("/movie/1", {});
  await db.exec("update stubs_film_settings set second = floor(extract(epoch from clock_timestamp()))::bigint, used = everyone_per_second");
  const busy = await ask("/movie/2", {}, "b");
  if (busy.status === 200) return; // The second ticked over between the two statements.
  assert.deepEqual(busy, { status: 429, body: { error: "busy", seconds: 1 } });
  assert.equal(sent.length, 1);
  assert.equal((await ask("/movie/1", {}, "b")).status, 200, "stored answers don't wait");
});
test("The off switch stops lookups and deletes TMDB's answers", async () => {
  const { db, ask, sent } = await service();
  await ask("/movie/1", {});
  await db.exec("update stubs_film_settings set enabled = false");
  assert.deepEqual(await rows(db, "select * from stubs_film_answers"), []);
  assert.deepEqual(await ask("/movie/1", {}), { status: 503, body: { error: "off" } });
  await db.exec("select stubs_film_store('/movie/1', '{}', 60)");
  assert.deepEqual(await rows(db, "select * from stubs_film_answers"), [], "one already on its way isn't kept");
  assert.equal(sent.length, 1);
  await db.exec("update stubs_film_settings set enabled = true");
  assert.equal((await ask("/movie/1", {})).status, 200);
});
test("Answers expire, are deleted, and can't be kept for long", async () => {
  const { db, ask, sent } = await service();
  await ask("/movie/1", {}); await ask("/search/person", { query: "x" });
  const kept = await rows(db, "select request, extract(epoch from expires_at - fetched_at)::int s from stubs_film_answers order by 1");
  assert.deepEqual(kept.map((r) => r.s / 86400), [7, 1]);
  await db.exec("update stubs_film_answers set fetched_at = fetched_at - interval '8 days', expires_at = expires_at - interval '8 days'");
  await ask("/movie/1", {});
  assert.equal(sent.length, 3, "an expired answer is fetched again");
  assert.deepEqual((await rows(db, "select request from stubs_film_answers")).map((r) => r.request), ["/movie/1"]);
  await assert.rejects(db.exec("select stubs_film_store('/movie/2', '{}', 86400 * 31)"), { code: "23514" });
  const most = [...(await file("supabase/functions/stubs-film/index.ts")).matchAll(/, (?:(\d+) \* )?(HOUR|DAY)\]/g)].map(([, n, u]) => (n || 1) * (u === "DAY" ? 24 : 1));
  assert.ok(most.length >= 13 && Math.max(...most) === 7 * 24);
});
test("The store has a ceiling, and the oldest answers go first", async () => {
  const { db } = await service();
  await db.exec(`insert into stubs_film_answers select '/movie/' || n, '{}', now() - n * interval '1 second', now() + interval '1 day' from generate_series(1, 8010) n`);
  await db.exec("select stubs_film_store('/movie/9999', '{}', 60)");
  const [{ n, oldest }] = await rows(db, "select count(*)::int n, bool_or(request = '/movie/8010') oldest from stubs_film_answers");
  assert.deepEqual([n, oldest], [8000, false]);
});

/* ---------- what can be looked up ---------- */
test("Only Stubs' own lookups are accepted", () => {
  for (const [path, params] of [
    ["/account", {}], ["/movie/1/account_states", {}], ["/movie/1/../../4/list", {}], ["//evil.example/movie/1", {}], ["/movie/1?api_key=x", {}], ["/movie/0", {}], ["/movie/1e3", {}],
    ["/authentication/token/new", {}], ["https://evil.example", {}], [["/movie/1"], {}], [null, {}], ["/movie/1", []], ["/movie/1", "x"],
    ["/movie/1", { api_key: "x" }], ["/movie/1", { append_to_response: "credits,account_states" }], ["/movie/1", { session_id: "x" }], ["/movie/1", { __proto__: null, constructor: "x" }],
    ["/search/multi", {}], ["/search/multi", { query: "" }], ["/search/multi", { query: "x".repeat(201) }], ["/search/multi", { query: { a: 1 } }], ["/search/multi", { query: "x", include_adult: true }],
    ["/search/multi", { query: "x", page: 501 }], ["/discover/movie", { page: 0 }], ["/discover/movie", { sort_by: "x;y" }], ["/discover/movie", { with_genres: "1&api_key=2" }], ["/discover/movie", { with_people: "1" }],
  ]) assert.equal(plan(path, params), null, JSON.stringify([path, params]));
});
test("Every kind of lookup the app makes is accepted", async () => {
  const day = "2026-12-28";
  for (const [path, params] of [
    ["/search/multi", { query: "Amélie & “Heat” 100%", include_adult: "false" }], ["/search/person", { query: "x" }], ["/search/collection", { query: "x", include_adult: false }], ["/search/company", { query: "x" }],
    ["/search/movie", { query: "x", year: 1995 }], ["/search/tv", { query: "x", first_air_date_year: "2008" }],
    ["/movie/949", { append_to_response: "credits,videos,keywords,recommendations,similar,release_dates" }], ["/tv/1396", { append_to_response: "credits,videos,keywords,recommendations,similar,aggregate_credits,content_ratings" }],
    ["/tv/1396", { append_to_response: "credits,aggregate_credits,external_ids" }], ["/movie/949", { append_to_response: "keywords,credits" }], ["/movie/949", {}], ["/movie/949", undefined],
    ["/movie/949/recommendations", { page: 2 }], ["/tv/1396/images", {}], ["/movie/949/watch/providers", {}], ["/watch/providers/tv", { watch_region: "GB" }], ["/collection/10", {}],
    ["/person/31", { append_to_response: "combined_credits" }], ["/person/31/combined_credits", {}], ["/person/31/movie_credits", {}], ["/person/31/tv_credits", {}], ["/person/popular", { page: 3 }],
    ["/trending/movie/week", { page: 1 }], ["/movie/now_playing", { region: "GB", page: 1 }],
    ["/discover/movie", { page: 1, sort_by: "popularity.desc", include_adult: false, "release_date.lte": day, "release_date.gte": day, "vote_count.gte": 20, region: "GB", with_original_language: "en", without_genres: "10767,10764,99" }],
    ["/discover/tv", { "first_air_date.gte": "1980-01-01", "first_air_date.lte": day, "vote_average.gte": 7.5, "vote_count.lte": 1000, watch_region: "GB", with_watch_providers: "8|9|337", with_watch_monetization_types: "flatrate|free|ads", with_origin_country: "KR", with_genres: "18,35" }],
    ["/discover/movie", { with_companies: 41077, "with_runtime.gte": 1, "with_runtime.lte": "120", "primary_release_date.gte": day, "primary_release_date.lte": day }],
  ]) assert.ok(plan(path, params), JSON.stringify([path, params]));
  // Every address written in the app's code belongs to a lookup listed above.
  const names = (await readdir(new URL("../js/", import.meta.url), { recursive: true })).filter((n) => n.endsWith(".js") && !n.startsWith("vendor"));
  const paths = new Set();
  for (const name of names) for (const [, path] of (await file("js/" + name)).matchAll(/["'`](\/(?:movie|tv|search|discover|trending|person|collection|watch|genre|find|company|keyword|network)\b[\w/]*)["'`]/g)) paths.add(path);
  for (const path of paths) assert.match(path, /^\/(movie|tv|search|discover|trending|person|collection)\/$|^\/watch\/providers\/?$|^\/(discover|search)\/\w+$|^\/movie\/now_playing$|^\/person\/popular$|^\/tv$|^\/movie$/, path);
});
test("The same lookup is always kept under the same name", () => {
  assert.equal(plan("/search/multi", { query: "  The   HEAT ", page: "1" }).request, plan("/search/multi", { page: 1, query: "the heat", include_adult: "false" }).request);
  assert.equal(plan("/movie/1", { append_to_response: "videos,credits" }).request, plan("/movie/1", { append_to_response: "credits,videos,credits" }).request);
  assert.notEqual(plan("/movie/1", {}).request, plan("/tv/1", {}).request);
});

/* ---------- when something is wrong ---------- */
test("Faults say what kind they are, keep nothing and reveal nothing", async () => {
  const logged = [], original = console.error;
  console.error = (...a) => logged.push(a.join(" "));
  try {
    for (const [status, expected] of [[401, { status: 503, body: { error: "setup" } }], [404, { status: 404, body: { error: "missing" } }], [429, { status: 429, body: { error: "busy", seconds: 2 } }],
      [500, { status: 502, body: { error: "tmdb" } }], [new TypeError("failed https://api.themoviedb.org/3?api_key=" + KEY), { status: 502, body: { error: "tmdb" } }]]) {
      const { ask, db } = await service({ status });
      assert.deepEqual(await ask("/movie/949", {}), expected);
      assert.deepEqual(await rows(db, "select * from stubs_film_answers"), []);
      await db.close();
    }
    assert.deepEqual((await (await service({ env: { TMDB_KEY: undefined } })).ask("/movie/1", {})), { status: 503, body: { error: "setup" } });
    const missing = await service();
    await missing.db.exec("drop function stubs_film_ask(text)");
    assert.deepEqual(await missing.ask("/movie/1", {}), { status: 503, body: { error: "setup" } });
    // Without the secret key lookups still work; answers just aren't shared.
    const unshared = await service({ env: { SUPABASE_SECRET_KEYS: undefined } });
    assert.equal((await unshared.ask("/movie/1", {})).status, 200);
  } finally { console.error = original; }
  assert.ok(!logged.join().includes(KEY) && !logged.join().includes(A) && !logged.join().includes("949"));
});
test("Requests that aren't lookups are turned away, and browsers may ask first", async () => {
  const env = (k) => ({ TMDB_KEY: KEY, SUPABASE_URL: "https://project.supabase.co" })[k], no = () => assert.fail("contacted something");
  const call = (method, body) => handle(new Request("https://x.supabase.co/", { method, body, headers: { authorization: "Bearer " + token.a, apikey: "x" } }), { env, fetch: no });
  const pre = await call("OPTIONS");
  assert.equal(pre.status, 204);
  for (const h of ["authorization", "apikey", "content-type"]) assert.ok(pre.headers.get("access-control-allow-headers").includes(h));
  assert.equal((await call("GET")).status, 405);
  assert.equal((await call("POST", "not json")).status, 400);
  assert.equal((await call("POST", "null")).status, 400);
  assert.equal((await call("POST", JSON.stringify({ path: "/movie/1", params: { x: "y".repeat(5000) } }))).status, 413);
});
test("A long TMDB token is sent as a header, never in the address", async () => {
  const s = await service({ env: { TMDB_KEY: "eyJ" + "a".repeat(60) } });
  await s.ask("/movie/1", {});
  assert.equal(s.sent[0].search, "");
});

/* ---------- smaller answers ---------- */
test("Leaving out unused details changes nothing the app reads", () => {
  const extra = { gender: 1, credit_id: "x", video: false, original_name: "o", popularity: 3, adult: false };
  const title = (id) => ({ id, media_type: "movie", title: "T" + id, overview: "About", genre_ids: [18], poster_path: "/p.jpg", backdrop_path: "/b.jpg", vote_average: 7.1, vote_count: 9, popularity: 4, original_language: "en", release_date: "1995-12-15", origin_country: ["US"], video: false, adult: false });
  const film = { ...title(949), imdb_id: "tt0113277", runtime: 170, genres: [{ id: 80, name: "Crime" }], production_countries: [{ iso_3166_1: "US", name: "USA" }], belongs_to_collection: null, budget: 6e7, revenue: 1, tagline: "x", homepage: "x",
    production_companies: [{ id: 1, name: "c" }], spoken_languages: [{ iso_639_1: "en" }], external_ids: { imdb_id: "tt0113277" },
    credits: { cast: [{ id: 1, name: "Al Pacino", character: "Hanna", order: 0, profile_path: "/a.jpg", ...extra }], crew: [{ id: 2, name: "Michael Mann", job: "Director", ...extra }, { id: 3, name: "Someone", job: "Gaffer", ...extra }] },
    videos: { results: [{ site: "YouTube", type: "Trailer", key: "k", official: true, published_at: "x" }] }, keywords: { keywords: [{ id: 5, name: "heist" }] }, recommendations: { results: [title(2)] }, similar: { results: [title(3)] },
    release_dates: { results: [{ iso_3166_1: "GB", release_dates: [{ certification: "15" }] }] } };
  const small = trim("/movie/949", film);
  assert.deepEqual(creditsFor(small, false), creditsFor(film, false));
  assert.deepEqual(locationFromResult(small), locationFromResult(film));
  assert.deepEqual(small.credits.crew.map((c) => c.name), ["Michael Mann"]);
  for (const k of ["keywords", "release_dates", "external_ids", "belongs_to_collection", "genres", "runtime", "imdb_id", "overview", "vote_average", "vote_count"]) assert.deepEqual(small[k], film[k], k);
  assert.deepEqual(small.videos.results[0], { site: "YouTube", type: "Trailer", key: "k", official: true });
  for (const list of ["recommendations", "similar"]) assert.deepEqual(small[list].results.map((r) => fromResult(r)), film[list].results.map((r) => fromResult(r)));
  assert.ok(!/"(budget|gender|credit_id|tagline)"/.test(JSON.stringify(small)));
  const show = { id: 1396, name: "Breaking Bad", number_of_seasons: 5, seasons: [{ season_number: 0 }, { season_number: 1 }, { season_number: 2 }], next_episode_to_air: { air_date: "2027-01-01", season_number: 6, episode_number: 1, still_path: "/s.jpg" },
    last_episode_to_air: { air_date: "2013-09-29" }, created_by: [{ id: 9, name: "Vince Gilligan", gender: 2 }], aggregate_credits: { cast: [{ id: 1, name: "Bryan Cranston", roles: [{ character: "Walt" }], order: 0 }], crew: [] }, content_ratings: { results: [{ iso_3166_1: "GB", rating: "18" }] } };
  const [before, after] = [{}, {}];
  seasonInfo(before, show); seasonInfo(after, trim("/tv/1396", show));
  assert.deepEqual(after, before);
  assert.deepEqual(creditsFor(trim("/tv/1396", show), true), creditsFor(show, true));
  assert.equal(trim("/tv/1396", show).next_episode_to_air.episode_number, 1);
  const person = { cast: [{ ...title(1), character: "A", episode_count: 4, credit_id: "x" }], crew: [{ ...title(2), job: "Director" }, { ...title(4), job: "Editor" }] };
  for (const field of ["cast", "directors"]) assert.deepEqual(personFilmography(trim("/person/1/combined_credits", person), [], "x", field, "2026-12-28"), personFilmography(person, [], "x", field, "2026-12-28"));
  assert.equal(trim("/person/1", { id: 1, biography: "b", combined_credits: person }).combined_credits.crew.length, 1);
  const collection = { id: 10, name: "Set", poster_path: "/p.jpg", backdrop_path: "/b.jpg", overview: "o", parts: [title(1), title(2)] };
  assert.deepEqual(normalizeCollection(trim("/collection/10", collection)), normalizeCollection(collection));
  const pictures = trim("/movie/1/images", { id: 1, posters: Array.from({ length: 300 }, (_, i) => ({ file_path: "/" + i + ".jpg", width: 5 })), logos: [{}] });
  assert.ok(pictures.posters.length === 60 && !pictures.logos && Object.keys(pictures.posters[0]).join() === "file_path");
  const offers = { results: { GB: { link: "https://www.themoviedb.org/x", flatrate: [{ provider_id: 8, provider_name: "Netflix", logo_path: "/n.jpg", display_priority: 1 }] } } };
  assert.equal(trim("/movie/1/watch/providers", offers).results.GB.flatrate[0].provider_name, "Netflix");
});

/* ---------- the app's side ---------- */
const access = await import("../js/services/film-access.js");
const { request } = await import("../js/services/discovery-requests.js");
function browser({ tmdb = "", state = {}, session = { url: "https://project.supabase.co", key: "sb_publishable_x", token: token.a } } = {}) {
  appState.config = { tmdb, omdb: "" };
  const now = { supported: true, config: { url: "https://project.supabase.co" }, signedIn: true, accountId: A, ...state };
  access.connectFilmAccess(() => now, async () => session);
  return now;
}
async function replying(replies, work) {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options) => { calls.push({ url: String(url), options }); const [status, body] = replies.shift() || [200, {}]; return new Response(JSON.stringify(body), { status }); };
  try { await work(calls); } finally { globalThis.fetch = original; }
}
test("Lookups use the person's own key first, then the shared service, and otherwise say what to do", async () => {
  const state = browser();
  assert.ok(access.canLookUp() && access.usingSharedLookups());
  await replying([[200, { results: [] }]], async (calls) => {
    await request("/search/multi", { query: "x".repeat(300), include_adult: false });
    assert.equal(calls[0].url, "https://project.supabase.co/functions/v1/stubs-film");
    assert.equal(JSON.parse(calls[0].options.body).params.query.length, 200);
    assert.equal(calls[0].options.headers.Authorization, "Bearer " + token.a);
  });
  const signedIn = access.lookupSource();
  state.signedIn = false;
  assert.ok(!access.canLookUp() && access.lookupSource() !== signedIn);
  assert.match(access.lookupHelp("search"), /^Sign in to your account, or add a TMDB key in Settings, to search\.$/);
  assert.equal(access.lookupTab(), "account");
  await replying([], async (calls) => {
    await assert.rejects(request("/search/multi", { query: "signed out" }), /Sign in/);
    assert.equal(calls.length, 0);
  });
  appState.config.tmdb = "own";
  await replying([[200, { results: [] }]], async (calls) => {
    await request("/search/multi", { query: "own key" });
    assert.match(calls[0].url, /^https:\/\/api\.themoviedb\.org\/3\/search\/multi\?api_key=own&/);
    assert.equal(calls[0].options.headers, undefined);
  });
  state.config = null; appState.config.tmdb = "";
  assert.match(access.lookupHelp(), /^Add a TMDB key/);
});
test("Long runs slow down to fit the shared allowance", async () => {
  browser(); const time = async (ms) => { const t = performance.now(); await access.lookupPause(ms); return performance.now() - t; };
  assert.ok(await time(1) >= 650); // Under 90 a minute, against 120 allowed.
  appState.config.tmdb = "own";
  assert.ok(await time(1) < 300);
});
test("Brief waits are retried, a used-up allowance stops asking, and a switched-off service says so", async () => {
  browser();
  await replying([[429, { error: "busy", seconds: 1 }], [200, { id: 1 }]], async (calls) => {
    assert.equal((await access.sharedLookup("/movie/1")).id, 1);
    assert.equal(calls.length, 2);
  });
  await replying([[401, { error: "signin" }]], () => assert.rejects(access.sharedLookup("/movie/1"), /Sign in again/));
  assert.ok(access.canLookUp());
  await replying([[404, { error: "missing" }]], () => assert.rejects(access.sharedLookup("/movie/1"), { status: 404 }));
  assert.ok(access.canLookUp(), "a title TMDB dropped doesn't turn lookups off");
  await replying([[429, { error: "minute", seconds: 40 }]], async (calls) => {
    await assert.rejects(access.sharedLookup("/movie/1"), /Try again in a minute/);
    await assert.rejects(access.sharedLookup("/movie/2"), /Try again in a minute/);
    assert.equal(calls.length, 1);
  });
  const now = Date.now;
  try {
    Date.now = () => now() + 61000;
    await replying([[503, { error: "off" }]], () => assert.rejects(access.sharedLookup("/movie/1"), /unavailable right now/));
    assert.ok(!access.canLookUp());
    appState.config.tmdb = "own";
    assert.ok(access.canLookUp(), "a person's own key keeps working");
    appState.config.tmdb = "";
    Date.now = () => now() + 61000 + 11 * 60000;
    assert.ok(access.canLookUp(), "tried again later");
  } finally { Date.now = now; }
});

/* ---------- attribution and six months ---------- */
test("TMDB's logo and exact notice are in About and Discover", async () => {
  const { tmdbCredit } = await import("../js/components/tmdb-credit.js");
  assert.ok(tmdbCredit().includes("This application uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB."));
  assert.ok(tmdbCredit().includes("./assets/tmdb.svg"));
  for (const page of ["settings", "discover"]) assert.match(await file("js/pages/" + page + ".js"), /tmdbCredit\(\)/);
  assert.match(await file("assets/tmdb.svg"), /^<svg[^]*#90cea1[^]*#3cbec9[^]*#00b3e5/);
  assert.match(await file("generated/shell.js"), /assets\/tmdb\.svg/);
});
function storage(values) {
  const map = new Map(Object.entries(values).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  return { get length() { return map.size; }, key: (i) => [...map.keys()][i] ?? null, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), keys: () => [...map.keys()] };
}
test("Kept TMDB details older than five months go when Stubs opens, and nothing else does", () => {
  const now = Date.UTC(2026, 11, 28), old = now - KEEP_DETAILS - 1, recent = now - 1000;
  assert.ok(KEEP_DETAILS <= 150 * 864e5);
  const s = storage({ "stubs:v2": { entries: [], time: 1 }, "stubs:cfg": { tmdb: "k" }, "stubs:renewed": { day: 1, at: {} }, "stubs:draft-1": { time: old },
    "stubs:vote:/movie/1": { time: old }, "stubs:vote:/movie/2": { time: recent }, "stubs:face:A": { time: old }, "stubs:prov:GB:film1": { t: old }, "stubs:air:1": { at: old }, "stubs:air:2": { at: recent },
    "stubs:collection:v1:movie:1": { time: old, value: null }, "stubs:recs": { t: old }, "stubs:vote:/movie/3": "broken", "stubs:vote:/movie/4": { vote_average: 1 },
    "stubs:franchise-artwork:v1": { "film:1": { po: "/undated.jpg" }, "film:2": { t: recent, po: "/new.jpg" }, "film:3": { t: old, po: "/old.jpg" } } });
  dropOldDetails(now, s);
  assert.deepEqual(s.keys().sort(), ["stubs:air:2", "stubs:cfg", "stubs:draft-1", "stubs:franchise-artwork:v1", "stubs:renewed", "stubs:v2", "stubs:vote:/movie/2"]);
  assert.deepEqual(Object.keys(JSON.parse(s.getItem("stubs:franchise-artwork:v1"))), ["film:2"]);
  assert.equal(dropOldDetails(now, s), 0);
});
test("Library titles come due well inside six months, longest wait first", () => {
  const now = Date.UTC(2026, 11, 28), day = Math.floor(now / 864e5);
  assert.ok(RENEW_AFTER + 20000 / PER_DAY < 180, "even a full account gets through in time");
  const store = { entries: [{ id: 1, kind: "film", tmdb: 1 }, { id: 2, kind: "film", tmdb: 1 }, { id: 3, kind: "tv", tmdb: 1 }, { id: 4, kind: "film", tmdb: 2, added: now - 864e5 }, { id: 5, kind: "film", tmdb: 0 }, { id: 6, kind: "film", tmdb: 3 }],
    lists: [{ id: "l", items: [{ kind: "film", tmdb: 7 }, { kind: "film", tmdb: 0 }] }] };
  assert.deepEqual(dueTitles(store, { "movie/3": day - RENEW_AFTER, "movie/7": day - 1 }, now), ["movie/1", "tv/1", "movie/3"]);
  assert.deepEqual(dueTitles(store, { "movie/1": day + 5000, "tv/1": day, "movie/3": day, "movie/7": day }, now), ["movie/1"], "a wrong clock can't put it off for ever");
});
test("Renewing changes only what TMDB alone supplies, and never a person's own details", () => {
  const entry = Object.freeze({ id: "a", kind: "tv", tmdb: 5, title: "My title", year: 2000, runtime: 1, genres: ["Mine"], cast: ["Me"], directors: ["D"], countries: ["Mine"], languages: ["Mine"], originalLanguage: "en", ns: 2, availableSeasons: [1, 2], po: "/chosen.jpg", bd: "/gone.jpg", rating: 4, review: "r", u: 1 });
  const store = { entries: [entry, { id: "b", kind: "film", tmdb: 5, po: "/gone.jpg" }], lists: [{ id: "l", name: "n", items: [{ kind: "tv", tmdb: 5, po: "/gone.jpg", title: "x" }, { kind: "film", tmdb: 5, po: "/gone.jpg" }] }] };
  const data = { id: 5, name: "TMDB title", first_air_date: "2011-01-01", poster_path: "/now.jpg", backdrop_path: "/nowb.jpg", number_of_seasons: 3, original_language: "ko", production_countries: [{ iso_3166_1: "KR" }], genres: [{ name: "Drama" }] };
  const { entries, lists } = renewed(store, "tv/5", data, new Set(["/gone.jpg"]));
  assert.deepEqual(entries, [{ ...entry, bd: "/nowb.jpg", originalLanguage: "ko", ns: 3, availableSeasons: [1, 2, 3] }]);
  assert.deepEqual(lists[0].items.map((x) => x.po), ["/now.jpg", "/gone.jpg"]);
  assert.deepEqual(renewed({ entries, lists: [] }, "tv/5", data), { entries: [], lists: [] }, "nothing to change means nothing is saved");
});
