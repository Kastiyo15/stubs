import { franchiseStatistics } from "../features/franchise-integrations.js";
import { collectionStatsSection } from "../components/collection-links.js";
import { collectionStats } from "../core/collection-integration.js";
import { hiddenCollections } from "../features/collection-integrations.js";
import { collectionSnapshot } from "../services/collections.js";
import { facetText } from "../components/filters.js";
import { esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { avgOf, keyer, tally } from "../core/library.js";
import { allEpisodeTime } from "../core/viewing-log.js";
import { episodesOf } from "../services/episodes.js";
import { hours } from "./watchlist.js";
import { ui } from "../core/state.js";
import { homeShelf, miniCard } from "../pages/home.js";
import {
  statFeature,
  statGrid,
  statMean,
  statMetrics,
  statPanel,
  statPct,
  statRank,
  tl,
} from "./charts.js";

function statOverview(ctx) {
  const { u, list, rated, films, tv, mins, dated, streak, episodes, events } = ctx;
  const tvTime = ui.skind === "film" ? null : ui.year === "all" ? allEpisodeTime(list, episodes, episodesOf) : { minutes: episodes.reduce((n, x) => n + x.m, 0), unknown: episodes.filter((x) => !x.m).length };
  const runs = dated.filter((e) => e.kind === "film" && e.runtime).length;
  const metrics = [["Titles watched", u.length, dated.length + " dated viewings", 0],
    ["Completed", u.filter((e) => e.completed).length, "Latest status in selection", 2]];
  if (ui.skind === "all")
    metrics.push(
      ["Films", films, statPct(films, u.length) + " of titles", 1],
      ["TV shows", tv, statPct(tv, u.length) + " of titles", 2],
    );
  else
    metrics.push(
      ["Liked", u.filter((x) => x.liked).length, "Titles with a liked viewing", 2],
      ["Rewatches", list.filter((x) => x.rewatch).length, "Marked as rewatches", 1],
    );
  metrics.push([
    "Average rating",
    rated.length ? statMean(rated).toFixed(2) + " ★" : "–",
    rated.length + " rated",
    3,
  ]);
  const total = mins + (tvTime?.minutes || 0);
  metrics.push([
    ui.skind === "film" ? "Film time" : ui.skind === "tv" ? "TV time" : "Viewing time",
    hours(total),
    tvTime?.minutes && ui.skind === "all" ? hours(mins) + " film, " + hours(tvTime.minutes) + " TV" : ui.skind === "tv" ? (tvTime.unknown ? tvTime.unknown + " episodes without a length" : "Episodes with a length") : runs + " viewings with runtime",
    4,
  ]);
  if (ui.skind === "tv")
    metrics.push(["Viewing days", new Set(events.map((x) => x.watched)).size, "With something watched", 1]);
  let h = statMetrics(metrics);
  // Collection completion is lifetime progress; do not misrepresent a
  // selected year or a TV-only selection as full film collection statistics.
  if (ui.year === "all" && ui.skind !== "tv") h += collectionStatsSection(collectionStats(collectionSnapshot().collections, hiddenCollections()));
  if (ui.year === "all" && ui.skind === "all") h += franchiseStatistics();
  const highlights = [],
    used = new Set();
  function add(label, e, sub) {
    if (!e || used.has(e.title) || highlights.length >= 3) return;
    used.add(e.title);
    highlights.push(statFeature(label, e, sub));
  }
  const longest = u
    .filter((e) => e.kind === "film" && e.runtime)
    .sort((a, b) => b.runtime - a.runtime)[0];
  const repeat = u.filter((e) => e.views > 1).sort((a, b) => b.views - a.views)[0];
  const oldest = u.filter((e) => e.year).sort((a, b) => a.year - b.year)[0];
  add("Longest film", longest, longest?.runtime + " minutes");
  add("Most logged", repeat, repeat?.views + " viewings");
  add("First logged", dated[0], dated.length ? fmtDate(dated[0].watched) : "");
  add("Oldest release", oldest, String(oldest?.year));
  add("Most recent", dated.at(-1), dated.length ? fmtDate(dated.at(-1).watched) : "");
  if (highlights.length)
    h += '<h2>Viewing highlights</h2><div class="stat-features">' + highlights.join("") + "</div>";
  const top = [...rated]
    .sort(
      (a, b) => b.rating - a.rating || Number(b.liked) - Number(a.liked) || b.last.localeCompare(a.last),
    )
    .slice(0, 12);
  if (top.length)
    h += homeShelf(
      "best",
      "Highest rated",
      top.map((e) => miniCard(e, false)),
    );
  const genres = tally(u, "genres"),
    best = genres.filter((x) => x.r >= 3).sort((a, b) => b.sum / b.r - a.sum / a.r || b.r - a.r)[0];
  const five = rated.filter((e) => e.rating === 5).length,
    months = new Map();
  dated.forEach((e) => {
    const m = e.watched.slice(0, 7);
    months.set(m, (months.get(m) || 0) + 1);
  });
  const peak = [...months].sort((a, b) => b[1] - a[1])[0];
  const insights = [];
  if (rated.length)
    insights.push(
      "<b>" +
        statPct(five, rated.length) +
        " five-star ratings</b>You gave " +
        five +
        " of " +
        rated.length +
        " rated titles the full five stars.",
    );
  if (genres.length)
    insights.push(
      "<b>" +
        esc(genres[0].name) +
        " leads by volume</b>" +
        genres[0].n +
        " titles in this genre." +
        (best
          ? " Your highest-rated genre with at least three ratings is " +
            esc(best.name) +
            " at " +
            avgOf(best) +
            "★."
          : ""),
    );
  if (peak)
    insights.push(
      "<b>" +
        facetText({ f: "month", v: peak[0] }) +
        "</b>Your busiest month had " +
        peak[1] +
        " logged " +
        (peak[1] === 1 ? "viewing" : "viewings") +
        ".",
    );
  const reliable = genres.filter((x) => x.r >= 5),
    leader = statRank(reliable)[0];
  if (
    leader &&
    genres[0].name !== leader.name &&
    genres[0].r >= 5 &&
    leader.sum / leader.r > genres[0].sum / genres[0].r + 0.1
  ) {
    insights[1] =
      "<b>" +
      esc(genres[0].name) +
      " most logged, " +
      esc(leader.name) +
      " highest rated</b>" +
      genres[0].n +
      " titles in " +
      esc(genres[0].name) +
      " averaged " +
      avgOf(genres[0]) +
      "★ across " +
      genres[0].r +
      " ratings. " +
      esc(leader.name) +
      " averaged " +
      avgOf(leader) +
      "★ across " +
      leader.r +
      " ratings. Minimum five ratings per genre.";
  }
  const diaryKey = keyer(list),
    firstRatings = new Map(),
    lastRatings = new Map();
  for (const e of dated)
    if (e.rating) {
      const k = diaryKey(e);
      if (!firstRatings.has(k)) firstRatings.set(k, e);
      lastRatings.set(k, e);
    }
  const revised = [...lastRatings]
    .map(([k, e]) => ({ e, first: firstRatings.get(k) }))
    .filter((x) => x.e.watched !== x.first.watched && x.e.rating !== x.first.rating)
    .sort((a, b) => Math.abs(b.e.rating - b.first.rating) - Math.abs(a.e.rating - a.first.rating))[0];
  if (revised)
    insights.push(
      "<b>Biggest change of heart</b>" +
        tl(revised.e) +
        " went from " +
        revised.first.rating +
        "★ to " +
        revised.e.rating +
        "★ between your first and latest ratings in this selection.",
    );
  const range = rated.filter((x) => x.kind === "film" && x.runtime);
  if (range.length >= 10) {
    const long = range.filter((x) => x.runtime >= 120),
      short = range.filter((x) => x.runtime < 120);
    if (long.length >= 5 && short.length >= 5)
      insights.push(
        "<b>Does length matter?</b>You averaged " +
          statMean(long).toFixed(2) +
          "★ for " +
          long.length +
          " films of two hours or more and " +
          statMean(short).toFixed(2) +
          "★ for " +
          short.length +
          " shorter films.",
      );
  }
  if (insights.length)
    h +=
      '<h2>In your diary</h2><div class="stat-notes">' +
      insights.map((t) => '<div class="panel">' + t + "</div>").join("") +
      "</div>";
  const info = (label, v) => '<div class="hl"><span>' + label + "</span><b>" + v + "</b></div>";
  return (
    h +
    statGrid(
      statPanel(
        "Viewing records",
        (repeat ? info("Most logged", tl(repeat) + " · " + repeat.views + "×") : "") +
          info("Longest streak", streak ? streak + (streak === 1 ? " day" : " days") : "–") +
          (oldest ? info("Oldest title", tl(oldest) + " · " + oldest.year) : "") +
          (dated.length ? info("Most recent", tl(dated.at(-1))) : ""),
      ) +
        statPanel(
          "Viewing breakdown",
          '<div class="split"><i style="width:' +
            statPct(films, u.length) +
            ';background:var(--film)"></i><i style="width:' +
            statPct(tv, u.length) +
            ';background:var(--tv)"></i></div>' +
            info("Films / TV", films + " / " + tv) +
            info("Liked", u.filter((e) => e.liked).length) +
            info("Marked as rewatches", list.filter((e) => e.rewatch).length),
        ),
    )
  );
}

export { statOverview };
