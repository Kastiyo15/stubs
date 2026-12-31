// The Watchlist tab in Stats.
import { MONTHS } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { scrollPage } from "../core/page-scroll.js";
import { ui } from "../core/state.js";
import { watchlistInsights } from "../core/viewing-log.js";
import { aside, cap, h2, inDays, inWords, lines, more, num, part, perMark, poster, say, strip, tab, titleLines, words } from "./kit.js";

export const hours = (m) => (m ? (m >= 60 ? Math.floor(m / 60).toLocaleString("en-GB") + "h " : "") + (m % 60 || m < 60 ? (m % 60) + "m" : "") : "–").trim();
export const ago = (n) => (n < 1 ? "today" : n === 1 ? "1 day" : n < 60 ? n + " days" : n < 730 ? Math.round(n / 30.4) + " months" : Math.floor(n / 365.25) + " years");

const TICKETS = 60;
const LENGTHS = { short: ["Under 90 minutes", "s"], medium: ["90 minutes to 2 hours", "m"], long: ["Two hours or more", "l"] };
function waitingPart(w) {
  const rows = [...w.lengths.map(([, v, n]) => [...LENGTHS[v], n, 'data-wait="runtime" data-v="' + v + '"', ""]), ["No length yet", "m", w.untimed, "", " faint"], ["TV shows", "m", w.shows, "", " tv"]].filter((x) => x[2]);
  const each = perMark(Math.max(0, ...rows.map((x) => x[2])), TICKETS), days = inDays(w.minutes);
  const tickets = rows.map(([name, size, n, go, cls]) => { const inner = "<span>" + name + "</span><b>" + num(n) + '</b><span class="sx-tickets ' + size + cls + '" aria-hidden="true">' + "<i></i>".repeat(Math.ceil(n / each)) + "</span>"; return "<li>" + (go ? '<button type="button" ' + go + ">" + inner + "</button>" : "<div>" + inner + "</div>") + "</li>"; }).join("");
  return part("waiting", '<div class="sx-words"><h2 class="sx-count"><b class="sx-num">' + num(w.titles) + '</b><span class="sx-l">' + (w.titles === 1 ? "title" : "titles") + " waiting for you</span></h2>" + (w.minutes ? '<p class="sx-s sx-film">' + hours(w.minutes) + " of film." + (days ? " That’s " + days + "." : "") + "</p>" : "") +
    (each > 1 ? aside("One ticket for every " + inWords(each) + " titles.") : "") + "</div>" + (rows.length ? '<ol class="sx-queue" data-wipe="right">' + tickets + "</ol>" : ""), "sx-two sx-waiting");
}
export function flowHeadline(added, seen) {
  if (!seen) return "Plenty in, none out.";
  if (seen > added) return "More out than in.";
  const each = Math.round(added / seen);
  return added === seen ? "One in, one out." : each < 2 ? "More in than out." : cap(inWords(each)) + " in, one out.";
}
function flowPart(w) {
  const sum = (k) => w.months.reduce((n, x) => n + x[k], 0), added = sum("added"), seen = sum("watched");
  if (!added && !seen) return "";
  const top = Math.max(1, ...w.months.map((x) => x.added)), down = Math.max(1, ...w.months.map((x) => x.watched)), scale = Math.max(top, down), name = (k) => MONTHS[+k.slice(5) - 1];
  const busy = w.months.filter((x) => x.added || x.watched).length > 1, label = (n) => (busy && n ? "<small>" + num(n) + "</small>" : ""), bar = (n, most) => '<i class="sx-grow" style="height:' + (100 * n / most).toFixed(1) + '%"></i>';
  const months = w.months.map((x, i) => "<li" + (i === 11 ? ' class="now"' : "") + ' data-tip title="' + name(x.k) + ": " + x.added + " added, " + x.watched + ' watched"><span class="in">' + label(x.added) + bar(x.added, top) + "</span><b>" + name(x.k).slice(0, 3) + '</b><span class="out">' + bar(x.watched, down) + label(x.watched) + "</span></li>").join("");
  return part("flow", words(h2(flowHeadline(added, seen), "xl") + say("In the last 12 months you added <b class=\"sx-film\">" + num(added) + "</b> and watched <b class=\"sx-tv\">" + num(seen) + "</b>" + (added > seen ? ", so your watchlist is growing." : added < seen ? ", so your watchlist is shrinking." : ".") + (w.took === null ? "" : " The ones you do get to, you usually watch after <b>" + ago(w.took) + "</b>.")) +
    aside("Titles you took off without watching aren’t counted." + (w.watched > seen ? " You’ve watched " + num(w.watched) + " from your watchlist since you started." : ""))) +
    '<div class="sx-flow-side"><p class="sx-total"><b class="sx-film">' + num(added) + '</b> added</p><ol class="sx-flow" data-chart style="--up:' + (top / scale).toFixed(3) + ";--down:" + (down / scale).toFixed(3) + '">' + months + '</ol><p class="sx-total"><b class="sx-tv">' + num(seen) + "</b> watched</p></div>", "sx-two sx-flow-row");
}
function longestPart(w) {
  if (!w.aged.length) return "";
  const kind = (e) => (e.kind === "tv" ? "TV" : "Film") + (e.year ? ", " + e.year : ""), rows = w.aged.slice(0, 30);
  return part("longest", words(h2("Still waiting") + say("These have been on the list longest. A typical title has waited <b>" + (w.wait ? ago(w.wait) : "less than a day") + "</b> so far.")) +
    strip('<ol class="sx-longest">' + rows.slice(0, 5).map(({ e, days }) => '<li><button type="button" data-detail="' + esc(e.id) + '">' + poster(e, "w342") + "<b>" + cap(ago(days)) + "</b><strong>" + esc(e.title) + "</strong><small>" + kind(e) + "</small></button></li>").join("") + "</ol>", 0) +
    more("Show more", rows.length > 5 ? titleLines(rows.slice(5).map(({ e, days }) => ({ e, note: kind(e), value: cap(ago(days)) }))) : ""));
}
function moodPart(w) {
  if (!w.genres.length) return "";
  const most = w.genres[0].n, go = (g) => 'data-wait="genres" data-v="' + esc(g.name) + '"';
  return part("mood", h2("What you’re in the mood for") + '<ol class="sx-mood">' + w.genres.slice(0, 7).map((g) => '<li><button type="button" ' + go(g) + ' style="--s:' + (g.n / most).toFixed(3) + '"><span>' + esc(g.name) + '</span><span><i class="sx-grow" style="width:' + Math.max(5, 100 * g.n / most).toFixed(1) + '%"></i><b>' + num(g.n) + "</b></span></button></li>").join("") + "</ol>" +
    more("View all " + w.genres.length + " genres", w.genres.length > 7 ? lines(w.genres.slice(7).map((g) => ({ attrs: go(g), name: g.name, share: g.n / most, n: g.n }))) : ""));
}
export function statWatchlist() {
  const w = watchlistInsights(raw().filter((e) => ui.skind === "all" || e.kind === ui.skind));
  if (!w.titles && !w.watched) return '<div class="empty"><h3>Nothing to show yet</h3><p>Add titles to your watchlist to see how long they wait and what gets watched.</p></div>';
  return tab("watchlist", waitingPart(w) + flowPart(w) + longestPart(w) + moodPart(w));
}
// Opens the watchlist filtered to one bar.
export function openWaiting(key, value) {
  Object.assign(ui, { wq: "", wkind: ui.skind, wgenre: "", wextra: { [key]: value }, view: "watch" });
  $("#wq").value = "";
  scrollPage(0);
  render();
}
