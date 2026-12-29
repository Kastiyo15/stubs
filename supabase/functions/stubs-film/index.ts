// stubs-film: looks films and TV up on TMDB for people signed in to Stubs, using
// one key kept in this project's secrets as TMDB_KEY. Paste this whole file into
// Supabase > Edge Functions > Deploy a new function > Via Editor, name it
// stubs-film, and turn "Verify JWT" off: the database checks every sign-in below.
//
// It only makes the lookups listed here, never says what the key is, and never
// records who looked anything up.

type Json = Record<string, any>;
type Env = (name: string) => string | undefined;

const HOUR = 3600, DAY = 24 * HOUR;
const WHOLE = /^[1-9]\d{0,9}$/, DATE = /^\d{4}-\d{2}-\d{2}$/, NUMBER = /^\d{1,7}(\.\d{1,3})?$/;
const LIST = /^\d{1,10}([,|]\d{1,10}){0,60}$/, COUNTRY = /^[A-Z]{2}$/, LANGUAGE = /^[a-z]{2,3}$/;
const PAGE = /^([1-9]\d?|[1-4]\d\d|500)$/;

const discover = {
  page: PAGE, sort_by: /^[a-z_]{3,30}\.(asc|desc)$/, region: COUNTRY, watch_region: COUNTRY,
  "primary_release_date.gte": DATE, "primary_release_date.lte": DATE, "release_date.gte": DATE, "release_date.lte": DATE,
  "first_air_date.gte": DATE, "first_air_date.lte": DATE,
  "vote_count.gte": NUMBER, "vote_count.lte": NUMBER, "vote_average.gte": NUMBER, "vote_average.lte": NUMBER,
  "with_runtime.gte": NUMBER, "with_runtime.lte": NUMBER, with_genres: LIST, without_genres: LIST, with_companies: LIST,
  with_watch_providers: LIST, with_watch_monetization_types: /^[a-z]{2,10}(\|[a-z]{2,10}){0,5}$/,
  with_origin_country: COUNTRY, with_original_language: LANGUAGE,
};
const search = { query: /^.{1,200}$/su, page: PAGE, year: /^\d{4}$/, first_air_date_year: /^\d{4}$/ };
const extras = (names: string) => ({ append_to_response: names.split(",") });
const id = "[1-9]\\d{0,9}";
// Everything Stubs looks up: the address, its options, and how long to keep the answer.
const ROUTES: [RegExp, Record<string, RegExp | string[]>, number][] = [
  [/^\/search\/(multi|movie|tv|person|collection|company)$/, search, DAY],
  [/^\/discover\/(movie|tv)$/, discover, 6 * HOUR],
  [/^\/trending\/(movie|tv)\/week$/, { page: PAGE }, 6 * HOUR],
  [/^\/movie\/now_playing$/, { page: PAGE, region: COUNTRY }, 6 * HOUR],
  [/^\/person\/popular$/, { page: PAGE }, DAY],
  [/^\/watch\/providers\/(movie|tv)$/, { watch_region: COUNTRY }, 7 * DAY],
  [new RegExp(`^/(movie|tv)/${id}$`),
    extras("aggregate_credits,content_ratings,credits,external_ids,keywords,recommendations,release_dates,similar,videos"), 7 * DAY],
  [new RegExp(`^/tv/${id}/season/([1-9]|[1-5]\\d|60)$`), {}, DAY],
  [new RegExp(`^/(movie|tv)/${id}/recommendations$`), { page: PAGE }, DAY],
  [new RegExp(`^/(movie|tv)/${id}/images$`), {}, 7 * DAY],
  [new RegExp(`^/(movie|tv)/${id}/watch/providers$`), {}, DAY],
  [new RegExp(`^/collection/${id}$`), {}, 7 * DAY],
  [new RegExp(`^/person/${id}$`), extras("combined_credits"), 7 * DAY],
  [new RegExp(`^/person/${id}/(combined|movie|tv)_credits$`), {}, 7 * DAY],
];

// -> the lookup in one agreed spelling, or null if Stubs never makes it.
export function plan(path: unknown, params: unknown): { request: string; path: string; query: URLSearchParams; seconds: number } | null {
  if (typeof path !== "string" || (params !== undefined && (typeof params !== "object" || params === null || Array.isArray(params)))) return null;
  const route = ROUTES.find(([shape]) => shape.test(path));
  if (!route) return null;
  const [, options, seconds] = route, query = new URLSearchParams();
  for (const name of Object.keys(params || {}).sort()) {
    const raw = (params as Json)[name], allowed = Object.hasOwn(options, name) ? options[name] : null;
    // Adult titles are never asked for, whatever the app says.
    if (name === "include_adult" && String(raw) === "false") continue;
    if (!allowed || !["string", "number"].includes(typeof raw)) return null;
    let value = String(raw).trim();
    if (value === "" && name !== "query") continue;
    if (Array.isArray(allowed)) {
      const wanted = [...new Set(value.split(","))].sort();
      if (!wanted.every((w) => allowed.includes(w))) return null;
      value = wanted.join(",");
    } else {
      if (name === "query") value = value.replace(/\s+/g, " ").toLowerCase();
      if (!allowed.test(value)) return null;
    }
    query.set(name, value);
  }
  if (path.startsWith("/search/") && !query.has("query")) return null;
  const text = query.toString();
  return { request: path + (text ? "?" + text : ""), path, query, seconds };
}

// Details Stubs never shows. Leaving them out keeps answers small.
const UNUSED = new Set(["also_known_as", "aspect_ratio", "budget", "credit_id", "display_priorities", "display_priority", "gender", "homepage",
 "in_production", "last_air_date", "networks", "production_companies", "published_at", "revenue", "softcore",
  "spoken_languages", "still_path", "tagline", "total_episode_count", "video"]);
const CREW = new Set(["Director", "Creator", "Series Creator", "Executive Producer"]);
const images = (rows: any) => (Array.isArray(rows) ? rows.slice(0, 60).map((x: Json) => ({ file_path: x?.file_path })) : []);
const clean = (value: any): any => Array.isArray(value) ? value.map(clean)
  : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter(([k]) => !UNUSED.has(k)).map(([k, v]) => [k, clean(v)]))
  : value;
export function trim(path: string, data: Json): Json {
  if (path.endsWith("/images")) return { id: data.id, backdrops: images(data.backdrops), posters: images(data.posters) };
  // One season: its episodes, without the cast and crew of each, which are most of the size.
  if (/\/season\/\d+$/.test(path)) return { season_number: data.season_number, episodes: (Array.isArray(data.episodes) ? data.episodes : []).slice(0, 500)
    .map(({ episode_number, name, air_date, runtime }: Json) => ({ episode_number, name, air_date, runtime })) };
  const out = clean(data);
  for (const credits of [out.credits, out.aggregate_credits, out.combined_credits, out])
    if (Array.isArray(credits?.crew)) credits.crew = credits.crew.filter((c: Json) => CREW.has(c?.job) || c?.jobs?.some?.((j: Json) => CREW.has(j?.job)));
  for (const credits of [out.credits, out.aggregate_credits])
    if (Array.isArray(credits?.cast)) credits.cast = credits.cast.map(({ id, name, character, order, profile_path }: Json) => ({ id, name, character, order, profile_path }));
  return out;
}

const CORS = {
  "Access-Control-Allow-Origin": "*", // Access comes from the sign-in, never from cookies or the page's address.
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Max-Age": "86400",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const problem = (status: number, error: string, more: Json = {}) => reply(status, { error, ...more });

function serviceHeaders(env: Env): Record<string, string> | null {
  try {
    const key = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default;
    if (key) return { apikey: key }; // New keys are refused as a Bearer token.
  } catch { /* fall through to the older key */ }
  const old = env("SUPABASE_SERVICE_ROLE_KEY");
  return old ? { apikey: old, Authorization: "Bearer " + old } : null;
}

export async function handle(request: Request, { env, fetch: get = fetch, later }: { env: Env; fetch?: typeof fetch; later?: (work: Promise<unknown>) => void }): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "POST") return problem(405, "method");
  const authorization = request.headers.get("authorization") || "", apikey = request.headers.get("apikey") || "";
  if (!/^Bearer [\w.-]{20,}$/i.test(authorization) || !apikey) return problem(401, "signin");
  const key = env("TMDB_KEY")?.trim(), home = env("SUPABASE_URL");
  if (!key || !home) return problem(503, "setup");

  let ask: Json;
  try {
    const text = await request.text();
    if (text.length > 4000) return problem(413, "lookup");
    ask = JSON.parse(text);
  } catch { return problem(400, "lookup"); }
  const lookup = plan(ask?.path, ask?.params);
  if (!lookup) return problem(400, "lookup");

  const rpc = (name: string, body: Json, headers: Record<string, string>) => get(home + "/rest/v1/rpc/" + name, {
    method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
  });
  // The caller's own sign-in goes to the database, which checks that it is
  // genuine, counts the lookup and refuses anyone who isn't signed in.
  let answer: Json;
  try {
    const r = await rpc("stubs_film_ask", { p_request: lookup.request }, { Authorization: authorization, apikey });
    if (r.status === 401 || r.status === 403) return problem(401, "signin");
    if (r.status === 404) return problem(503, "setup");
    if (!r.ok) return problem(502, "database");
    answer = await r.json();
  } catch { return problem(502, "database"); }
  if (answer?.state === "off") return problem(503, "off");
  if (answer?.state === "wait") return problem(429, answer.why, { seconds: answer.seconds });
  if (answer?.state === "hit") return reply(200, answer.answer);
  if (answer?.state !== "go") return problem(502, "database");

  const url = new URL("https://api.themoviedb.org/3" + lookup.path);
  url.search = lookup.query.toString();
  if (lookup.path.startsWith("/search/") || lookup.path.startsWith("/discover/")) url.searchParams.set("include_adult", "false");
  const headers: Record<string, string> = { Accept: "application/json" };
  if (key.length > 40) headers.Authorization = "Bearer " + key;
  else url.searchParams.set("api_key", key);
  let data: Json;
  try {
    const r = await get(url, { headers, redirect: "error", signal: AbortSignal.timeout(10000) });
    if (r.status === 404) return problem(404, "missing");
    if (r.status === 429) return problem(429, "busy", { seconds: 2 });
    if (r.status === 401 || r.status === 403) {
      console.error("TMDB refused TMDB_KEY. Check it in Edge Function Secrets.");
      return problem(503, "setup");
    }
    if (!r.ok) return problem(502, "tmdb");
    data = trim(lookup.path, await r.json());
  } catch { return problem(502, "tmdb"); } // The reason can contain the address, and so the key.

  const service = serviceHeaders(env);
  if (service) {
    const store = rpc("stubs_film_store", { p_request: lookup.request, p_answer: data, p_seconds: lookup.seconds }, service).then(
      (r) => { if (!r.ok) console.error("Could not keep an answer: " + r.status); }, () => console.error("Could not keep an answer"));
    if (later) later(store); else await store;
  }
  return reply(200, data);
}

const runtime = globalThis as Json;
if (runtime.Deno?.serve)
  runtime.Deno.serve((request: Request) => handle(request, {
    env: (name) => runtime.Deno.env.get(name),
    later: (work) => runtime.EdgeRuntime ? runtime.EdgeRuntime.waitUntil(work) : undefined,
  }));
