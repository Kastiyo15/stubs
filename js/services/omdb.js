import { EPS } from "../core/constants.js";
import { appState } from "../core/state.js";
import { net } from "./network.js";

/* ---------- IMDb episode ratings (via OMDb) ---------- */
async function omdb(params) {
  const u = new URL("https://www.omdbapi.com/");
  u.searchParams.set("apikey", appState.config.omdb.trim());
  for (const p in params) u.searchParams.set(p, params[p]);
  const r = await net(u, undefined, "OMDb");
  if (!r.ok) throw new Error("OMDb error " + r.status + ".");
  const j = await r.json();
  if (j.Response === "False") throw new Error(j.Error || "OMDb had no answer.");
  return j;
}

function epsCache(id) {
  try {
    return JSON.parse(localStorage.getItem(EPS + id) || "null");
  } catch (e) {
    return null;
  }
}

async function loadEps(imdb, ns, force, progress, lifetime = 14 * 864e5) {
  const c = epsCache(imdb);
  if (c && !force && Date.now() - c.t < lifetime) return c;
  const seasons = [];
  let total = ns || 0;
  for (let s = 1; s <= (total || 1) && s <= 40; s++) {
    progress("Loading season " + s + (total ? " of " + total : "") + "…");
    let j;
    try {
      j = await omdb({ i: imdb, Season: s });
    } catch (e) {
      if (s > 1 && /not found/i.test(e.message)) continue;
      throw e;
    }
    total = Math.min(40, Math.max(total || 1, parseInt(j.totalSeasons, 10) || 1));
    seasons.push({
      n: s,
      eps: (j.Episodes || []).map((x) => ({
        e: parseInt(x.Episode, 10) || 0,
        t: x.Title || "",
        d: x.Released || "",
        r: parseFloat(x.imdbRating) || 0,
      })),
    });
  }
  const out = { t: Date.now(), seasons, ...(seasons.length !== total ? { partial: true } : {}) };
  keepEps(imdb, out);
  return out;
}

function keepEps(id, data) {
  epsMemo.set(id, data);
  try {
    localStorage.setItem(EPS + id, JSON.stringify(data));
  } catch (e) {}
}

const epsMemo = new Map();

function epsCached(imdb) {
  if (!epsMemo.has(imdb)) epsMemo.set(imdb, epsCache(imdb));
  return epsMemo.get(imdb);
}

export { epsCached, keepEps, loadEps, omdb };
