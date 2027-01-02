// Episode lists. TMDB has them for everyone who can look titles up. With an OMDb key,
// OMDb's list is used instead because it has IMDb ratings, and because progress saved
// so far follows its numbering. TMDB then only adds how long each episode is.
import { appState } from "../core/state.js";
import { okDate } from "../core/validation.js";
import { canLookUp, lookupHelp, lookupTab } from "./film-access.js";
import { epsCached, keepEps, loadEps } from "./omdb.js";
import { tmdb } from "./tmdb.js";

const DAY = 864e5, AT_ONCE = 4;
const cacheId = (e) => "tv" + e.tmdb;
export const hasEpisodes = (e) => e.kind === "tv" && !!(e.tmdb || e.imdb);
const viaOmdb = (e) => !!e.imdb && !!appState.config?.omdb?.trim();
const tracked = e => ["watching", "caught"].includes(e.status);
const plainLifetime = (e, cached) => (cached?.ended ? 30 : tracked(e) ? 1 : 3) * DAY;
const ratedLifetime = e => (tracked(e) ? 3 : 14) * DAY;
export function episodeCatalogDue(e, now = Date.now()) {
  const cached = viaOmdb(e) ? epsCached(e.imdb) : e.tmdb ? epsCached(cacheId(e)) : episodesOf(e);
  const age = now - (cached?.t || 0);
  return !cached || age < 0 || age >= (viaOmdb(e) ? ratedLifetime(e) : plainLifetime(e, cached));
}

const joined = new WeakMap();
function withLengths(list, extra) {
  const known = joined.get(list);
  if (known?.extra === extra) return known.value;
  const seasons = new Map(extra.seasons.map((s) => [s.n, new Map(s.eps.map((x) => [x.e, x]))]));
  const sameCoverage = !extra.partial && list.seasons.length === extra.seasons.length &&
    list.seasons.every(s => s.eps.length === seasons.get(s.n)?.size && s.eps.every(x => seasons.get(s.n)?.has(x.e)));
  const value = { ...list, ...(sameCoverage && extra.ended ? { ended: true } : {}), ...(!sameCoverage ? { partial: true } : {}), seasons: list.seasons.map((s) => ({ ...s, eps: s.eps.map((x) => {
    const m = seasons.get(s.n)?.get(x.e)?.m;
    return m ? { ...x, m } : x;
  }) })) };
  joined.set(list, { extra, value });
  return value;
}
// The list already on this device, or null. Quick enough to call while drawing.
export function episodesOf(e) {
  if (e.kind !== "tv") return null;
  const rated = e.imdb ? epsCached(e.imdb) : null, plain = e.tmdb ? epsCached(cacheId(e)) : null;
  return rated && plain ? withLengths(rated, plain) : rated || plain || null;
}

// TMDB leaves the date out for episodes that aren't scheduled yet, and now and then
// for old ones. Only an episode with nothing aired after it is treated as unaired.
export function fromTmdb(n, episodes) {
  return { n, eps: (Array.isArray(episodes) ? episodes : []).filter((x) => Number.isInteger(x?.episode_number) && x.episode_number > 0)
    .sort((a, b) => a.episode_number - b.episode_number)
    .map((x) => ({ e: x.episode_number, t: String(x.name || ""), d: okDate(x.air_date), r: 0, ...(x.runtime > 0 ? { m: Math.min(1000, Math.round(x.runtime)) } : {}) })) };
}
export function markUnaired(seasons, now = Date.now()) {
  let later = false;
  return seasons.slice().sort((a, b) => b.n - a.n).map((s) => ({ n: s.n, eps: s.eps.slice().reverse().map((x) => {
    const { u, ...ep } = x;
    if (ep.d && Date.parse(ep.d) <= now) later = true;
    return ep.d || later ? ep : { ...ep, u: 1 };
  }).reverse() })).reverse();
}
const settled = (s, now) => s.eps.length > 0 && s.eps.every((x) => x.d && Date.parse(x.d) < now - 30 * DAY);

async function loadFromTmdb(e, force, progress = () => {}) {
  const kept = epsCached(cacheId(e)), now = Date.now();
  if (kept && !force && now - kept.t < plainLifetime(e, kept)) return kept;
  const show = await tmdb("/tv/" + e.tmdb, {});
  const wanted = (show.seasons || []).filter((s) => s.season_number > 0 && s.season_number <= 60 && s.episode_count > 0);
  const last = Math.max(0, ...wanted.map((s) => s.season_number)), seasons = [], ask = [];
  for (const s of wanted) {
    const old = kept?.seasons.find((x) => x.n === s.season_number);
    if (!force && old && old.n !== last && old.eps.length === s.episode_count && settled(old, now)) seasons.push(old);
    else ask.push(s.season_number);
  }
  for (let i = 0; i < ask.length; i += AT_ONCE) {
    progress("Loading season " + ask[i] + (last > 1 ? " of " + last : "") + "…");
    seasons.push(...(await Promise.all(ask.slice(i, i + AT_ONCE).map(async (n) => {
      try { return fromTmdb(n, (await tmdb("/tv/" + e.tmdb + "/season/" + n, {})).episodes); }
      catch (error) {
        if (error.status === 404) return null;
        // The shared service refuses lookups added since it was last installed.
        if (error.status === 400) throw new Error("Episode lists aren’t switched on for this copy of Stubs yet. The film lookup service needs updating.");
        throw error;
      }
    }))).filter(Boolean));
  }
  const partial = wanted.some(s => seasons.find(season => season.n === s.season_number)?.eps.length !== s.episode_count);
  const out = { t: now, seasons: markUnaired(seasons, now), ...(partial ? { partial: true } : {}), ...(/^(ended|cancell?ed)$/i.test(show.status || "") ? { ended: true } : {}) };
  keepEps(cacheId(e), out);
  return out;
}

// TMDB is where lengths come from, whichever list the show uses.
export const hasLengths = (e) => !!epsCached(cacheId(e));
export const loadEpisodeLengths = (e) => loadFromTmdb(e, false);

// What to say when there is no way to load a list, or "" when there is.
export function episodeHelp(e) {
  if (viaOmdb(e) || (e.tmdb && canLookUp())) return "";
  return e.tmdb ? lookupHelp("load episodes") : "Edit this show and choose it from the search results to load its episodes.";
}
export { lookupTab };
export async function loadEpisodes(e, force = false, progress = () => {}) {
  const help = episodeHelp(e), plain = !!e.tmdb && canLookUp();
  if (help) {
    const kept = episodesOf(e);
    if (kept && !force) return kept;
    throw new Error(help);
  }
  if (viaOmdb(e)) {
    try {
      await loadEps(e.imdb, e.ns, force, progress, ratedLifetime(e));
      // Lengths can arrive afterwards. Nothing on screen waits for them.
      if (plain) void loadFromTmdb(e, false).catch(() => {});
      return episodesOf(e);
    } catch (error) {
      // Progress that follows OMDb's numbering must not be shown against another list.
      if (!plain || epsCached(e.imdb)) throw error;
    }
  }
  await loadFromTmdb(e, force, progress);
  return episodesOf(e);
}
