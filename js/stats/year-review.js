// The page for one year or month, opened from Stats at #/stats/2026 or #/stats/2026-10.
import { stars } from "../components/ratings.js";
import { block, hero, showHero, tiles } from "../components/page-hero.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { avgOf, raw } from "../core/library.js";
import { summaryHash } from "../core/routes.js";
import { isYear, periods, summarise, summaryName, viewingLog } from "../core/summary.js";
import { viewState } from "../core/state.js";
import { openShareImage } from "../features/share-image.js";
import { episodesOf } from "../services/episodes.js";
import { readGoals } from "../services/goals.js";
import { tl } from "./charts.js";

const num = (n) => n.toLocaleString("en-GB"), plural = (n, one, many = one + "s") => num(n) + " " + (n === 1 ? one : many);
const day = (d, weekday = false) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(weekday ? { weekday: "long" } : {}) });
const length = (m) => (m >= 60 ? Math.floor(m / 60) + "h " : "") + (m % 60 ? (m % 60) + "m" : "");
const person = (x, field) => '<button type="button" class="plink" data-fx="p:' + field + '" data-fv="' + esc(x.name) + '">' + esc(x.name) + "</button> · " + plural(x.n, "title");
const link = (of, text, label, on) => '<a class="btn" href="' + summaryHash(of) + '"' + (label ? ' aria-label="' + label + '"' : "") + (on ? ' aria-current="page"' : "") + ">" + text + "</a>";

function change(now, was, before) {
  const d = now - was;
  return d ? (d > 0 ? "+" : "−") + num(Math.abs(d)) + " on " + before : "Same as " + before;
}
function numbers(s) {
  const w = s.was, vs = (key, value) => (w ? "<small" + (value < w[key] ? ' class="less"' : "") + ">" + change(value, w[key], w.of) + "</small>" : "");
  return tiles([[num(s.films), (s.films === 1 ? "Film" : "Films") + vs("films", s.films)], [num(s.shows), (s.shows === 1 ? "Show" : "Shows") + vs("shows", s.shows)],
    [num(s.episodes.length), (s.episodes.length === 1 ? "Episode" : "Episodes") + vs("episodes", s.episodes.length)], [num(s.hours), (s.hours === 1 ? "Hour" : "Hours") + vs("hours", s.hours)],
    [s.average ? s.average.toFixed(1) + ' <span class="star">★</span>' : "–", "Average rating"], [num(s.days), s.days === 1 ? "Day watching something" : "Days watching something"]]);
}
const poster = (e) => '<li><button type="button" class="sum-poster" data-detail="' + esc(e.id) + '">' + (e.po ? '<img alt="" loading="lazy" src="' + IMG + "w342" + e.po + '">' : '<span class="noposter"></span>') + "<b>" + esc(e.title) + '</b><small class="stars">' + stars(e.rating) + "</small></button></li>";
function chart(s) {
  const top = Math.max(1, ...s.bars.map((b) => b.n));
  return '<ol class="sum-bars">' + s.bars.map((b) => {
    const inner = "<em>" + (b.n || "") + '</em><i style="height:' + (b.n ? Math.max(4, Math.round((b.n / top) * 120)) : 2) + 'px"></i><span>' + b.label + "</span>";
    return '<li class="' + (b.n === top ? "hi" : b.n ? "" : "none") + '">' + (b.of && b.n ? '<a href="' + summaryHash(b.of) + '" aria-label="' + b.name + ": " + plural(b.n, "title") + '">' + inner + "</a>" : "<div>" + inner + "</div>") + "</li>";
  }).join("") + "</ol>";
}
function highlights(s) {
  const facts = [
    s.year ? s.busiest && ["Busiest month", '<a class="plink" href="' + summaryHash(s.busiest.of) + '">' + s.busiest.name + "</a> · " + plural(s.busiest.n, "title")] : s.busiest?.n > 1 && ["Busiest day", esc(day(s.busiest.date, true)) + " · " + s.busiest.n + " watched"],
    s.streak > 1 && ["Longest streak", s.streak + " days in a row"],
    s.genre && ["Favourite genre", esc(s.genre.name) + " · " + plural(s.genre.n, "title")],
    s.loved && ["Best-rated genre", esc(s.loved.name) + " · " + avgOf(s.loved) + " ★"],
    s.actor && ["Most watched actor", person(s.actor, "cast")],
    s.director && ["Most watched director", person(s.director, "directors")],
    s.again && ["Most rewatched", tl(s.again.e) + " · " + s.again.n + " times"],
    s.longest && ["Longest film", tl(s.longest) + " · " + length(s.longest.runtime)],
    s.rewatches && ["Rewatches", plural(s.rewatches, "viewing")],
    s.places.length && ["Where you watched", s.places.map(([name, n]) => name + " " + num(n)).join(" · ")],
    s.reached.length && [s.reached.length === 1 ? "Goal reached" : "Goals reached", s.reached.map(esc).join("<br>")],
  ].filter(Boolean);
  return facts.length ? block("Highlights", '<ul class="sum-facts">' + facts.map(([label, value]) => "<li><small>" + label + "</small><div>" + value + "</div></li>").join("") + "</ul>") : "";
}

export function renderSummary(el) {
  const of = viewState.summary, log = viewingLog(raw(), episodesOf), year = isYear(of), all = periods(log, !year), s = summarise(log, of, { goals: readGoals() });
  const earlier = all.filter((x) => x < of).at(-1), later = all.find((x) => x > of), months = periods(log, true).filter((x) => x.startsWith(of.slice(0, 4)));
  const month = year ? months.at(-1) : of, held = el.contains(document.activeElement) && document.activeElement.getAttribute("href");
  const step = (to, sign, word) => (to ? link(to, sign, word + ", " + summaryName(to)) : '<span class="btn" aria-disabled="true" aria-hidden="true">' + sign + "</span>");
  const sub = !s.count ? "Nothing logged" : plural(s.count, "title") + (s.first === s.last ? " on " + day(s.first) : year ? ", from " + day(s.first) + " to " + day(s.last) : " across " + plural(s.days, "day"));
  showHero(true);
  el.innerHTML = hero({ back: ["#/stats", "Stats"], title: summaryName(of) + (year ? " in review" : ""), sub,
    acts: '<nav class="sum-nav" aria-label="Summary period"><span class="sum-kind">' + link(of.slice(0, 4), "Year", "", year) + (month ? link(month, "Month", "", !year) : "") + "</span>" + step(earlier, "‹", "Previous") + step(later, "›", "Next") + "</nav>" +
      (s.count ? '<button type="button" class="btn pri" data-share-image="' + of + '">Share image</button>' : "") }) +
    '<div class="sum-page">' + (!s.count ? '<div class="empty"><h2>Nothing logged in ' + summaryName(of) + "</h2><p>Titles and episodes with a date in this " + (year ? "year" : "month") + " appear here.</p></div>"
      : numbers(s) + (s.was?.until ? '<p class="note sum-note">Compared with ' + s.was.of + " up to " + day(s.was.until) + ".</p>" : "") +
        (s.best.length ? block("Your highest rated", '<ul class="sum-posters">' + s.best.slice(0, 6).map(poster).join("") + "</ul>") : "") +
        block(year ? "Month by month" : "Week by week", chart(s) + '<p class="note">Films and shows watched in each ' + (year ? "month. Choose one to open it." : "week.") + "</p>") + highlights(s)) + "</div>";
  if (held) (el.querySelector('a[href="' + held + '"]') || el.querySelector("h1")).focus({ preventScroll: true });
}
export function handleSummary(t) {
  if (!t.dataset.shareImage) return false;
  openShareImage(t.dataset.shareImage);
  return true;
}
