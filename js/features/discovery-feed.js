import { feedback } from "./discovery-taste.js";
import { applied, parameters } from "./explore.js";
import { today } from "../core/format.js";
import { GM, GT } from "../core/genres.js";
import { all, tally, uniq } from "../core/library.js";
import { appState } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { scorePath } from "../services/scores.js";
import { regionCode, services } from "../services/streaming.js";
import { tmdb } from "../services/tmdb.js";
import { sugItem } from "./suggestions.js";
import { ymd } from "../pages/calendar.js";

// Share short-lived requests across tabs and rerenders. Filter against the live diary afterwards.
const requests = new Map();
let key;
// Session storage is separate from diary storage. Only public result lists are retained.
const prefix = "stubs:discover:v1:";
async function cachedResults(path, params, id) {
  const cacheable =
    path.startsWith("/discover/") || path.startsWith("/trending/") || path.endsWith("/recommendations");
  if (!cacheable) return tmdb(path, params);
  const name = prefix + id;
  try {
    const entry = JSON.parse(sessionStorage.getItem(name));
    if (entry?.expires > Date.now() && Array.isArray(entry.data?.results)) return entry.data;
  } catch {}
  const data = await tmdb(path, params);
  try {
    const names = Object.keys(sessionStorage).filter((k) => k.startsWith(prefix));
    for (const k of names.slice(0, Math.max(0, names.length - 23))) sessionStorage.removeItem(k);
    const json = JSON.stringify({ expires: Date.now() + 900000, data });
    if (json.length < 60000) sessionStorage.setItem(name, json);
  } catch {}
  return data;
}
export function request(path, params = {}) {
  if (key !== appState.config.tmdb) {
    requests.clear();
    key = appState.config.tmdb;
  }
  const id = JSON.stringify([path, params]);
  const hit = requests.get(id);
  if (hit && hit.until > Date.now()) return hit.promise;
  const promise = cachedResults(path, params, id).catch((error) => {
    if (requests.get(id)?.promise === promise) requests.delete(id);
    throw error;
  });
  requests.set(id, { promise, until: Date.now() + 900000 });
  if (requests.size > 100) requests.delete(requests.keys().next().value);
  return promise;
}

function candidate(x, kind) {
  return { ...sugItem(x, kind), backdrop: safeImg(x.backdrop_path) };
}
async function discoveryQuery(mode, kind, params = {}, page = 1) {
  const tv = kind === "tv",
    when = tv ? "first_air_date" : "primary_release_date",
    p = {
      page,
      sort_by: "popularity.desc",
      include_adult: false,
      [when + ".lte"]: today(),
      "vote_count.gte": 20,
      ...params,
    };
  if (mode === "rated" || mode === "gem")
    Object.assign(p, {
      sort_by: "vote_average.desc",
      "vote_count.gte": mode === "gem" ? 100 : 1000,
      "vote_average.gte": 7,
    });
  if (mode === "gem") p["vote_count.lte"] = 1000;
  if (mode === "new") {
    const d = new Date();
    d.setDate(d.getDate() - 90);
    p[when + ".gte"] = ymd(d);
    p["vote_count.gte"] = 2;
  }
  const j = await request("/discover/" + (tv ? "tv" : "movie"), p);
  return (j.results || []).filter((x) => !x.adult).map((x) => candidate(x, kind));
}

function streamQuery(ids) {
  return ids.length
    ? {
        watch_region: regionCode(),
        with_watch_providers: ids.join("|"),
        with_watch_monetization_types: "flatrate",
      }
    : {};
}

async function credits(person, field, kinds) {
  const result = await request("/search/person", { query: person });
  const who = result.results?.find((x) => x.name.toLowerCase() === person.toLowerCase());
  if (!who) return [];
  const data = await request("/person/" + who.id + "/combined_credits");
  const rows =
    field === "cast"
      ? data.cast
      : data.crew?.filter((x) => ["Director", "Creator", "Executive Producer"].includes(x.job));
  return (rows || [])
    .filter((x) => !x.adult)
    .map((x) => candidate(x, x.media_type === "tv" ? "tv" : "film"))
    .filter((x) => kinds.includes(x.kind))
    .sort((a, b) => b.pop - a.pop);
}

function rotate(list, offset) {
  if (!list.length) return [];
  const i = offset % list.length;
  return list.slice(i).concat(list.slice(0, i));
}

export function buildGroups(mode, filter, category, offset) {
  const kinds = filter === "both" ? ["film", "tv"] : [filter];
  const groups = [];
  const group = (label, load) => groups.push({ label, load });
  const library = uniq(all());
  const liked = library
    .filter((e) => e.rating >= 4)
    .sort((a, b) => b.rating - a.rating || b.last.localeCompare(a.last));
  const taste = liked.length ? liked : library;
  const genres = tally(taste, "genres").map((g) => g.name);
  const ids = (k) => (k === "film" ? GM : GT);
  const type = (k) => (k === "film" ? "Films" : "TV");
  const query = (label, k, mode, params = {}) =>
    group(label, (page) => discoveryQuery(mode, k, params, page));
  const person = (name, field) =>
    group((field === "cast" ? "Featuring " : "More from ") + name, async (page) =>
      rotate(await credits(name, field, kinds), (page - 1) * 12),
    );
  const providers = services().map((s) => s.id);
  if (mode === "explore" && category === "filtered") {
    for (const k of kinds) {
      const params = parameters(applied, k);
      if (params) query(type(k), k, "filtered", params);
    }
  } else if (mode === "people") {
    for (const field of ["cast", "directors"])
      for (const p of tally(taste, field).slice(0, 2)) person(p.name, field);
  } else if (mode === "personal") {
    const boosted = feedback().filter((r) => r.action === "more" && kinds.includes(r.kind));
    const seeds = rotate(liked.filter((e) => e.tmdb && kinds.includes(e.kind)).slice(0, 20), offset);
    for (const e of [...boosted.slice(0, 1), ...seeds].slice(0, 2))
      group((e.action ? "More like " : "Because you loved ") + e.title, async (page) =>
        ((await request(scorePath(e) + "/recommendations", { page })).results || [])
          .filter((x) => !x.adult)
          .map((x) => candidate(x, e.kind)),
      );
    const pick = (n) => kinds[(offset + n) % kinds.length];
    const field = offset % 2 ? "cast" : "directors";
    const favourite = rotate(tally(liked, field).slice(0, 5), offset)[0];
    if (favourite) person(favourite.name, field);
    const genre = rotate(genres.filter((g) => ids(pick(0))[g]).slice(0, 6), offset)[0];
    if (genre)
      query("More " + genre.toLowerCase() + " · " + type(pick(0)), pick(0), "popular", {
        with_genres: ids(pick(0))[genre],
      });
    query("Hidden gems · " + type(pick(1)), pick(1), "gem");
    if (providers.length)
      query("On your services · " + type(pick(0)), pick(0), "stream", streamQuery(providers));
    else query("Highly rated · " + type(pick(0)), pick(0), "rated");
    for (const m of ["new", "popular", "rated", "gem"])
      for (const k of kinds) {
        const label =
          { new: "New releases", popular: "Popular", rated: "Highly rated", gem: "Hidden gems" }[m] +
          " · " +
          type(k);
        if (groups.length < 5 && !groups.some((g) => g.label === label)) query(label, k, m);
      }
  } else if (mode === "trending") {
    for (const k of kinds)
      group("Trending this week · " + type(k), async (page) =>
        (
          (await request("/trending/" + (k === "film" ? "movie" : "tv") + "/week", { page })).results ||
          []
        )
          .filter((x) => !x.adult)
          .map((x) => candidate(x, k)),
      );
    for (const k of kinds) {
      query("Popular · " + type(k), k, "popular");
      query("New releases · " + type(k), k, "new");
    }
  } else if (mode === "stream") {
    for (const k of kinds) query(type(k), k, "stream", streamQuery(providers));
  } else if (category === "genre") {
    const choices = [...new Set([...genres, ...Object.keys(GM), ...Object.keys(GT)])];
    for (const name of choices) {
      const available = kinds.filter((k) => ids(k)[name]);
      if (!available.length) continue;
      const k = available[groups.length % available.length];
      if (k) query(name + " · " + type(k), k, "genre", { with_genres: ids(k)[name] });
      if (groups.length === 6) break;
    }
  } else
    for (const k of kinds)
      query((category === "gem" ? "Hidden gems" : "Highly rated") + " · " + type(k), k, category);
  return groups;
}

export { discoveryQuery, streamQuery };
