// Looks up release dates for the calendar, a few at a time, and keeps them on this
// device so the page works offline. They make way for the diary if storage is full.
import { today } from "../core/format.js";
import { regionCode } from "../core/region.js";
import { filmDates, openSeasons, showSeasons } from "../core/releases.js";
import { okDate } from "../core/validation.js";
import { fromTmdb } from "./episodes.js";
import { lookupPause } from "./film-access.js";
import { tmdb } from "./tmdb.js";

const FRESH = 20 * 3600000, memory = new Map();
const keyOf = (e) => "stubs:air:" + (e.kind === "tv" ? "tv" : "movie") + ":" + e.tmdb;
export function keptDates(e) {
  const key = keyOf(e);
  if (!memory.has(key)) {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(key)); } catch {}
    memory.set(key, v?.at ? v : null);
  }
  const v = memory.get(key);
  return v && (e.kind === "tv" || v.region === regionCode()) ? v : null;
}
const keep = (e, v) => {
  memory.set(keyOf(e), v);
  try { localStorage.setItem(keyOf(e), JSON.stringify(v)); } catch {}
};
export const needsCheck = ({ e, episodes }, now = Date.now()) => {
  const v = keptDates(e);
  return !v || now - v.at > FRESH || now < v.at - 60000 || (episodes && !v.episodes);
};

async function check({ e, episodes }) {
  const at = Date.now(), region = regionCode();
  if (e.kind === "film") return keep(e, { at, region, film: filmDates(await tmdb("/movie/" + e.tmdb, { append_to_response: "release_dates" }), region) });
  const show = await tmdb("/tv/" + e.tmdb, {}), seasons = showSeasons(show);
  if (!episodes) return keep(e, { at, seasons });
  const rows = [], since = today().slice(0, 8) + "01";
  for (const n of openSeasons(show, today())) {
    await lookupPause(120);
    const season = fromTmdb(n, (await tmdb("/tv/" + e.tmdb + "/season/" + n, {})).episodes);
    for (const x of season.eps) if (okDate(x.d) && x.d >= since) rows.push([n, x.e, x.d, x.t]);
  }
  keep(e, { at, seasons, episodes: rows });
}

let running = null;
export const checking = () => running;
// Checks every title that is due. `changed` is called as answers arrive, `wanted`
// says whether anyone is still looking. Several failures in a row end it.
export function checkReleases(titles, { force = false, changed = () => {}, wanted = () => true } = {}) {
  if (running) return running.done;
  const due = titles.filter((t) => force || needsCheck(t));
  if (!due.length) return Promise.resolve({ checked: 0, failed: 0, error: "" });
  const state = (running = { at: 0, of: due.length });
  state.done = (async () => {
    let failed = 0, inARow = 0, error = "";
    for (const title of due) {
      if (!wanted()) break;
      try { await check(title); inARow = 0; }
      catch (e) {
        // A title TMDB has dropped has no dates, and is not worth asking about again today.
        if (e.status === 404) keep(title.e, { at: Date.now(), region: regionCode(), film: {}, seasons: [], episodes: [] });
        else { failed++; error = e.message; if (e.status === 429 || ++inARow >= 3) break; }
      }
      state.at++;
      changed();
      await lookupPause(120);
    }
    return { checked: state.at, failed, error };
  })().finally(() => { running = null; });
  return state.done;
}
