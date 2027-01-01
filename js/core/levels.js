// Levels and XP. All of it is worked out from the library each time, like badges, so
// nothing is saved and removing an entry takes its XP away. Takes plain rows.
// Episode lists and franchises are left out on purpose: lists are kept by each
// device and franchises can be made by hand, and the level must be the same everywhere.
import { earnedBadges, metalOf, shareableRows, workOutBadges } from "./badges.js";
import { RANKS, SOURCES } from "../data/ranks.js";
import { today } from "./format.js";
import { isCompleted, titleGroups } from "./library.js";
import { allMissions } from "./missions.js";
import { readPreferenceRaw } from "./preference-store.js";
import { allEpisodeTime, episodeViewings } from "./viewing-log.js";

const METAL = { copper: 100, silver: 250, gold: 500, holo: 1000 }, ONE_OFF = 250;
// Each level takes a little more than the last, up to 1,000 XP. There is no top level.
export const costOf = (level) => Math.min(1000, 100 + 25 * (level - 1));

export const hideLevels = () => readPreferenceRaw("hidelevels") === "1";
const days = (list) => [...new Set(list.map((e) => e.watched).filter(Boolean))].sort();

// rows: every entry. -> { total, from: { source: XP }, months: { "2026-12": XP },
// missions: this month's, done: ids of every finished one }.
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
  const missions = allMissions(seen, episodes), finished = missions.flat().filter((m) => m.have >= m.of);
  for (const m of finished) add("missions", m.date);
  return { total, from, months, missions: missions.at(-1) || [], done: finished.map((m) => m.key) };
}
export const monthNow = () => today().slice(0, 7);
// What friends may know: no titles, no days. rows: everything, private entries included.
export function sharedXp(rows, from) {
  const xp = workOutXp(shareableRows(rows, from || "")), month = monthNow();
  return { total: xp.total, month, gained: xp.months[month] || 0 };
}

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
  return xp > 0 ? { xp, at, up: at.level > Math.max(old.level, peak), ranked: at.rank > old.rank, mission: now.missions?.find((m) => m.have >= m.of && !before.done.includes(m.key))?.id || "" } : null;
}
