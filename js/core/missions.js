// Three missions a month, the same for everyone. Like the rest of XP they are worked
// out from the library, so past months are looked at again each time: never change what
// a mission counts or which month it belongs to once it has been used. Add new ones
// with their own id. The words and pictures are in js/components/level-pages.js.
import { today } from "./format.js";
import { isCompleted, keyer } from "./library.js";
import { okDate } from "./validation.js";

export const FIRST_MONTH = "2027-01";
const EASY = ["films", "days", "ratings"];
const HARDER = [["old", "watchlist"], ["country", "again"], ["long", "animation"], ["finish", "decades"], ["documentary", "language"], ["genres", "review"]];
// Month 0 is the first one. The easy one moves on again every six months.
export const missionsOf = (n) => [HARDER[n % 6][0], EASY[(n + Math.floor(n / 6)) % 3], HARDER[n % 6][1]];

const day = (ms) => { const d = new Date(ms); return ms > 0 && Number.isFinite(d.getTime()) ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") : ""; };
const film = (x) => x.e.kind === "film";
const genre = (name) => [1, (x) => film(x) && x.e.genres.includes(name) && [x.key]];
// How many, and what one viewing adds towards it: a list of things that each count once.
// A viewing is { e, key, watched, n }, where n is there for a single episode.
const RULES = {
  films: [3, (x) => film(x) && [x.key]],
  days: [4, (x) => [x.watched]],
  ratings: [3, (x) => x.e.rating > 0 && [x.key]],
  old: [1, (x) => film(x) && x.e.year > 0 && x.e.year < 1990 && [x.key]],
  // A logged title keeps the day it was added to the watchlist.
  watchlist: [1, (x) => film(x) && !x.e.rewatch && day(x.e.added) && day(x.e.added) < x.watched && [x.key]],
  country: [1, (x, first) => x.e.countries.filter((c) => first.get(c) === x.watched)],
  again: [1, (x, first) => film(x) && (x.e.rewatch || first.get(x.key) < x.watched) && [x.key]],
  long: [1, (x) => film(x) && x.e.runtime >= 150 && [x.key]],
  animation: genre("Animation"),
  finish: [1, (x) => !film(x) && !x.n && isCompleted(x.e) && [x.key]],
  decades: [3, (x) => film(x) && x.e.year > 0 && [Math.floor(x.e.year / 10)]],
  documentary: genre("Documentary"),
  language: [1, (x) => film(x) && x.e.originalLanguage && x.e.originalLanguage !== "en" && [x.key]],
  genres: [5, (x) => x.e.genres],
  review: [1, (x) => x.e.review.trim() && [x.key]],
};
const at = (month) => +month.slice(0, 4) * 12 + +month.slice(5, 7) - 1;
// seen: entries that aren't on the watchlist. episodes: from episodeViewings.
// -> one list for each month since the first: [{ id, key, of, have, date }].
export function allMissions(seen, episodes, now = today().slice(0, 7)) {
  const key = keyer(seen), first = new Map(), months = new Map(), dated = new Set(episodes.map((x) => x.key));
  const logs = [...seen.map((e) => ({ e, key: key(e), watched: okDate(e.watched) || "" })), ...episodes].sort((a, b) => a.watched.localeCompare(b.watched));
  for (const x of logs) {
    // A show still being watched can have no date of its own, only its episodes'.
    if (!x.watched && dated.has(x.key)) continue;
    for (const name of [x.key, ...x.e.countries]) if (!first.has(name)) first.set(name, x.watched);
    const month = x.watched.slice(0, 7);
    if (month >= FIRST_MONTH) months.set(month, [...(months.get(month) || []), x]);
  }
  return Array.from({ length: Math.max(0, at(now) - at(FIRST_MONTH) + 1) }, (_, i) => {
    const n = at(FIRST_MONTH) + i, month = Math.floor(n / 12) + "-" + String(n % 12 + 1).padStart(2, "0");
    return missionsOf(i).map((id) => {
      const [of, counts] = RULES[id], had = new Set();
      let date = "";
      for (const x of months.get(month) || []) for (const v of counts(x, first) || []) if (!had.has(v)) { had.add(v); if (had.size === of) date = x.watched; }
      return { id, key: month + ":" + id, of, have: Math.min(of, had.size), date };
    });
  });
}
