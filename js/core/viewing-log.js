// Everything watched on a day: films, shows logged with a date, and dated episodes.
// Statistics and summaries count from here, so they always agree.
import { today } from "./format.js";
import { episodeHistory } from "./episode-dates.js";
import { newestFirst, titleGroups } from "./library.js";
import { epDone, parseSeasons } from "../features/progress.js";

const lengthsOf = (group, lists) => {
  const known = new Map();
  for (const e of group) for (const s of lists(e)?.seasons || []) for (const x of s.eps) if (x.m) known.set(s.n + "." + x.e, x.m);
  return known;
};
// rows: entries that aren't on the watchlist. lists(entry) -> its episode list, or null.
// -> [{ e, key, s, n, watched, again, m }], oldest first. e is the show's latest entry.
// Entries for the same show can hold the same episode, so each day is taken once.
export function episodeViewings(rows, lists = () => null) {
  const out = [];
  for (const [key, group] of titleGroups(rows.filter((e) => e.kind === "tv"))) {
    const seen = new Map();
    for (const e of group) for (const x of episodeHistory(e)) seen.set(x.s + "." + x.n + " " + x.date, x);
    if (!seen.size) continue;
    const known = lengthsOf(group, lists), had = new Set(), e = [...group].sort(newestFirst)[0];
    for (const x of [...seen.values()].sort((a, b) => a.date.localeCompare(b.date) || a.s - b.s || a.n - b.n)) {
      const ep = x.s + "." + x.n;
      out.push({ e, key, s: x.s, n: x.n, watched: x.date, again: had.has(ep), m: known.get(ep) || 0 });
      had.add(ep);
    }
  }
  return out.sort((a, b) => a.watched.localeCompare(b.watched));
}
// Logging a show on the day its last episode was watched is one evening, not two viewings.
export function dayEvents(rows, episodes) {
  const covered = new Set(episodes.map((x) => x.key + " " + x.watched)), out = [];
  for (const [key, group] of titleGroups(rows)) for (const e of group) if (e.watched && !(e.kind === "tv" && covered.has(key + " " + e.watched))) out.push({ watched: e.watched, e });
  return [...out, ...episodes].sort((a, b) => a.watched.localeCompare(b.watched));
}
// Time spent on every episode ever ticked, dated or not, plus dated rewatches.
export function allEpisodeTime(rows, episodes, lists = () => null) {
  let minutes = 0, unknown = 0, watched = 0, undated = 0;
  const dated = new Map();
  for (const x of episodes) { if (!dated.has(x.key)) dated.set(x.key, []); dated.get(x.key).push(x); }
  for (const [key, group] of titleGroups(rows.filter((e) => e.kind === "tv"))) {
    const known = lengthsOf(group, lists), eps = new Set();
    for (const e of group) {
      const seasons = parseSeasons(e.seasons);
      for (const [s, nums] of Object.entries(e.eps)) for (const n of nums) eps.add(+s + "." + n);
      for (const [s, last] of Object.entries(e.sn)) if (seasons.has(+s)) for (let n = 1; n <= last; n++) eps.add(+s + "." + n);
      for (const s of lists(e)?.seasons || []) for (const x of s.eps) if (!x.u && (!x.d || x.d <= today()) && epDone(e, seasons, s.n, x.e)) eps.add(s.n + "." + x.e);
    }
    const mine = dated.get(key) || [], withDate = new Set(mine.map((x) => x.s + "." + x.n));
    for (const x of mine) eps.add(x.s + "." + x.n);
    for (const ep of eps) { if (known.has(ep)) minutes += known.get(ep); else unknown++; if (!withDate.has(ep)) undated++; }
    for (const x of mine) if (x.again) { if (x.m) minutes += x.m; else unknown++; }
    watched += eps.size;
  }
  return { minutes, unknown, watched, undated };
}

/* ---------- the watchlist ---------- */
const day = (ms) => { const d = new Date(ms); return ms > 0 && Number.isFinite(d.getTime()) ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") : ""; };
const gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const middle = (list) => { const a = list.slice().sort((x, y) => x - y), i = a.length >> 1; return !a.length ? null : a.length % 2 ? a[i] : Math.round((a[i - 1] + a[i]) / 2); };
// A title that is logged keeps the day it was added, so one watched on a later day than
// it was added came from the watchlist. Titles taken off without watching leave no trace.
export function watchlistInsights(rows, now = today()) {
  const waiting = rows.filter((e) => e.wl), films = waiting.filter((e) => e.kind === "film"), timed = films.filter((e) => e.runtime);
  const from = rows.filter((e) => !e.wl && !e.rewatch && e.watched && day(e.added) && day(e.added) < e.watched);
  const y = +now.slice(0, 4), m = +now.slice(5, 7), months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(y, m - 12 + i, 1)).toISOString().slice(0, 7));
  const added = [...waiting, ...from].map((e) => day(e.added)).filter(Boolean);
  const aged = waiting.filter((e) => day(e.added)).map((e) => ({ e, days: Math.max(0, gap(day(e.added), now)) })).sort((a, b) => b.days - a.days || a.e.title.localeCompare(b.e.title));
  const genres = new Map();
  for (const e of waiting) for (const g of new Set(e.genres)) genres.set(g, (genres.get(g) || 0) + 1);
  return { titles: waiting.length, films: films.length, shows: waiting.length - films.length, minutes: timed.reduce((n, e) => n + e.runtime, 0), untimed: films.length - timed.length,
    aged, wait: middle(aged.map((x) => x.days)), genres: [...genres].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
    lengths: [["Under 90 min", "short", timed.filter((e) => e.runtime < 90).length], ["90–119 min", "medium", timed.filter((e) => e.runtime >= 90 && e.runtime < 120).length], ["2 hours or more", "long", timed.filter((e) => e.runtime >= 120).length]],
    watched: from.length, took: middle(from.map((e) => gap(day(e.added), e.watched))),
    months: months.map((k) => ({ k, added: added.filter((d) => d.startsWith(k)).length, watched: from.filter((e) => e.watched.startsWith(k)).length })) };
}
