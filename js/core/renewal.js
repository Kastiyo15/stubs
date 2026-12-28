// Which titles are due to be looked up again, and what a fresh answer changes.
import { seasonInfo } from "./season-data.js";
import { locationFromResult } from "./title-location.js";
import { safeImg } from "./validation.js";

// In days. A full account (20,000 titles) still gets through inside six months.
export const RENEW_AFTER = 120, PER_DAY = 400;
export const lookupName = (x) => (x.kind === "tv" ? "tv/" : "movie/") + x.tmdb;
export const linked = (x) => Number.isSafeInteger(x?.tmdb) && x.tmdb > 0;
export const dayOf = (now) => Math.floor(now / 864e5);

// Titles whose details are due, longest wait first. Unknown dates come first.
export function dueTitles(store, at, now = Date.now()) {
  const checked = new Map();
  const add = (x, since) => {
    if (!linked(x)) return;
    const key = lookupName(x), day = Math.max(Number(at[key]) || 0, dayOf(Number(since) || 0));
    checked.set(key, Math.min(checked.get(key) ?? Infinity, day));
  };
  for (const e of store.entries) add(e, e.added);
  for (const l of store.lists) for (const x of l.items || []) add(x, 0);
  return [...checked].filter(([, day]) => day <= dayOf(now) - RENEW_AFTER || day > dayOf(now)).sort((a, b) => a[1] - b[1]).map(([key]) => key);
}
// The changes one fresh answer calls for: { entries, lists }, whole records.
// `gone` holds artwork paths that no longer load.
export function renewed(store, key, data, gone = new Set()) {
  const mine = (x) => linked(x) && lookupName(x) === key, tv = key.startsWith("tv/");
  const art = { po: safeImg(data.poster_path), bd: safeImg(data.backdrop_path) };
  const artwork = (x) => Object.fromEntries(["po", "bd"].filter((k) => x[k] && gone.has(x[k]) && art[k]).map((k) => [k, art[k]]));
  const { originalLanguage } = locationFromResult(data);
  const entries = store.entries.filter(mine).flatMap((e) => {
    const patch = artwork(e);
    // Countries, spoken languages, cast and the rest can be edited, so they stay.
    if (originalLanguage && originalLanguage !== e.originalLanguage) patch.originalLanguage = originalLanguage;
    const seasons = {};
    if (tv && seasonInfo(seasons, data) && JSON.stringify(seasons.availableSeasons) !== JSON.stringify(e.availableSeasons)) Object.assign(patch, seasons);
    return Object.keys(patch).length ? [{ ...e, ...patch }] : [];
  });
  const lists = store.lists.flatMap((l) => {
    let changed = false;
    const items = (l.items || []).map((x) => {
      const patch = mine(x) ? artwork(x) : {};
      if (!Object.keys(patch).length) return x;
      changed = true;
      return { ...x, ...patch };
    });
    return changed ? [{ ...l, items }] : [];
  });
  return { entries, lists };
}
