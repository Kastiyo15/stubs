// Where and with whom something was watched, and how a watchlist title is planned.
// All optional, and none of it is in what friends can be shown (stubs_shared_title).
import { freshTvProgress } from "./tv-log.js";
import { completedSeasonProgress } from "../features/progress.js";
import { today } from "./format.js";
import { all } from "./library.js";

export const PLACES = { cinema: "Cinema", home: "Home", elsewhere: "Elsewhere" };
export const PRIORITIES = { high: "High", normal: "Normal", low: "Low" };
const text = (v, most) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, most) : "");
export const okPeople = (list) => [...new Map((Array.isArray(list) ? list : []).map((x) => text(x, 40)).filter(Boolean).map((x) => [x.toLowerCase(), x])).values()].slice(0, 20);
// Only what has been filled in, so entries without any stay exactly as they were.
export function contextOf(e) {
  const place = Object.hasOwn(PLACES, e.place || "") ? e.place : "", via = place === "home" ? text(e.via, 40) : "", company = okPeople(e.company);
  return { ...(place ? { place } : {}), ...(via ? { via } : {}), ...(company.length ? { company } : {}) };
}
export function planOf(e) {
  const spot = Math.floor(Number(e.upnext));
  return { ...(e.prio === "high" || e.prio === "low" ? { prio: e.prio } : {}), ...(spot >= 1 && spot <= 1e6 ? { upnext: spot } : {}) };
}
export const contextText = (e) => [e.place === "home" ? (e.via ? "At home · " + e.via : "At home") : e.place === "cinema" ? "At the cinema" : e.place ? "Elsewhere" : "", e.company?.length ? "With " + e.company.join(", ") : ""].filter(Boolean);

// Names used before, most often first.
function counted(values) {
  const n = new Map();
  for (const v of values) { const k = v.toLowerCase(), old = n.get(k); n.set(k, { name: old?.name || v, n: (old?.n || 0) + 1 }); }
  return [...n.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((x) => x.name);
}
export const knownPeople = (rows = all()) => counted(rows.flatMap((e) => e.company || []));
export const knownServices = (rows = all()) => counted(rows.map((e) => e.via).filter(Boolean));

/* ---------- Up next ---------- */
export const queueOf = (rows) => rows.filter((e) => e.wl && e.upnext).sort((a, b) => a.upnext - b.upnext || a.added - b.added || String(a.id).localeCompare(String(b.id)));
export const lastPlace = (rows) => rows.reduce((n, e) => (e.wl && e.upnext > n ? e.upnext : n), 0) + 1;
// -> the entries to save so that the queue is exactly `ids`, in that order.
export function reorderQueue(rows, ids) {
  const spot = new Map(ids.map((id, i) => [id, i + 1])), out = [];
  for (const e of rows) {
    if (!e.wl || (e.upnext || 0) === (spot.get(e.id) || 0)) continue;
    const { upnext, ...rest } = e;
    out.push(spot.has(e.id) ? { ...rest, upnext: spot.get(e.id) } : rest);
  }
  return out;
}
// A watchlist entry turned into a viewing. It keeps its ID, as the full form does.
export function loggedFrom(e, { watched = today(), rating = 0, status = "", again = false, ...context } = {}, episodeData = null) {
  const { prio, upnext, ...rest } = e, st = e.kind === "tv" ? status || "watching" : "";
  const starting = st === "watching";
  const logged = { ...rest, ...(starting ? freshTvProgress() : {}), wl: false, watched: starting ? "" : watched, rating: starting ? 0 : rating, status: st, ongoing: starting, rewatch: again, ...contextOf(context) };
  return { ...logged, ...completedSeasonProgress(logged, episodeData) };
}
