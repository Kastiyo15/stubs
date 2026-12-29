// One month or year of watching, for its page and its share image.
// of: "2026" or "2026-10".
import { MONTHS } from "./constants.js";
import { today } from "./format.js";
import { countGoal, goalRange, goalTitle } from "./goals.js";
import { tally, titleGroups, uniq } from "./library.js";
import { isPrivate } from "./profile.js";
import { dayEvents, episodeViewings } from "./viewing-log.js";
import { PLACES } from "./viewing-context.js";
import { longestStreak } from "../stats/charts.js";

export const PERIOD = /^\d{4}(-(0[1-9]|1[0-2]))?$/;
export const isYear = (of) => of.length === 4;
export const summaryName = (of) => (isYear(of) ? of : MONTHS[+of.slice(5) - 1] + " " + of.slice(0, 4));
const pad = (n) => String(n).padStart(2, "0");
const daysIn = (of) => new Date(Date.UTC(+of.slice(0, 4), +of.slice(5), 0)).getUTCDate();

// Everything dated, worked out once and shared by every period.
// Viewings marked private count on your own page, and are left out of anything shared.
export function viewingLog(entries, lists = () => null, shared = false) {
  const every = entries.filter((e) => !e.wl), rows = shared ? every.filter((e) => !isPrivate(e)) : every;
  const episodes = episodeViewings(rows, lists), keys = new Map();
  for (const [key, group] of titleGroups(rows)) for (const e of group) keys.set(e, key);
  return { rows, lists, episodes, events: dayEvents(rows, episodes).map((x) => ({ ...x, key: x.key || keys.get(x.e) })), keys };
}
// Every year or month with something in it, oldest first.
export const periods = (log, months = false) => [...new Set(log.events.map((x) => x.watched.slice(0, months ? 7 : 4)))].sort();

// The numbers for the tiles. `until` stops part-way, to compare like with like.
function count(log, of, until = "9999") {
  const within = (d) => d.startsWith(of) && d <= until;
  const rows = log.rows.filter((e) => within(e.watched)), episodes = log.episodes.filter((x) => within(x.watched)), events = log.events.filter((x) => within(x.watched));
  const titles = uniq(rows, "rated", log.rows), films = titles.filter((e) => e.kind === "film");
  const shows = new Set([...rows.filter((e) => e.kind === "tv").map((e) => log.keys.get(e)), ...episodes.map((x) => x.key)]);
  const rated = titles.filter((e) => e.rating), minutes = rows.reduce((n, e) => n + (e.kind === "film" ? e.runtime : 0), 0) + episodes.reduce((n, x) => n + x.m, 0);
  return { rows, episodes, events, titles, rated, minutes, films: films.length, shows: shows.size, count: films.length + shows.size, hours: minutes ? Math.max(1, Math.round(minutes / 60)) : 0,
    average: rated.length ? rated.reduce((n, e) => n + e.rating, 0) / rated.length : 0, days: new Set(events.map((x) => x.watched)).size };
}
const distinct = (events) => new Set(events.map((x) => x.key)).size;
const most = (list, value) => list.reduce((a, x) => (value(x) > (a ? value(a) : 0) ? x : a), null);

export function summarise(log, of, { goals = [], now = today() } = {}) {
  const n = count(log, of), year = isYear(of), open = now.startsWith(of), before = year ? String(+of - 1) : "";
  // A year still going is compared with the same part of the one before.
  const until = open ? before + now.slice(4) : before + "-12-31", was = before && log.events.some((x) => x.watched.startsWith(before)) ? count(log, before, until) : null;
  const titles = [...n.titles, ...uniq(n.episodes.map((x) => x.e).filter((e, i, all) => all.indexOf(e) === i && !n.rows.some((r) => log.keys.get(r) === log.keys.get(e))), "latest", log.rows)];
  const bars = year ? MONTHS.map((name, i) => ({ of: of + "-" + pad(i + 1), label: name.slice(0, 3), name })) :
    [1, 8, 15, 22, 29].filter((d) => d <= daysIn(of)).map((d) => ({ from: of + "-" + pad(d), to: of + "-" + pad(Math.min(d + 6, daysIn(of))), label: d === Math.min(d + 6, daysIn(of)) ? String(d) : d + "–" + Math.min(d + 6, daysIn(of)) }));
  for (const b of bars) b.n = distinct(n.events.filter((x) => (b.of ? x.watched.startsWith(b.of) : x.watched >= b.from && x.watched <= b.to)));
  const perDay = new Map();
  for (const x of n.events) perDay.set(x.watched, (perDay.get(x.watched) || 0) + 1);
  const day = most([...perDay], (x) => x[1]), genres = tally(titles, "genres"), films = n.titles.filter((e) => e.kind === "film");
  const views = new Map();
  for (const e of n.rows) if (e.kind === "film") views.set(log.keys.get(e), (views.get(log.keys.get(e)) || 0) + 1);
  const again = most([...views].filter((x) => x[1] > 1), (x) => x[1]);
  const places = Object.keys(PLACES).map((k) => [PLACES[k], n.rows.filter((e) => e.place === k).length]).filter((x) => x[1]);
  const span = year ? "year" : "month";
  const reached = goals.filter((g) => g.span === span && (g.of ? g.of === of : true)).filter((g) => {
    const range = goalRange({ ...g, of }, now);
    return Date.parse(range.last + "T23:59:59") >= g.made && countGoal(g, range, log.rows, log.lists).done >= g.target;
  }).map((g) => goalTitle({ ...g, of }, now));
  const person = (field) => { const p = tally(titles, field)[0]; return p && p.n > 1 ? { name: p.name, n: p.n } : null; };
  return {
    of, year, open, name: summaryName(of), ...n, first: n.events[0]?.watched || "", last: n.events.at(-1)?.watched || "",
    was: was && { of: before, films: was.films, shows: was.shows, episodes: was.episodes.length, hours: was.hours, until: open ? until : "" }, bars,
    best: n.rated.slice().sort((a, b) => b.rating - a.rating || Number(b.liked) - Number(a.liked) || b.last.localeCompare(a.last)),
    busiest: year ? most(bars, (b) => b.n) : day && { date: day[0], n: day[1] }, streak: longestStreak(n.events.map((x) => x.watched)),
    genre: genres[0] || null, loved: genres.filter((g) => g.r >= 3).sort((a, b) => b.sum / b.r - a.sum / a.r || b.n - a.n)[0] || null,
    actor: person("cast"), director: person("directors"), rewatches: n.rows.filter((e) => e.rewatch).length,
    again: again && { e: n.rows.find((e) => log.keys.get(e) === again[0]), n: again[1] },
    longest: most(films, (e) => e.runtime), places, reached,
  };
}
