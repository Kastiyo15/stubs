import { franchiseOverview } from "../features/franchise-integrations.js";
import { collectionStats } from "../core/collection-integration.js";
import { hiddenCollections } from "../features/collection-integrations.js";
import { collectionSnapshot } from "../services/collections.js";
import { plural, today } from "../core/format.js";
import { keyer, tally } from "../core/library.js";
import { allEpisodeTime } from "../core/viewing-log.js";
import { episodesOf } from "../services/episodes.js";
import { ui } from "../core/state.js";
import { statMean, statRank } from "./charts.js";
import { levelPages } from "../features/badges.js";

// The title whose rating moved most between its first and latest rated viewing.
export function biggestChange(dated, list) {
  const key = keyer(list), seen = new Map();
  for (const e of dated) {
    if (!e.rating) continue;
    const k = key(e);
    seen.set(k, { first: seen.get(k)?.first || e, e });
  }
  const gap = (x) => Math.abs(x.e.rating - x.first.rating);
  return [...seen.values()].filter((x) => x.e.watched !== x.first.watched && gap(x)).sort((a, b) => gap(b) - gap(a))[0];
}
export function busiestMonth(dated) {
  const months = new Map();
  for (const e of dated) months.set(e.watched.slice(0, 7), (months.get(e.watched.slice(0, 7)) || 0) + 1);
  return [...months].sort((a, b) => b[1] - a[1])[0];
}
export function filmLengths(rated, u) {
  const known = rated.filter((e) => e.kind === "film" && e.runtime), long = known.filter((e) => e.runtime >= 120), short = known.filter((e) => e.runtime < 120);
  const longest = u.filter((e) => e.kind === "film" && e.runtime).sort((a, b) => b.runtime - a.runtime)[0];
  const side = (rows) => ({ n: rows.length, average: statMean(rows) });
  return long.length >= 5 && short.length >= 5 ? { long: side(long), short: side(short), longest } : { longest };
}
// The genre logged most, and the best rated one when it is clearly ahead of it.
export function genreFacts(u) {
  const genres = tally(u, "genres"), most = genres[0], best = statRank(genres, 5)[0];
  if (!most || !best || most.name === best.name) return { most, best };
  return { most, best: !most.r || best.sum / best.r > most.sum / most.r + 0.1 ? best : null };
}
const byRating = (a, b) => b.rating - a.rating || Number(b.liked) - Number(a.liked) || b.last.localeCompare(a.last);

// again() runs once the part that draws it is here.
function statOverview(ctx, again) {
  const draw = levelPages(again);
  if (!draw) return '<p class="hint" role="status">Loading your stats…</p>';
  const { changePart, fact, favouritesSection, genrePart, leadSection, lengthPart, monthPart, smallPrint, startPart, storySection, titleFact, worldsSection } = draw;
  const { u, list, rated, films, tv, mins, dated, streak, episodes, events } = ctx, kind = ui.skind, year = ui.year;
  const tvTime = kind === "film" ? { minutes: 0, unknown: 0 } : year === "all" ? allEpisodeTime(list, episodes, episodesOf)
    : { minutes: episodes.reduce((n, x) => n + x.m, 0), unknown: episodes.filter((x) => !x.m).length };
  const ranked = [...rated].sort(byRating), top = ranked.slice(0, 8), others = ranked.slice(1, 40);
  const art = others.find((e) => e.bd && e.kind === "film") || others.find((e) => e.bd) || u.find((e) => e.bd) || ranked[0] || u.find((e) => e.po);
  const lengths = filmLengths(rated, u), genres = genreFacts(u);
  const repeat = u.filter((e) => e.views > 1).sort((a, b) => b.views - a.views)[0], oldest = u.filter((e) => e.year).sort((a, b) => a.year - b.year)[0];
  const facts = [
    fact("Longest streak", streak ? plural(streak, "day", "days in a row") : "–"),
    ...(oldest ? [titleFact("Oldest title", oldest, ", " + oldest.year)] : []),
    ...(repeat ? [titleFact("Most logged", repeat, repeat.views === 2 ? ", twice" : ", " + repeat.views + " times")] : []),
    ...(dated.length ? [titleFact("Most recent", dated.at(-1))] : []),
    ...(lengths.longest && !lengths.long ? [titleFact("Longest film", lengths.longest, ", " + lengths.longest.runtime + " minutes")] : []),
    fact("Dated viewings", dated.length),
    fact("Rated", rated.length),
    fact("Liked", u.filter((e) => e.liked).length),
    fact("Rewatches", list.filter((e) => e.rewatch).length),
    ...(kind === "film" ? [fact("Viewings with a runtime", dated.filter((e) => e.runtime).length)] : []),
    ...(kind === "tv" ? [fact("Viewing days", new Set(events.map((x) => x.watched)).size)] : []),
  ];
  return '<div class="overview">' +
    leadSection({ kind, year, films, tv, completed: u.filter((e) => e.completed).length, average: rated.length ? statMean(rated).toFixed(2) : "", filmMinutes: mins, tvMinutes: tvTime.minutes,
      unknown: kind === "tv" ? tvTime.unknown : 0, art: art && (art.bd || art.po) ? art : null, thisYear: today().slice(0, 4) }) +
    favouritesSection(top, rated.filter((e) => e.rating === 5).length, rated.length, kind) +
    storySection({
      start: dated.length > 1 ? startPart(dated[0], kind, year) : "",
      change: changePart(biggestChange(dated, list)),
      month: monthPart(busiestMonth(dated), year),
      lengths: lengthPart(lengths),
      genres: genrePart(genres.most, genres.best, ranked),
    }) +
    // Collections and franchises are lifetime progress, so a chosen year or type
    // that covers only part of them leaves them out.
    worldsSection(year === "all" && kind !== "tv" ? collectionStats(collectionSnapshot().collections, hiddenCollections()) : null, year === "all" && kind === "all" ? franchiseOverview() : null) +
    smallPrint(facts) + "</div>";
}

export { statOverview };
