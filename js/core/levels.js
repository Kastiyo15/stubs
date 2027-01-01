// Levels and XP. All of it is worked out from the library each time, like badges, so
// nothing is saved and removing an entry takes its XP away. Takes plain rows.
// Episode lists and franchises are left out on purpose: lists are kept by each
// device and franchises can be made by hand, and the level must be the same everywhere.
import { earnedBadges, metalOf, workOutBadges } from "./badges.js";
import { today } from "./format.js";
import { isCompleted, titleGroups } from "./library.js";
import { readPreferenceRaw } from "./preference-store.js";
import { allEpisodeTime, episodeViewings } from "./viewing-log.js";

const METAL = { copper: 100, silver: 250, gold: 500, holo: 1000 }, ONE_OFF = 250;
// What earns XP: [name, XP for each].
export const SOURCES = { films: ["New films", 100], episodes: ["Episodes", 20], shows: ["Shows finished", 100], badges: ["Badges"], ratings: ["Ratings", 10], rewatches: ["Film rewatches", 50], reviews: ["Reviews", 30] };
// [first level, name, the badge picture in its globe]
export const RANKS = [[1, "Extra", "popcorn"], [5, "Walk-on", "three"], [10, "Supporting role", "laugh"], [20, "Co-star", "camera"], [35, "Lead", "mic"], [50, "Headliner", "medal"], [75, "Director", "chair"], [100, "Legend", "crown"], [150, "Hall of Fame", "temple"]];
// Each level takes a little more than the last, up to 1,000 XP. There is no top level.
export const costOf = (level) => Math.min(1000, 100 + 25 * (level - 1));

export const hideLevels = () => readPreferenceRaw("hidelevels") === "1";
const days = (list) => [...new Set(list.map((e) => e.watched).filter(Boolean))].sort();

// rows: every entry. -> { total, from: { source: XP }, months: { "2026-12": XP } }.
// Ratings and reviews have no day of their own, so they count on the day of the viewing.
export function workOutXp(rows) {
  const from = Object.fromEntries(Object.keys(SOURCES).map((k) => [k, 0])), months = {};
  let total = 0;
  const add = (source, day, xp = SOURCES[source][1]) => {
    total += xp;
    from[source] += xp;
    if (day) months[day.slice(0, 7)] = (months[day.slice(0, 7)] || 0) + xp;
  };
  const seen = rows.filter((e) => !e.wl);
  for (const group of titleGroups(seen).values()) {
    const rated = group.filter((e) => e.rating > 0), written = group.filter((e) => e.review.trim()), done = group.filter(isCompleted);
    if (group[0].kind === "film") {
      // A viewing with no date came first, so every dated one after it is a rewatch.
      const on = group.some((e) => !e.watched) ? ["", ...days(group)] : days(group);
      on.forEach((day, i) => add(i ? "rewatches" : "films", day));
    } else if (done.length) add("shows", days(done)[0]);
    if (rated.length) add("ratings", days(rated)[0]);
    if (written.length) add("reviews", days(written)[0]);
  }
  const episodes = episodeViewings(seen), firsts = episodes.filter((x) => !x.again);
  for (const x of firsts) add("episodes", x.watched);
  for (let n = allEpisodeTime(seen, episodes).watched - firsts.length; n > 0; n--) add("episodes", "");
  for (const b of earnedBadges(workOutBadges(rows))) add("badges", b.date, b.family ? METAL[metalOf(b)] : ONE_OFF);
  return { total, from, months };
}
export const thisMonth = (xp) => xp.months[today().slice(0, 7)] || 0;

// Where a total of XP stands. next is null once the last rank is reached.
export function levelFor(total) {
  let level = 1, into = total;
  while (into >= costOf(level)) into -= costOf(level++);
  const cost = costOf(level), at = RANKS.findLastIndex(([from]) => level >= from);
  return { level, into, cost, left: cost - into, share: into / cost, rank: at, next: RANKS[at + 1] || null };
}
// What a change was worth, or null when it was worth nothing. `peak` is the highest
// level already reached, so undoing a removal doesn't celebrate the same level twice.
export function gained(before, now, peak = 0) {
  const xp = now.total - before.total, at = levelFor(now.total), old = levelFor(before.total);
  return xp > 0 ? { xp, at, up: at.level > Math.max(old.level, peak), ranked: at.rank > old.rank } : null;
}
