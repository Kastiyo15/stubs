import { popup } from "../components/dialog.js";
import { stars } from "../components/ratings.js";
import { MONTHS } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { all, keyer, newestFirst } from "../core/library.js";
import { ui } from "../core/state.js";
import { airedEp, parseSeasons } from "../features/progress.js";
import { fmtDate } from "../core/format.js";
import { allEpisodeTime } from "../core/viewing-log.js";
import { episodesOf, hasEpisodes, hasLengths, loadEpisodeLengths } from "../services/episodes.js";
import { canLookUp } from "../services/film-access.js";
import { hours } from "./watchlist.js";
import { statNote, statPct } from "./charts.js";
import { and, aside, cap, facts, h2, inDays, inWords, more, num, openTitle, part, plural, poster, say, score, signed, tab, titleLines, words } from "./kit.js";

// One episode or season per series, even when a diary contains repeat viewings.
function tvSummary(list) {
  const tv = list
      .filter((e) => e.kind === "tv")
      .sort((a, b) => newestFirst(b, a)),
    kf = keyer(tv),
    groups = new Map();
  for (const e of tv) {
    const k = kf(e);
    if (!groups.has(k))
      groups.set(k, {
        episodes: new Set(),
        seasons: new Set(),
        er: new Map(),
        sr: new Map(),
        unknown: new Set(),
      });
    const g = groups.get(k);
    g.e = e;
    const cached = episodesOf(e);
    for (const [s, nums] of Object.entries(e.eps)) for (const n of nums) g.episodes.add(+s + "." + n);
    for (const s of parseSeasons(e.seasons)) {
      if (!s || s > 60) continue;
      const catalog = cached?.seasons?.find((a) => a.n === s)?.eps || [];
      const limit = e.sn[s];
      const aired = catalog.filter((a) => airedEp(a) && a.e > 0);
      if (aired.length) {
        for (const ep of aired) if (!limit || ep.e <= limit) g.episodes.add(s + "." + ep.e);
      } else if (limit) {
        for (let n = 1; n <= limit; n++) g.episodes.add(s + "." + n);
      } else g.unknown.add(s);
      if (!catalog.length || catalog.every((a) => airedEp(a) && (!limit || a.e <= limit)))
        g.seasons.add(s);
    }
    for (const [key, r] of Object.entries(e.epr))
      if (r) {
        const [s, n] = key.split(".").map(Number);
        if (!s || !n) continue;
        const title = cached?.seasons?.find((x) => x.n === s)?.eps?.find((x) => x.e === n)?.t;
        g.er.set(key, { e, r, title, label: "S" + s + " E" + n });
      }
    for (const [s, r] of Object.entries(e.sr)) if (+s && r) g.sr.set(+s, { e, r, s: +s, label: "Season " + s });
  }
  const shows = [...groups.values()].reverse();
  for (const g of shows) {
    const cached = episodesOf(g.e);
    for (const season of cached?.seasons || []) {
      if (
        season.eps.length &&
        season.eps.every((x) => airedEp(x) && g.episodes.has(season.n + "." + x.e))
      )
        g.seasons.add(season.n);
    }
  }
  return shows;
}

// Shows whose episode lengths aren't on this device yet, and can be looked up.
const needLengths = () => {
  const latest = new Map();
  const rows = all().filter((e) => e.kind === "tv" && hasEpisodes(e) && (e.seasons || Object.keys(e.eps).length)), key = keyer(rows);
  for (const e of rows.sort(newestFirst)) if (!latest.has(key(e))) latest.set(key(e), e);
  return [...latest.values()].filter((e) => e.tmdb && canLookUp() && !hasLengths(e));
};
let loading = null;
const AT_ONCE = 40;
export async function loadLengths(redraw) {
  if (loading) return;
  const rows = needLengths().slice(0, AT_ONCE), here = () => ui.view === "stats", say = () => { const el = document.querySelector("#tv-lengths"); if (el) el.textContent = loading.error || "Loading " + Math.min(loading.at + 1, rows.length) + " of " + rows.length + "…"; };
  loading = { at: 0, error: "" };
  redraw();
  for (const e of rows) {
    say();
    try { await loadEpisodeLengths(e); }
    catch (error) { loading.error = error.message; break; }
    loading.at++;
    if (!here()) break;
  }
  const { error } = loading;
  loading = null;
  if (here()) { redraw(); if (error) { const el = document.querySelector("#tv-lengths"); if (el) el.textContent = error; } }
}

/* ---------- drawing ---------- */
// The order the tiles are drawn in, and what each status is called here.
const NAMES = { completed: "Finished", dropped: "Dropped", hold: "On hold", watching: "Watching", caught: "Caught up" };
let byStatus = {};
// Every show with one status, opened from the key under the tiles.
export function openShowsWith(status) {
  const rows = byStatus[status] || [];
  popup(NAMES[status], rows.map((e) => '<button type="button" class="tool-row" data-open-entry="' + esc(e.id) + '">' + poster(e, "w92") + "<span>" + esc(e.title) + '<small class="stars">' + stars(e.rating) + "</small></span></button>").join("") || statNote("No shows here."));
}
function showsPart(shows, episodes, minutes, notes) {
  const all = ui.year === "all", when = all ? "" : " in " + ui.year, days = inDays(minutes), long = Math.floor(minutes / 60);
  const [value, name] = episodes ? [episodes, episodes === 1 ? "episode of television" : "episodes of television"] : [shows.length, shows.length === 1 ? "show" : "shows"];
  const time = minutes ? (long ? plural(long, "hour") : plural(minutes, "minute")) + " of it" + (days ? ". That’s " + days + "." : ".") : "";
  const finished = byStatus.completed.length, tiles = Object.keys(NAMES).map((k) => ('<i class="' + k + '"></i>').repeat(byStatus[k].length)).join("");
  return part("shows", '<div class="sx-words"><h2 class="sx-count"><b class="sx-num">' + num(value) + '</b><span class="sx-l">' + name + when + "</span></h2>" + (time ? '<p class="sx-s sx-film">' + time + "</p>" : "") + notes + '</div><div class="sx-words">' +
    say("<b>" + plural(shows.length, "show") + ", " + statPct(finished, shows.length) + " finished.</b> One screen for each.") + '<div class="sx-tiles' + (shows.length > 180 ? " many" : "") + '" data-wipe="right" aria-hidden="true">' + tiles + '</div><ul class="sx-statuses">' +
    Object.entries(NAMES).map(([k, label]) => '<li><button type="button" data-tv-status="' + k + '"' + (byStatus[k].length ? "" : " disabled") + '><i class="' + k + '"></i><b>' + num(byStatus[k].length) + "</b><span>" + label + "</span></button></li>").join("") + "</ul></div>", "sx-two sx-shows");
}

// The season that moved furthest from the one before it.
export function biggestShift(seasons) {
  let found = null;
  for (const [s, x] of seasons) { const was = seasons.get(s - 1), by = was ? x.r - was.r : 0; if (by && (!found || Math.abs(by) > Math.abs(found.by))) found = { s, by }; }
  return found;
}
const SHOWS = 6;
function seasonsPart(shows) {
  const rated = shows.filter((g) => g.sr.size), rows = [...rated.filter((g) => g.sr.size > 1), ...rated.filter((g) => g.sr.size === 1)];
  if (!rows.length) return "";
  const show = (g) => {
    const seasons = [...g.sr.entries()].sort((a, b) => a[0] - b[0]), shift = biggestShift(g.sr), blank = "<em></em>".repeat(Math.max(0, 4 - seasons.length));
    return '<li><div class="sx-seasons' + (seasons.length > 6 ? " dense" : "") + '" data-chart>' + seasons.map(([s, x]) => {
      const was = g.sr.get(s - 1), about = g.e.title + ", season " + s + ": " + x.r + " stars";
      return '<button type="button" data-tip data-detail="' + esc(x.e.id) + '" title="' + esc(about) + '" aria-label="' + esc(about) + '"><i class="sx-grow' + (was && x.r < was.r ? " less" : "") + '" style="height:calc((100% - 28px) * ' + x.r / 5 + ')"><b>' + x.r + "</b></i><span>" + (seasons.length > 6 ? s : "S" + s) + "</span></button>";
    }).join("") + blank + '</div><div class="sx-show">' + poster(g.e) + "<p>" + openTitle(g.e) + (shift ? '<small class="' + (shift.by < 0 ? "sx-less" : "sx-tv") + '">' + signed(shift.by) + " ★ in season " + shift.s + "</small>" : "") + "</p></div></li>";
  };
  const slipped = rows.some((g) => [...g.sr].some(([s, x]) => g.sr.has(s - 1) && x.r < g.sr.get(s - 1).r));
  return part("seasons", words(h2("Season by season") + say("Your rating for each one." + (slipped ? " A coral bar is where a show slipped." : ""))) + '<ol class="sx-season-grid">' + rows.slice(0, SHOWS).map(show).join("") + "</ol>" +
    more("View all " + rows.length + " shows", rows.length > SHOWS ? '<ol class="sx-season-grid">' + rows.slice(SHOWS).map(show).join("") + "</ol>" : ""));
}

const byRating = (a, b) => b.r - a.r || b.e.watched.localeCompare(a.e.watched);
// Best seasons, one entry for each show: { e, r, label }.
export function bestSeasons(seasons) {
  const top = Math.max(...seasons.map((x) => x.r)), shows = new Map();
  for (const x of seasons) if (x.r === top) shows.set(x.e.id, { e: x.e, r: x.r, list: [...(shows.get(x.e.id)?.list || []), x.s].sort((a, b) => a - b) });
  return [...shows.values()].map((x) => ({ ...x, label: (x.list.length === 1 ? "Season " : "Seasons ") + and(x.list.map(String)) }));
}
function bestPart(episodes, seasons) {
  if (!episodes.length && !seasons.length) return part("best", words(h2("Best single episodes") + aside("Rate episodes and seasons on a show’s Episodes screen to see your best ones here.")));
  episodes.sort(byRating); seasons.sort(byRating);
  const top = episodes[0]?.r, five = seasons.length ? bestSeasons(seasons) : [];
  const left = words(h2("Best single episodes") + (episodes.length ? '<ol class="sx-episodes">' + episodes.slice(0, 5).map((x, i) => "<li" + (i < 2 && x.r === top ? ' class="top"' : "") + ">" + openTitle(x.e, x.title || x.e.title) + "<small>" + esc((x.title ? x.e.title + ", " : "") + x.label) + "</small><b>" + score(x.r) + "</b></li>").join("") + "</ol>" +
    more("View all " + episodes.length + " episode ratings", episodes.length > 5 ? titleLines(episodes.slice(5).map((x) => ({ e: x.e, note: x.label + (x.title ? ", " + x.title : ""), value: score(x.r) }))) : "") : aside("Rate single episodes on a show’s Episodes screen to see them here.")));
  const right = words(h2(five[0]?.r === 5 ? "Five-star seasons" : "Your best seasons") + (five.length ? '<ol class="sx-best-seasons">' + five.slice(0, 3).map((x) => '<li><button type="button" data-detail="' + esc(x.e.id) + '">' + poster(x.e, "w342") + "<strong>" + esc(x.e.title) + "</strong><small>" + x.label + (x.r === 5 ? "" : ", " + score(x.r)) + "</small></button></li>").join("") + "</ol>" +
    more("View all " + seasons.length + " season ratings", seasons.length > 1 ? titleLines(seasons.map((x) => ({ e: x.e, note: x.label, value: score(x.r) }))) : "") : aside("Rate a show’s seasons to compare them here.")));
  return part("best", left + right, "sx-two sx-best-row");
}

const PIPS = 12;
export function loggedHeadline(episodes, year) {
  const years = [...new Set(episodes.map((x) => x.watched.slice(0, 4)))], n = episodes.length;
  return cap(inWords(n)) + (n === 1 ? " episode" : " episodes") + (year !== "all" ? " logged in " + year : years.length === 1 ? " logged in " + years[0] : " with a date");
}
function loggedPart(episodes, time, seasons, unknown) {
  const days = new Map(), shows = new Map(), year = ui.year !== "all";
  for (const x of episodes) {
    days.set(x.watched, (days.get(x.watched) || 0) + 1);
    const s = shows.get(x.key) || { e: x.e, n: 0, m: 0 };
    s.n++; s.m += x.m; shows.set(x.key, s);
  }
  const [best, most] = [...days].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0] || [], timed = episodes.filter((x) => x.m);
  const keys = year ? MONTHS.map((_, i) => ui.year + "-" + String(i + 1).padStart(2, "0")) : [...new Set(episodes.map((x) => x.watched.slice(0, 4)))].sort(), counts = keys.map((k) => episodes.filter((x) => x.watched.startsWith(k)).length), high = Math.max(1, ...counts);
  const chart = counts.filter(Boolean).length > 1 ? '<ol class="sx-small-bars" data-chart>' + counts.map((n, i) => { const name = year ? MONTHS[i] : keys[i]; return '<li data-tip title="' + name + ": " + plural(n, "episode") + '"><b>' + (n || "") + '</b><i class="sx-grow" style="height:' + (n ? "calc((100% - 50px) * " + (n / high).toFixed(3) + ")" : "0px") + '"></i><small>' + (year ? name.slice(0, 3) : name) + "</small></li>"; }).join("") + "</ol>" : "";
  const rows = [...shows.values()].sort((a, b) => b.n - a.n || b.m - a.m), length = (x) => plural(x.n, "episode") + (x.m ? ", " + hours(x.m) : "");
  const undated = !year && time.undated ? (episodes.length ? "Another " : "") + num(time.undated) + (time.undated === 1 ? " episode has" : episodes.length ? " have" : " episodes have") + " no date, so " + (time.undated === 1 ? "it counts" : "they count") + " in your totals but not in any year." : "";
  const list = facts([most && ['<button type="button" class="sx-plain" data-day-log="' + best + '">' + num(most) + "</button>", (most === 1 ? "episode" : "episodes") + " in a day, your record" + (year ? " that year" : "") + ", on " + fmtDate(best)], timed.length && [Math.round(timed.reduce((n, x) => n + x.m, 0) / timed.length) + " min", "is your average episode"],
    !year && [num(seasons), (seasons === 1 ? "season" : "seasons") + " watched"], days.size && [num(days.size), (days.size === 1 ? "day" : "days") + " with an episode logged"], episodes.length && [num(episodes.filter((x) => x.again).length), "episodes watched again"],
    time.unknown && [num(time.unknown), (time.unknown === 1 ? "episode" : "episodes") + " without a length, left out of the time"], !year && unknown && [num(unknown), (unknown === 1 ? "season" : "seasons") + " without an episode count, left out of the total"]]);
  if (!episodes.length && !list) return "";
  return part("logged", words(h2(episodes.length ? loggedHeadline(episodes, ui.year) : "No episodes with a date" + (year ? " in " + ui.year : " yet")) + (undated ? say(undated) : "") + chart +
    (rows.length ? '<ol class="sx-watched">' + rows.slice(0, 3).map((x) => '<li><button type="button" data-detail="' + esc(x.e.id) + '">' + poster(x.e) + "<span><b>" + esc(x.e.title) + '</b><span class="sx-pips" aria-hidden="true">' + "<i></i>".repeat(Math.min(PIPS, x.n)) + "</span><small>" + length(x) + "</small></span></button></li>").join("") + "</ol>" +
      more("View all " + rows.length + " shows", rows.length > 3 ? titleLines(rows.slice(3).map((x) => ({ e: x.e, note: x.m ? hours(x.m) : "Length not known", value: plural(x.n, "episode") }))) : "") : "")) + "<div>" + list + "</div>", "sx-two sx-logged");
}

function statTV({ list, kb, episodes }) {
  const year = ui.year !== "all";
  // A show can have episodes in this year without an entry dated in it.
  const shows = tvSummary([...new Map([...list, ...episodes.map((x) => x.e)].map((e) => [e.id, e])).values()]);
  if (!shows.length) return statNote("No shows in this selection. Choose TV or All titles and check the year.");
  const total = (k) => shows.reduce((n, g) => n + g[k].size, 0);
  byStatus = Object.fromEntries(Object.keys(NAMES).map((k) => [k, shows.filter((g) => g.e.status === k).map((g) => g.e)]));
  const time = year ? { minutes: episodes.reduce((n, x) => n + x.m, 0), unknown: episodes.filter((x) => !x.m).length } : allEpisodeTime(kb, episodes, episodesOf);
  const waiting = needLengths(), some = Math.min(waiting.length, AT_ONCE);
  const lengths = loading || waiting.length ? '<p class="sx-aside"><span id="tv-lengths" role="status">' + (loading ? "Loading…" : plural(waiting.length, "show has", "shows have") + " no episode lengths on this device.") + "</span>" + (loading ? "" : ' <button type="button" class="sx-link" data-lengths="1">Load ' + (some < waiting.length ? "the next " + some : some === 1 ? "it" : "them") + "</button>") + "</p>" : "";
  return tab("tv", showsPart(shows, year ? episodes.length : total("episodes"), time.minutes, lengths + (year ? aside("Episodes and time count what’s dated in " + ui.year + ". Each show uses its latest status.") : "")) + seasonsPart(shows) +
    bestPart(shows.flatMap((g) => [...g.er.values()]), shows.flatMap((g) => [...g.sr.values()])) + loggedPart(episodes, time, total("seasons"), total("unknown")));
}

export { statTV };
