// When each episode was watched: "season.episode" -> its dates, oldest first, with a
// space between them. Kept as short text because a long series has hundreds.
// An episode can be watched without a date, and a date never makes one watched.
import { today } from "./format.js";
import { okDate } from "./validation.js";
import { epDone, parseSeasons } from "../features/progress.js";

export const EPISODE_KEY = /^\d{1,2}\.\d{1,3}$/;
const MOST = 20;
export const okDates = (v) => [...new Set((Array.isArray(v) ? v : String(v || "").split(" ")).map(okDate).filter(Boolean))].sort().slice(-MOST).join(" ");
export const datesOf = (e, s, n) => (e.epd?.[s + "." + n] || "").split(" ").filter(Boolean);
export function setDates(e, s, n, dates) {
  const text = okDates(dates);
  e.epd = { ...e.epd };
  if (text) e.epd[s + "." + n] = text;
  else delete e.epd[s + "." + n];
}
// A day somebody could have watched something on. A half-typed year isn't one.
export const canBeWatchedOn = (v) => !!okDate(v) && v >= "1930-01-01" && v <= today();
const seasonKeys = (e, s) => Object.keys(e.epd || {}).filter((k) => k.startsWith(s + "."));
export const datedInSeason = (e, s) => seasonKeys(e, s).length;
export function clearSeasonDates(e, s) {
  const gone = seasonKeys(e, s);
  if (gone.length) e.epd = Object.fromEntries(Object.entries(e.epd).filter(([k]) => !gone.includes(k)));
}
// -> [{ s, n, date, again }], newest first. Leaves out episodes since marked unwatched.
export function episodeHistory(e) {
  const seasons = e.sel instanceof Set ? e.sel : parseSeasons(e.seasons), out = [];
  for (const key of Object.keys(e.epd || {})) {
    const [s, n] = key.split(".").map(Number);
    if (epDone(e, seasons, s, n)) datesOf(e, s, n).forEach((date, i) => out.push({ s, n, date, again: i > 0 }));
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.s - a.s || b.n - a.n);
}
