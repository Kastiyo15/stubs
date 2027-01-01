// Badges: what earns one, how far along it is and the day it was earned. All of it
// is worked out from the library each time, so nothing is saved and removing an
// entry can take a badge away. Takes plain rows, so it is easy to test.
import { GENRES } from "./constants.js";
import { num, plural } from "./format.js";
import { isCompleted, keyer, titleGroups } from "./library.js";
import { episodeHistory } from "./episode-dates.js";
import { levelOf } from "./profile.js";
import { okDate } from "./validation.js";
import { allEpisodeTime, dayEvents, episodeViewings } from "./viewing-log.js";

const DAY = 864e5, PER_GENRE = 25, DECADES = 8, PER_DIRECTOR = 10, IN_A_DAY = 3, LONG = 180, AGAIN = 5, NEXT = 3;
const STEPS = { films: [10, 50, 100, 250, 500, 1000], shows: [5, 10, 25, 50, 100], episodes: [100, 500, 1000, 2500], hours: [100, 250, 500, 1000], streak: [3, 7, 14, 30], reviews: [10, 50, 100], countries: [10, 25, 50] };
const firstOf = (dates) => dates.filter(Boolean).sort()[0] || "";
const firstSeen = (group) => firstOf(group.map((e) => e.watched));
const firstDone = (group) => firstOf(group.filter(isCompleted).map((e) => e.watched));

// The day number `n` was reached. Undated ones are taken to have come first, since
// they are mostly older; "" when that leaves no day to give.
export function reachedOn(dates, n) {
  const dated = dates.filter(Boolean).sort();
  return dated[n - (dates.length - dated.length) - 1] || "";
}
// The same for a running total: [day, amount] pairs.
function passedOn(pairs, n) {
  let sum = 0;
  for (const [day, amount] of [...pairs].sort((a, b) => a[0].localeCompare(b[0]))) if ((sum += amount) >= n) return day;
  return "";
}
// The longest run of days in a row, and the day each length was first reached.
function runs(days) {
  const reached = [];
  let run = 0, last = NaN;
  for (const day of [...new Set(days)].sort()) {
    const at = Date.parse(day);
    run = at - last === DAY ? run + 1 : 1;
    last = at;
    if (run > reached.length) reached.push(day);
  }
  return reached;
}
function spread(groups, valuesOf) {
  const found = new Map();
  for (const group of groups) for (const v of new Set(group.flatMap(valuesOf))) {
    if (!found.has(v)) found.set(v, []);
    found.get(v).push(firstSeen(group));
  }
  return found;
}

// rows: every entry. lists(entry) -> its episode list, or null. franchises: [{ l, progress }].
// -> { families, ones }. A family has levels; `ones` are earned once each.
export function workOutBadges(rows, lists = () => null, franchises = []) {
  const seen = rows.filter((e) => !e.wl), byKey = titleGroups(seen), groups = [...byKey.values()], films = groups.filter((g) => g[0].kind === "film");
  const episodes = episodeViewings(seen, lists), events = dayEvents(seen, episodes), countries = spread(groups, (e) => e.countries);
  const episodeTotal = allEpisodeTime(seen, episodes, lists), firstEpisodes = episodes.filter((x) => !x.again).map((x) => x.watched);
  // The same film hours as Stats: viewings with a date.
  const timed = seen.filter((e) => e.kind === "film" && e.watched && e.runtime).map((e) => [e.watched, e.runtime]);
  const streak = runs(events.map((x) => x.watched)), written = seen.filter((e) => e.review.trim()).length;

  const family = (id, name, look, steps, have, label, on, have2 = num(have)) => {
    const levels = steps.map((n) => ({ id: id + "-" + n, n, earned: have >= n, date: have >= n ? on(n) : "" })), next = levels.find((x) => !x.earned);
    return { id, name, look, label, levels, have, next, share: next ? have / next.n : 1, progress: next ? have2 + " of " + num(next.n) : have2 };
  };
  const counted = (id, name, look, steps, dates, label) => family(id, name, look, steps, dates.length, label, (n) => reachedOn(dates, n));
  const shows = groups.filter((g) => g[0].kind === "tv" && g.some(isCompleted));
  const minutes = timed.reduce((n, [, m]) => n + m, 0);
  const families = [
    counted("films", "Films watched", "film", STEPS.films, films.map(firstSeen), "Films"),
    counted("shows", "Shows finished", "tv", STEPS.shows, shows.map(firstDone), "Shows finished"),
    counted("episodes", "Episodes watched", "tv", STEPS.episodes, [...firstEpisodes, ...Array(episodeTotal.undated).fill("")], "Episodes"),
    family("hours", "Hours of film", "film", STEPS.hours, Math.floor(minutes / 60), "Hours of film", (n) => passedOn(timed, n * 60)),
    family("streak", "Viewing streak", "film", STEPS.streak, streak.length, "Day streak", (n) => streak[n - 1]),
    // A review has no day of its own, and may be written long after watching.
    family("reviews", "Reviews written", "gold", STEPS.reviews, written, "Reviews", () => ""),
    counted("countries", "Countries", "gold", STEPS.countries, [...countries.values()].map(firstOf), "Countries"),
  ];

  const ones = [], add = (id, n, name, look, say, have, of, date, unit) => ones.push({ id, n, name, look, say, earned: have >= of, date: have >= of ? date : "", share: have / of, progress: unit || num(have) + " of " + num(of) });
  // Earned ones first, then the few that are closest, so the page isn't a list of everything.
  const some = (list) => [...list.filter((x) => x.have >= x.of), ...list.filter((x) => x.have > 0 && x.have < x.of).sort((a, b) => b.have / b.of - a.have / a.of || a.name.localeCompare(b.name)).slice(0, NEXT)];
  const genres = spread(groups, (e) => e.genres);
  for (const g of some(GENRES.map((name) => ({ name, have: genres.get(name)?.length || 0, of: PER_GENRE })))) add("genre-" + g.name, String(PER_GENRE), g.name, "pink", PER_GENRE + " titles in " + g.name, g.have, g.of, reachedOn(genres.get(g.name), PER_GENRE));

  const key = keyer(seen);
  for (const f of some(franchises.filter(({ progress: p }) => p.total > 1).map(({ l, progress }) => ({ name: l.name, l, progress, have: progress.completed, of: progress.total })))) {
    const days = f.have < f.of ? [] : f.progress.titles.filter((t) => !t.upcoming).map((t) => firstDone(byKey.get(key(t)) || []));
    add("franchise-" + f.l.id, "All", f.name, "pale", "Every title in it watched", f.have, f.of, days.every(Boolean) ? days.sort().at(-1) || "" : "");
  }

  const decades = spread(films, (e) => (e.year ? [Math.floor(e.year / 10)] : [])), firsts = [...decades.values()].map(firstOf);
  add("decades", String(DECADES), "Time traveller", "gold", "Films from " + DECADES + " different decades", decades.size, DECADES, reachedOn(firsts, DECADES));
  const directors = [...spread(groups, (e) => e.directors)].map(([name, dates]) => ({ name, n: dates.length, date: reachedOn(dates, PER_DIRECTOR) })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  // Of several directors with enough titles, the badge names the first to get there.
  const fans = directors.filter((d) => d.n >= PER_DIRECTOR), fan = fans.filter((d) => d.date).sort((a, b) => a.date.localeCompare(b.date))[0] || fans[0] || directors[0];
  add("director", String(PER_DIRECTOR), "Director devotee", "gold", fans.length ? PER_DIRECTOR + " titles by " + fan.name : PER_DIRECTOR + " titles by one director", fan?.n || 0, PER_DIRECTOR, fan?.date || "");
  const days = new Map();
  for (const [k, group] of byKey) if (group[0].kind === "film") for (const e of group) if (e.watched) days.set(e.watched, (days.get(e.watched) || new Set()).add(k));
  const most = Math.max(0, ...[...days.values()].map((s) => s.size));
  add("triple", "3×", "Triple bill", "gold", "Three films in one day", most, IN_A_DAY, [...days].filter(([, s]) => s.size >= IN_A_DAY).map(([d]) => d).sort()[0] || "");
  const longest = films.flat().reduce((n, e) => Math.max(n, e.runtime), 0);
  add("long", "3h+", "Long haul", "gold", "A film of three hours or more", longest, LONG, firstOf(films.flat().filter((e) => e.runtime >= LONG).map((e) => e.watched)), longest ? "Longest is " + Math.floor(longest / 60) + "h " + (longest % 60) + "m" : "0h so far");
  const repeats = groups.map((g) => ({ n: g.length, date: reachedOn(g.map((e) => e.watched), AGAIN) })).sort((a, b) => b.n - a.n), often = repeats[0]?.n || 0;
  add("again", "5×", "Old friend", "gold", "The same title logged five times", often, AGAIN, firstOf(repeats.filter((r) => r.n >= AGAIN).map((r) => r.date)));
  const years = new Map();
  for (const day of events.map((x) => x.watched).sort()) { const y = day.slice(0, 4), m = day.slice(0, 7); if (!years.has(y)) years.set(y, new Map()); if (!years.get(y).has(m)) years.get(y).set(m, day); }
  const full = [...years.values()].filter((y) => y.size === 12), fullest = Math.max(0, ...[...years.values()].map((y) => y.size));
  add("months", "12", "Every month", "gold", "Something watched in all 12 months of a year", fullest, 12, firstOf(full.map((y) => [...y.values()].at(-1))), plural(fullest, "month") + " of 12");
  return { families, ones };
}

const asBadge = (f, x) => ({ id: x.id, family: f.id, n: num(x.n), name: f.label, look: f.look, date: x.date });
// Every badge earned, levels included.
export const earnedBadges = ({ families, ones }) => [...families.flatMap((f) => f.levels.filter((x) => x.earned).map((x) => asBadge(f, x))), ...ones.filter((b) => b.earned)];
// The metal round a badge: a milestone's gets better as it climbs, and the rest are gold.
const CLIMB = { 3: ["copper", "silver", "gold"], 4: ["copper", "silver", "gold", "holo"], 5: ["copper", "copper", "silver", "gold", "holo"], 6: ["copper", "copper", "silver", "gold", "gold", "holo"] };
export function metalOf(b) {
  const steps = b.family && Object.hasOwn(STEPS, b.family) ? STEPS[b.family] : null;
  return steps ? CLIMB[steps.length][steps.indexOf(Number(b.id.slice(b.family.length + 1)))] || "copper" : "gold";
}
const newest = (a, b) => b.date.localeCompare(a.date);
// What a choice of badges remembers: a milestone stands for its highest level.
export const pickKey = (b) => b.family || b.id;
export const PICKS = 6;
// Only the highest level of each milestone, newest first. Levels come lowest first.
export const topBadges = (earned) => [...new Map(earned.map((b) => [pickKey(b), b])).values()].sort(newest);
// For a profile: the chosen ones that are still earned, or else the newest.
export function shownBadges(earned, picks = []) {
  const top = topBadges(earned), chosen = picks.map((k) => top.find((b) => pickKey(b) === k)).filter(Boolean);
  return (chosen.length ? chosen : top).slice(0, PICKS);
}
// What `now` has that `before` didn't, again with one badge for each milestone.
export function newBadges(before, now) {
  const had = new Set(earnedBadges(before).map((b) => b.id));
  return [...new Map(earnedBadges(now).filter((b) => !had.has(b.id)).map((b) => [b.family || b.id, b])).values()];
}
// "250 films", "14 day streak", "Triple bill".
export const badgeName = (b) => (b.family === "streak" ? b.n + " day streak" : b.family ? b.n + " " + b.name.toLowerCase() : b.id.startsWith("genre-") ? b.n + " in " + b.name : b.name);

/* ---------- what others may see ---------- */
// The entries that count towards shared badges. `from`: the first shared day, when
// one is set. Then a viewing or an episode without a date stays private too.
export function shareableRows(rows, from) {
  const open = rows.filter((e) => e.priv !== true && !e.wl && (!from || (e.watched && e.watched >= from)));
  if (!from) return open;
  return open.map((e) => {
    if (e.kind !== "tv") return e;
    const epd = {}, eps = {};
    for (const { s, n, date } of episodeHistory(e).reverse()) if (date >= from) {
      const ep = s + "." + n;
      if (!epd[ep]) (eps[s] ||= []).push(n);
      epd[ep] = epd[ep] ? epd[ep] + " " + date : date;
    }
    return { ...e, eps, epd, sn: {}, seasons: "" };
  });
}
const WIDTH = { me: 0, friends: 1, everyone: 2 };
// A franchise someone made is named by its badge, so the list itself must be
// shared at least as widely. The ones that come with Stubs have no such secret.
export const shareableFranchise = (l, { lists, sharing }) => !!l.catalogue || WIDTH[levelOf(lists, l.id)] >= WIDTH[levelOf(sharing, "badges")];
const LOOKS = ["film", "tv", "gold", "pink", "pale"];
const words = (v, most) => (typeof v === "string" ? [...v].slice(0, most).join("") : "");
// The same few fields whether they are about to be saved or came from someone else.
export const plainBadges = (list) => (Array.isArray(list) ? list : []).filter((b) => b && typeof b === "object" && b.id && b.n && b.name && LOOKS.includes(b.look))
  .map((b) => ({ id: words(b.id, 600), family: words(b.family, 20), n: words(b.n, 8), name: words(b.name, 80), look: b.look, say: words(b.say, 160), date: okDate(b.date) || "" })).filter((b) => b.id && b.n && b.name);
