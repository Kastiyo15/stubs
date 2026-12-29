// The Watchlist tab in Stats.
import { IMG, MONTHS } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { scrollPage } from "../core/page-scroll.js";
import { ui } from "../core/state.js";
import { watchlistInsights } from "../core/viewing-log.js";
import { statGrid, statMetrics, statMore, statNote, statPanel } from "./charts.js";

export const hours = (m) => (m ? (m >= 60 ? Math.floor(m / 60).toLocaleString("en-GB") + "h " : "") + (m % 60) + "m" : "–");
export const ago = (n) => (n < 1 ? "today" : n === 1 ? "1 day" : n < 60 ? n + " days" : n < 730 ? Math.round(n / 30.4) + " months" : Math.floor(n / 365.25) + " years");
const link = (key, value, name, n, max) => '<button type="button" class="rank-line" data-wait="' + key + '" data-v="' + esc(value) + '"><span>' + esc(name) + '</span><span class="bar"><i style="width:' + (100 * n) / max + '%"></i></span><b>' + n + "</b><small></small></button>";

export function statWatchlist() {
  const w = watchlistInsights(raw().filter((e) => ui.skind === "all" || e.kind === ui.skind));
  if (!w.titles && !w.watched) return '<div class="empty"><h3>Nothing to show yet</h3><p>Add titles to your watchlist to see how long they wait and what gets watched.</p></div>';
  const sum = (k) => w.months.reduce((n, x) => n + x[k], 0), added = sum("added"), seen = sum("watched"), top = Math.max(1, ...w.months.flatMap((x) => [x.added, x.watched]));
  const name = (k) => MONTHS[+k.slice(5) - 1].slice(0, 3), bar = (n, kind) => '<i class="' + kind + '" style="height:' + (n ? Math.max(4, (n / top) * 100) : 2) + '%"></i>';
  const chart = '<div class="stat-scroll"><div class="stat-pairs" role="img" aria-label="' + esc(w.months.map((x) => name(x.k) + ": " + x.added + " added, " + x.watched + " watched").join("; ")) + '">' +
    w.months.map((x) => '<div><span>' + bar(x.added, "added") + bar(x.watched, "seen") + "</span><em>" + x.added + " / " + x.watched + "</em><small>" + name(x.k) + "</small></div>").join("") + '</div></div><div class="legend"><span class="wait-added">Added</span><span class="wait-seen">Watched</span></div>';
  return statMetrics([["Waiting", w.titles, w.films + (w.films === 1 ? " film, " : " films, ") + w.shows + (w.shows === 1 ? " show" : " shows"), 0],
    ["Film time waiting", hours(w.minutes), w.untimed ? w.untimed + " without a length" : "Films only", 4],
    ["Typical wait so far", w.wait === null ? "–" : ago(w.wait), "Since you added them", 1],
    ["Watched from it", w.watched, w.took === null ? "Titles logged after adding" : "Usually after " + ago(w.took), 2]]) +
    (added || seen ? statNote("In the last 12 months you added " + added + " and watched " + seen + (added > seen ? ", so your watchlist is growing." : added < seen ? ", so your watchlist is shrinking." : ".")) : "") +
    statGrid(statPanel("Added and watched", chart + statNote("Titles you took off without watching aren’t counted."), true) +
      statPanel("Waiting longest", w.aged.length ? statMore(w.aged.slice(0, 30).map(({ e, days }) => '<button type="button" class="stat-pair" data-detail="' + esc(e.id) + '">' + (e.po ? '<img alt="" loading="lazy" src="' + IMG + "w92" + e.po + '">' : "") + "<span><b>" + esc(e.title) + "</b><small>" + (e.kind === "tv" ? "TV" : "Film") + (e.year ? " · " + e.year : "") + "</small></span><strong>" + ago(days) + "</strong></button>"), 5, "titles", "Show more") : statNote("Nothing waiting.")) +
      statPanel("Genres waiting", w.genres.length ? statMore(w.genres.map((g) => link("genres", g.name, g.name, g.n, w.genres[0].n)), 7, "genres") : statNote("No genres saved yet.")) +
      (w.films - w.untimed ? statPanel("Films by length", w.lengths.map(([label, v, n]) => link("runtime", v, label, n, Math.max(1, ...w.lengths.map((x) => x[2])))).join("")) : ""));
}
// Opens the watchlist filtered to one bar.
export function openWaiting(key, value) {
  Object.assign(ui, { wq: "", wkind: ui.skind, wgenre: "", wextra: { [key]: value }, view: "watch" });
  $("#wq").value = "";
  scrollPage(0);
  render();
}
