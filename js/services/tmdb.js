import { collectionCache } from "./collection-cache.js";
import { locationFromResult } from "../core/title-location.js";
import { GMAP, TM } from "../core/constants.js";
import { castKey, creditsFor } from "../core/credits.js";
import { addUnique, canonGenre, cleanName, yearOf } from "../core/format.js";
import { appState } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { sharedLookup } from "./film-access.js";
import { net } from "./network.js";

async function withOwnKey(path, params) {
  const k = appState.config.tmdb.trim(),
    u = new URL(TM + path),
    opt = {};
  if (k.length > 40) opt.headers = { Authorization: "Bearer " + k };
  else u.searchParams.set("api_key", k);
  for (const p in params) u.searchParams.set(p, params[p]);
  const r = await net(u, opt, "TMDB");
  if (r.status === 401) throw new Error("TMDB rejected the API key.");
  if (!r.ok) throw Object.assign(new Error("TMDB error " + r.status + "."), { status: r.status });
  return r.json();
}
async function tmdb(path, params) {
  const data = await (appState.config.tmdb.trim() ? withOwnKey : sharedLookup)(path, params);
  collectionCache.observe(path, data);
  return data;
}

function detailsFrom(d, tv) {
  const o = {
    kind: tv ? "tv" : "film",
    tmdb: d.id,
    title: cleanName(tv ? d.name : d.title),
    year: yearOf(d),
    runtime: !tv && d.runtime ? d.runtime : 0,
    ns: tv ? d.number_of_seasons || 0 : 0,
    genres: [],
    cast: [],
    directors: [],
    ...locationFromResult(d),
  };
  const im = (d.external_ids && d.external_ids.imdb_id) || d.imdb_id || "";
  o.imdb = /^tt\d+$/.test(im) ? im : "";
  o.bd = safeImg(d.backdrop_path);
  o.po = safeImg(d.poster_path);
  for (const g of d.genres || [])
    for (const n of GMAP[g.name] || [g.name]) addUnique(o.genres, canonGenre(n));
  const credits = creditsFor(d, tv);
  o.cast = credits.names;
  o.castSource = credits.complete ? castKey(o) : "";
  if (tv) (d.created_by || []).slice(0, 3).forEach((c) => addUnique(o.directors, c.name));
  else
    ((d.credits && d.credits.crew) || [])
      .filter((c) => c.job === "Director")
      .slice(0, 3)
      .forEach((c) => addUnique(o.directors, c.name));
  return o;
}

// Details
const detailsCache = new Map();

async function mediaDetails(path) {
  const found = detailsCache.get(path);
  if (found && Date.now() - found.time < 600000) return found.data;
  const data = await tmdb(path, {
    append_to_response:
      "credits,videos,keywords,recommendations,similar," +
      (path.startsWith("/tv/") ? "aggregate_credits,content_ratings" : "release_dates"),
  });
  if (detailsCache.size > 60) detailsCache.delete(detailsCache.keys().next().value);
  detailsCache.set(path, { data, time: Date.now() });
  try {
    localStorage.setItem(
      "stubs:vote:" + path,
      JSON.stringify({ time: Date.now(), vote_count: data.vote_count, vote_average: data.vote_average }),
    );
  } catch {}
  return data;
}

export { detailsCache, detailsFrom, mediaDetails, tmdb };
