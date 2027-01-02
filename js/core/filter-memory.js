// Filters survive a reload within the same browser tab (sessionStorage), so a
// stale filter never hides titles in a later visit. Search text is not kept.
import { scopedKey } from "./library-scope.js";
import { FILTERS } from "./title-filters.js";
import { ui } from "./state.js";

const KEY = scopedKey("filters");
const oneOf = (list) => (v) => list.includes(v);
const flag = (v) => typeof v === "boolean";
const text = (v) => typeof v === "string" && v.length < 80;
const extra = (v) => v && typeof v === "object" && !Array.isArray(v) && Object.entries(v).every(([k, x]) => k in FILTERS && text(x));
const SCHEMA = {
  kind: oneOf(["all", "film", "tv"]), liked: flag, fav: flag, watching: flag,
  fy: text, fm: oneOf(["all", ...Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"))]),
  fr: oneOf(["any", "4", "3", "un"]), diaryLog: oneOf(["all", "titles", "episodes"]), extra,
  seenkind: oneOf(["all", "film", "tv"]), seenstatus: oneOf(["all", "logged", "unlogged"]), seenextra: extra,
  wkind: oneOf(["all", "film", "tv"]), wgenre: text, wextra: extra,
  collectionFilter: oneOf(["all", "in-progress", "completed", "not-started", "watchlisted"]),
  franchiseFilter: oneOf(["all", "in-progress", "completed", "not-started"]),
};
const DETAIL = { kind: oneOf(["all", "film", "tv"]), genre: text, extra, filter: oneOf(["all", "watched", "unwatched", "completed", "unfinished", "remaining", "watchlist", "upcoming"]) };

function read() {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}
function write(v) {
  try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch {}
}
function pick(source, schema) {
  const out = {};
  for (const [k, ok] of Object.entries(schema)) if (k in source && ok(source[k])) out[k] = source[k];
  return out;
}

function restoreFilters() {
  Object.assign(ui, pick(read(), SCHEMA));
}
function rememberFilters() {
  write({ ...read(), ...pick(ui, SCHEMA) });
}
// Per-list filters on a Custom or Smart List detail page.
function restoreDetailFilters(id) {
  return pick(read().detail?.[id] || {}, DETAIL);
}
function rememberDetailFilters(id, state) {
  const all = read();
  write({ ...all, detail: { ...all.detail, [id]: pick(state, DETAIL) } });
}

export { rememberDetailFilters, rememberFilters, restoreDetailFilters, restoreFilters };
