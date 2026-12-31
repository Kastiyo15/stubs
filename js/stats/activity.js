import { MONTHS } from "../core/constants.js";
import { fmtDate, parseDate, today } from "../core/format.js";
import { all, uniq } from "../core/library.js";
import { popup } from "../components/dialog.js";
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { dayEvents, episodeViewings } from "../core/viewing-log.js";
import { episodesOf } from "../services/episodes.js";
import { ui } from "../core/state.js";
import { ymd } from "../pages/calendar.js";
import { statMean, statNote, statPct } from "./charts.js";
import { and, aside, facts, filter, h2, inWords, num, part, perMark, plural, roomAbove, say, strip, tab, words } from "./kit.js";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const nameOf = (k) => (k.length === 4 ? k : MONTHS[+k.slice(5) - 1]);

// Viewings and the average rating in each year, or in each month of a chosen year.
export function activitySeries(dated, events, year) {
  const keys = year === "all" ? [...new Set(events.map((x) => x.watched.slice(0, 4)))].sort() : MONTHS.map((_, i) => year + "-" + String(i + 1).padStart(2, "0"));
  return keys.map((k) => {
    const logs = dated.filter((e) => e.watched.startsWith(k)), r = uniq(logs, "rated", dated).filter((e) => e.rating);
    return { k, n: events.filter((x) => x.watched.startsWith(k)).length, logs: logs.length, r: r.length, v: statMean(r) };
  });
}
// The biggest year or month, and how it compares with the next biggest.
export function biggestPeriod(series, now) {
  const some = series.filter((x) => x.n);
  if (some.length < 2) return { headline: some[0]?.k.length === 4 ? some[0].k + " is where it starts." : some[0] ? "It all happened in " + nameOf(some[0].k) + "." : "", peak: some[0], against: "" };
  const ranked = [...some].sort((a, b) => b.n - a.n || b.k.localeCompare(a.k)), [peak, next] = ranked, unit = peak.k.length === 4 ? "year" : "month";
  const open = now.startsWith(peak.k), gap = peak.n - next.n;
  return { peak, headline: nameOf(peak.k) + (open && unit === "year" ? " is your biggest year yet." : " was your biggest " + unit + "."),
    against: gap ? inWords(gap) + " more than " + nameOf(next.k) : "the same as " + nameOf(next.k) };
}

function yearsPart(series, events, days, episodes, compare) {
  const { headline, peak, against } = biggestPeriod(series, today()), counts = series.map((x) => x.n), most = Math.max(1, ...counts), monthly = ui.year !== "all";
  const link = (x) => (x.k.length === 4 ? 'data-year="' + x.k + '"' : x.logs ? filter("month", x.k) : "");
  const bars = series.map((x) => {
    const name = nameOf(x.k), about = name + ": " + plural(x.n, "viewing"), go = x.n && link(x);
    const inner = "<b>" + (x.n ? num(x.n) : "") + '</b><i class="sx-grow" style="height:' + (x.n ? "calc((100% - var(--room)) * " + (x.n / most).toFixed(4) + ")" : "0px") + '"></i>';
    return "<li" + (x === peak ? ' class="peak"' : "") + ">" + (go ? '<button type="button" data-tip title="' + about + '" aria-label="' + about + '" ' + go + ">" + inner + "</button>" : "<div>" + inner + "</div>") + "</li>";
  }).join("");
  const names = series.map((x) => "<li" + (x === peak ? ' class="peak"' : "") + ">" + (monthly ? nameOf(x.k).slice(0, 3) : x.k) + "</li>").join("");
  const rated = series.map((x, i) => ({ ...x, i })).filter((x) => x.r), low = Math.min(3, Math.floor(Math.min(...rated.map((x) => x.v)))), y = (v) => (100 * (5 - v)) / (5 - low);
  const line = rated.length > 1 ? '<h3 class="sx-s sx-stay">And how you rated each ' + (monthly ? "month" : "year") + ' <span class="sx-gold" aria-hidden="true">★</span></h3><div class="sx-line-chart" data-draw><svg viewBox="0 0 ' + series.length + ' 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H' + series.length + "M0 50H" + series.length + "M0 100H" + series.length + '"/><polyline points="' +
    rated.map((x) => x.i + 0.5 + "," + y(x.v).toFixed(1)).join(" ") + '"/></svg>' + rated.map((x) => {
      const about = nameOf(x.k) + ": " + x.v.toFixed(2) + " stars on average, " + x.r + " rated";
      return '<button type="button" data-tip title="' + about + '" aria-label="' + about + '" ' + link(x) + ' style="left:' + (100 * (x.i + 0.5) / series.length).toFixed(2) + "%;top:" + y(x.v).toFixed(1) + '%"><b>' + x.v.toFixed(2) + "</b></button>";
    }).join("") + "</div>" : "";
  const several = series.filter((x) => x.n).length > 1;
  const text = (several ? "<b>" + plural(peak.n, "viewing") + "</b>, " + against + ". That makes " + num(events.length) + " in all, on " : "<b>" + plural(events.length, "viewing") + "</b> on ") + plural(days, several ? "different day" : "day") + "." +
    (episodes ? " " + (episodes === events.length ? "All of them are episodes." : num(episodes) + (episodes === 1 ? " is an episode." : " are episodes.")) : "");
  return part("years", words(h2(headline, "xl") + say(text) + (compare ? aside(compare) : "")) +
    strip('<div class="sx-columns" style="--n:' + series.length + '"><ol class="sx-bars" data-chart>' + bars + '</ol><ol class="sx-names" aria-hidden="true">' + names + "</ol>" + line + "</div>"),
    "sx-over-chart" + (roomAbove(counts, 0.41, compare ? 0.2 : 0.3) ? " over" : ""));
}

function heatPart(events, year, days, withEpisodes, streak) {
  const start = new Date(+year, 0, 1), end = new Date(+year + 1, 0, 1), offset = (start.getDay() + 6) % 7;
  const weekOf = (m) => Math.floor((offset + (Date.UTC(+year, m, 1) - Date.UTC(+year, 0, 1)) / 864e5) / 7), weeks = Math.ceil((offset + (Date.UTC(+year, 12, 1) - Date.UTC(+year, 0, 1)) / 864e5) / 7);
  const mine = events.filter((e) => e.watched.startsWith(year)), months = MONTHS.map((_, i) => mine.filter((e) => +e.watched.slice(5, 7) === i + 1).length);
  let cells = "<i></i>".repeat(offset);
  for (const d = start; d < end; d.setDate(d.getDate() + 1)) {
    const k = ymd(d), n = days.get(k) || 0, title = fmtDate(k) + ": " + plural(n, "viewing");
    cells += n ? '<button type="button" data-tip title="' + title + '" aria-label="' + title + '" class="level' + Math.min(n, 4) + '" ' + (withEpisodes.has(k) ? 'data-day-log="' + k + '"' : filter("day", k)) + "></button>" : '<i class="level0"></i>';
  }
  const own = [...days].filter(([k]) => k.startsWith(year)), busiest = [...own].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0], top = Math.max(...months), month = months.lastIndexOf(top);
  const now = year === today().slice(0, 4), when = now ? "this year" : "in " + year, last = own.map(([k]) => k).sort().at(-1), upto = (weekOf(+last.slice(5, 7) - 1) + Math.ceil(+last.slice(8) / 7) + 1) / weeks;
  const date = parseDate(busiest[0]);
  return part("heat", '<div class="sx-head">' + h2("Your " + year + ", day by day") + '<p class="sx-key" aria-hidden="true">Fewer <i class="level0"></i><i class="level1"></i><i class="level2"></i><i class="level3"></i><i class="level4"></i> More</p></div>' +
    strip('<div class="sx-heat" data-wipe="right">' + cells + '</div><ol class="sx-months" style="--weeks:' + weeks + '">' + months.map((n, i) => '<li style="grid-column:' + (1 + weekOf(i)) + ' / span 4"><b>' + n + "</b> " + MONTHS[i].slice(0, 3) + "</li>").join("") + "</ol>", Math.min(1, upto)) +
    facts([[plural(own.length, "day"), "had something watched " + when], [date.getDate() + " " + MONTHS[date.getMonth()].slice(0, 3), "your busiest day" + (now ? "" : " " + when) + ", with " + inWords(busiest[1]) + (busiest[1] === 1 ? " viewing" : " viewings")],
      [plural(streak, "day"), streak === 1 ? "is your longest streak" : "in a row is your longest streak"],
      ui.year === "all" && [num(top), (top === 1 ? "viewing" : "viewings") + " in " + MONTHS[month] + ", your busiest month " + when]]));
}

const MOST_DOTS = 90;
// Which day of the week gets the most viewings, in words.
export function favouriteDay(week, over = false) {
  const top = Math.max(...week), best = DAYS.filter((_, i) => week[i] === top), total = week.reduce((a, b) => a + b, 0);
  if (total < 5 || best.length > 2) return best.length > 2 && total >= 5 ? "Any night will do." : "The days you watch";
  return best.length === 2 ? and(best) + (over ? " were" : " are") + " your nights." : best[0] + (over ? " was" : " is") + " your night.";
}
function weekPart(week, films, tv, over) {
  const total = week.reduce((a, b) => a + b, 0), each = perMark(Math.max(...week), MOST_DOTS), titles = films + tv;
  const dots = week.map((n, i) => '<li title="' + DAYS[i] + ": " + plural(n, "viewing") + '" data-tip' + (i > 4 ? ' class="weekend"' : "") + '><span aria-hidden="true">' + "<i></i>".repeat(Math.ceil(n / each)) + "</span><b>" + num(n) + "</b><small>" + DAYS[i].slice(0, 3) + "</small></li>").join("");
  const kinds = [films && '<span class="sx-film">' + plural(films, "film") + "</span>", tv && '<span class="sx-tv">' + plural(tv, "show") + "</span>"].filter(Boolean).join(" ");
  return part("week", '<div class="sx-week">' + words(h2(favouriteDay(week, over)) + say((each === 1 ? "One dot for every viewing" : "One dot for every " + inWords(each) + " viewings") + ". <b>" + statPct(week[5] + week[6], total) + "</b> of them land on a weekend.")) + '<ol class="sx-dots" data-wipe="up">' + dots + "</ol></div>" +
    '<div class="sx-ring-side"><div class="sx-ring' + (films && tv ? "" : films ? " film" : " tv") + '" style="--share:' + (titles ? (100 * films / titles).toFixed(1) : 0) + '%"><div><b>' + num(titles) + "</b><span>" + (titles === 1 ? "title" : "different titles") + '</span></div></div><p class="sx-s">' + kinds + "</p></div>", "sx-two sx-week-row");
}

function statActivity(ctx) {
  const { dated, streak, kb, films, tv, episodes, events, allEvents } = ctx;
  if (!events.length) return statNote("Add viewing dates to see activity.");
  const days = new Map(), week = Array(7).fill(0), withEpisodes = new Set(episodes.map((x) => x.watched));
  for (const e of events) {
    days.set(e.watched, (days.get(e.watched) || 0) + 1);
    week[(parseDate(e.watched).getDay() + 6) % 7]++;
  }
  const year = ui.year === "all" ? events.at(-1).watched.slice(0, 4) : ui.year;
  let compare = "";
  if (ui.year !== "all") {
    const cut = year === today().slice(0, 4) ? today().slice(4) : "-12-31";
    const within = (y) => (e) => e.watched.startsWith(String(y)) && e.watched.slice(4) <= cut, was = +year - 1;
    const now = allEvents.filter(within(year)).length, then = allEvents.filter(within(was)).length;
    const mean = (y) => { const r = uniq(kb.filter(within(y))).filter((e) => e.rating); return r.length ? statMean(r).toFixed(2) : ""; }, a = mean(year), b = mean(was);
    if (then) compare = plural(now, "viewing") + " in " + year + " against " + num(then) + " in " + was + " (" + (now >= then ? "+" : "−") + Math.abs(Math.round((100 * (now - then)) / then)) + "%)" + (cut !== "-12-31" ? ", up to " + fmtDate(today()).slice(0, -5) + " in each year" : "") + "." +
      (a && b ? " You averaged " + a + "★ against " + b + "★." : "");
  }
  return tab("activity", yearsPart(activitySeries(dated, events, ui.year), events, days.size, episodes.length, compare) + heatPart(events, year, days, withEpisodes, streak) + weekPart(week, films, tv, ui.year !== "all" && year !== today().slice(0, 4)));
}

// Everything watched on one day. The diary only lists entries, not single episodes.
function openDayLog(date) {
  const rows = all(), events = dayEvents(rows, episodeViewings(rows, episodesOf)).filter((x) => x.watched === date);
  const about = (x) => {
    if (!x.n) return x.e.kind === "tv" ? "TV" : "Film";
    const name = episodesOf(x.e)?.seasons.find((s) => s.n === x.s)?.eps.find((y) => y.e === x.n)?.t;
    return "S" + x.s + " E" + x.n + (name ? " · " + name : "") + (x.again ? " · again" : "");
  };
  popup(fmtDate(date), events.map((x) => '<button type="button" class="tool-row" data-open-entry="' + esc(x.e.id) + '">' + (x.e.po ? '<img class="tiny" alt="" loading="lazy" src="' + IMG + "w92" + x.e.po + '">' : "") + "<span>" + esc(x.e.title) + "<small>" + esc(about(x)) + "</small></span></button>").join("") || statNote("Nothing logged that day."));
}

export { openDayLog, statActivity };
