import { discoverPreferences } from "../core/discover-preferences-store.js";
import { COUNTRY_OPTIONS, applicableExclusions, candidateAllowed, discoverPolicy, discoverQueryPlans } from "../core/discover-preferences.js";
import { feedback } from "./discovery-taste.js";
import { applied, parameters } from "./explore.js";
import { today } from "../core/format.js";
import { GM, GT } from "../core/genre-ids.js";
import { all, tally, uniq } from "../core/library.js";
import { scorePath } from "../services/scores.js";
import { regionCode, services } from "../services/streaming.js";
import { fromResult, recommendationSeeds } from "../core/title-candidates.js";
import { ymd } from "../pages/calendar.js";

import { request } from "../services/discovery-requests.js";
export { request };

function candidate(x, kind) {
  return fromResult(x, kind);
}
async function discoveryQuery(mode, kind, params = {}, page = 1, policy = discoverPolicy(discoverPreferences())) {
  const tv = kind === "tv",
    when = tv ? "first_air_date" : mode === "new" && policy.region ? "release_date" : "primary_release_date",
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
  const plans = discoverQueryPlans(kind, p, policy);
  const responses = await Promise.allSettled(plans.map(query => request("/discover/" + (tv ? "tv" : "movie"), query)));
  if (responses.every(r => r.status === "rejected")) throw responses[0].reason;
  const seen = new Set();
  return responses.flatMap(r => r.status === "fulfilled" ? r.value.results || [] : [])
    .filter(x => !x.adult)
    .map(x => candidate(x, kind))
    .filter(c => {
      if (seen.has(c.id) || !candidateAllowed(c, policy)) return false;
      seen.add(c.id);
      return true;
    });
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

export function buildGroups(mode, filter, category, offset, prefs = discoverPreferences()) {
  const kinds = filter === "both" ? ["film", "tv"] : [filter];
  const groups = [];
  const basePolicy = discoverPolicy(prefs);
  const group = (label, load, policy = basePolicy) => groups.push({ label, load, policy });
  const library = uniq(all());
  const liked = library
    .filter((e) => e.rating >= 4)
    .sort((a, b) => b.rating - a.rating || b.last.localeCompare(a.last));
  const taste = liked.length ? liked : library;
  const genres = tally(taste, "genres").map((g) => g.name);
  const ids = (k) => (k === "film" ? GM : GT);
  const type = (k) => (k === "film" ? "Films" : "TV");
  const isExcluded = (k, genre) => applicableExclusions(basePolicy, k).includes(ids(k)[genre]);
  const query = (label, k, mode, params = {}) => {
    const policy = discoverPolicy(prefs, params, mode === "filtered");
    group(label, page => discoveryQuery(mode, k, params, page, policy), policy);
  };
  const countryShelves = () => {
    // One country parameter per request, rather than relying on undocumented
    // multi-country operators. Rotate selected countries on subsequent days.
    const selected = rotate(prefs.countries, offset).slice(0, 2);
    selected.forEach((country, i) => {
      const k = kinds[(Math.floor(offset / Math.max(1, prefs.countries.length)) + i) % kinds.length];
      const name = COUNTRY_OPTIONS.find(([code]) => code === country)?.[1];
      if (name) query("From " + name + " · " + type(k), k, "popular", { with_origin_country: country });
    });
  };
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
    const shared = recommendationSeeds(liked, feedback(), 20).filter(e => kinds.includes(e.kind));
    const boosted = shared.filter(e => e.action === "more");
    const seeds = rotate(shared.filter(e => e.action !== "more"), offset);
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
    const genre = rotate(genres.filter((g) => ids(pick(0))[g] && !isExcluded(pick(0), g)).slice(0, 6), offset)[0];
    if (genre)
      query("More " + genre.toLowerCase() + " · " + type(pick(0)), pick(0), "popular", {
        with_genres: ids(pick(0))[genre],
      });
    query("Hidden gems · " + type(pick(1)), pick(1), "gem");
    if (providers.length)
      query("On your services · " + type(pick(0)), pick(0), "stream", streamQuery(providers));
    else query("Highly rated · " + type(pick(0)), pick(0), "rated");
    countryShelves();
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
      group("Trending worldwide · " + type(k), async (page) =>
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
    countryShelves();
  } else if (mode === "stream") {
    for (const k of kinds) query(type(k), k, "stream", streamQuery(providers));
  } else if (category === "genre") {
    const choices = [...new Set([...genres, ...Object.keys(GM), ...Object.keys(GT)])];
    for (const name of choices) {
      const available = kinds.filter((k) => ids(k)[name] && !isExcluded(k, name));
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
