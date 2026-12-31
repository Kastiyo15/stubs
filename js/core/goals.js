// Viewing goals: what counts towards one, and whether it is on pace.
// { id, count, target, span, of, genre, franchise, again, made }
// count: film | tv | episode | hour | franchise. span: year | month, or "" for a franchise.
// of: "2027" or "2027-05", or "" to start afresh every year or month.
import { GENRES, MONTHS } from "./constants.js";
import { episodeHistory } from "./episode-dates.js";
import { isCompleted, titleGroups } from "./library.js";

const COUNTS = ["film", "tv", "episode", "hour", "franchise"], DAY = 864e5, MOST = 100;
const pad = (n) => String(n).padStart(2, "0");
export function normGoal(g) {
  if (!g || typeof g !== "object" || typeof g.id !== "string" || !g.id || g.id.length > 80 || !COUNTS.includes(g.count)) return null;
  const base = { id: g.id, count: g.count, made: Number(g.made) || 0 };
  if (g.count === "franchise") return typeof g.franchise === "string" && g.franchise ? { ...base, target: 0, span: "", of: "", genre: "", franchise: g.franchise, name: String(g.name || "").slice(0, 200), again: false } : null;
  const target = Math.floor(Number(g.target)), of = String(g.of || "");
  if (!(target >= 1 && target <= 99999) || !["year", "month"].includes(g.span)) return null;
  if (of && !(g.span === "year" ? /^\d{4}$/ : /^\d{4}-(0[1-9]|1[0-2])$/).test(of)) return null;
  return { ...base, target, span: g.span, of, genre: GENRES.includes(g.genre) ? g.genre : "", franchise: "", name: "", again: g.count !== "hour" && g.count !== "tv" && !!g.again };
}
// Two devices can both have edited a goal, which leaves two copies. The last one wins.
export const normGoals = (list) => [...new Map((Array.isArray(list) ? list : []).map(normGoal).filter(Boolean).map((g) => [g.id, g])).values()].slice(-MOST);

// The year or month being counted, or null for a goal with no dates.
export function goalRange(g, now) {
  if (!g.span) return null;
  const of = g.of || now.slice(0, g.span === "year" ? 4 : 7), [y, m] = of.split("-").map(Number);
  return g.span === "year" ? { of, first: y + "-01-01", last: y + "-12-31" } : { of, first: of + "-01", last: of + "-" + pad(new Date(Date.UTC(y, m, 0)).getUTCDate()) };
}
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// rows: every entry. lengths(entry) -> its episode list, or null.
// -> { done, unknown }: unknown is how many viewings have no length to add up.
export function countGoal(g, range, rows, lengths = () => null) {
  const within = (d) => !!d && d >= range.first && d <= range.last;
  let done = 0, unknown = 0;
  for (const group of titleGroups(rows.filter((e) => !e.wl)).values()) {
    const kind = group[0].kind;
    if (g.genre && !group.some((e) => e.genres.includes(g.genre))) continue;
    if (kind === "film" && (g.count === "film" || g.count === "hour")) {
      const seen = group.filter((e) => within(e.watched));
      if (g.count === "film") done += g.again ? seen.length : Math.min(1, seen.length);
      else for (const e of seen) {
        const length = e.runtime || group.find((x) => x.runtime)?.runtime || 0;
        if (length) done += length; else unknown++;
      }
    }
    if (kind !== "tv") continue;
    if (g.count === "tv" && group.some((e) => isCompleted(e) && within(e.watched))) done++;
    if (g.count !== "episode" && g.count !== "hour") continue;
    // Entries for the same show can hold the same episode, so each day is taken once.
    const seen = new Set();
    for (const e of group) for (const x of episodeHistory(e)) if (within(x.date)) seen.add(x.s + "." + x.n + (g.count === "hour" || g.again ? " " + x.date : ""));
    if (g.count === "episode") { done += seen.size; continue; }
    if (!seen.size) continue;
    const known = new Map();
    for (const e of group) for (const s of lengths(e)?.seasons || []) for (const x of s.eps) if (x.m) known.set(s.n + "." + x.e, x.m);
    for (const key of seen) { const length = known.get(key.split(" ")[0]); if (length) done += length; else unknown++; }
  }
  return { done: g.count === "hour" ? Math.floor(done / 6) / 10 : done, unknown };
}

// today isn't over, so an even pace only expects the days before it.
export function goalPace(g, range, done, now) {
  const all = days(range.first, range.last) + 1, gone = Math.max(0, Math.min(all, days(range.first, now))), left = all - gone;
  const state = done >= g.target ? "reached" : now > range.last ? "ended" : now < range.first ? "waiting" : "open", expected = g.target * gone / all;
  const gap = done - Math.floor(expected);
  return { state, left, starts: Math.max(0, days(now, range.first)), at: state === "open" ? gone / all : null,
    ahead: state === "open" && gap >= 1 ? Math.floor(gap) : 0, behind: state === "open" && gap < 0 ? Math.ceil(-gap) : 0,
    aWeek: state === "open" ? Math.max(1, Math.ceil((g.target - done) * 7 / Math.max(7, left))) : 0 };
}

// How a goal has gone so far: [share of the period gone, amount done], at up to 27 points.
export function goalTrail(g, range, rows, lengths, now) {
  const all = days(range.first, range.last) + 1, gone = Math.min(all, days(range.first, now) + 1);
  if (gone < 1) return [];
  const step = Math.max(1, Math.ceil(all / 26)), out = [[0, 0]];
  for (let d = step; d < gone + step; d += step) {
    const n = Math.min(d, gone), last = new Date(Date.parse(range.first) + (n - 1) * DAY).toISOString().slice(0, 10);
    out.push([n / all, countGoal(g, { ...range, last }, rows, lengths).done]);
  }
  return out;
}
// What it takes to get there from the start, as [how many, "week" | "month" | "day"].
export function goalRate(g, range) {
  const all = days(range.first, range.last) + 1, week = (g.target * 7) / all;
  return week > 7 ? [Math.ceil(week / 7), "day"] : week > 0.75 || g.span === "month" ? [Math.ceil(week), "week"] : [Math.ceil((g.target * 30.4) / all), "month"];
}

export const periodName = (of, now) => (of.length === 4 ? of : MONTHS[+of.slice(5) - 1] + (of.slice(0, 4) === now.slice(0, 4) ? "" : " " + of.slice(0, 4)));
export function goalTitle(g, now) {
  if (g.count === "franchise") return "Finish " + (g.name || "a franchise");
  const n = g.target, one = n === 1, genre = g.genre.toLowerCase();
  const what = g.count === "hour" ? (one ? "hour" : "hours") + (genre ? " of " + genre : "") : (genre ? genre + " " : "") + { film: "film", tv: "show", episode: "episode" }[g.count] + (one ? "" : "s");
  return n.toLocaleString("en-GB") + " " + what + " " + (g.of ? "in " + periodName(g.of, now) : "every " + g.span);
}
export const goalOver = (g, now) => !!g.of && goalRange(g, now).last < now;
