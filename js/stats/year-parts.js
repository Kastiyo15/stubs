// What the year and month pages show, drawn only from a finished summary.
import { block, tiles } from "../components/page-hero.js";
import { stars } from "../components/ratings.js";
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { num, plural } from "../core/format.js";
import { avgOf } from "../core/library.js";
import { summaryHash } from "../core/routes.js";
import { tl } from "./charts.js";

export const day = (d, weekday = false) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(weekday ? { weekday: "long" } : {}) });
const length = (m) => (m >= 60 ? Math.floor(m / 60) + "h " : "") + (m % 60 ? (m % 60) + "m" : "");
const person = (x, field) => '<button type="button" class="plink" data-fx="p:' + field + '" data-fv="' + esc(x.name) + '">' + esc(x.name) + "</button> · " + plural(x.n, "title");

function change(now, was, before) {
  const d = now - was;
  return d ? (d > 0 ? "+" : "−") + num(Math.abs(d)) + " on " + before : "Same as " + before;
}
export function numbers(s) {
  const w = s.was, vs = (key, value) => (w ? "<small" + (value < w[key] ? ' class="less"' : "") + ">" + change(value, w[key], w.of) + "</small>" : "");
  return tiles([[num(s.films), (s.films === 1 ? "Film" : "Films") + vs("films", s.films)], [num(s.shows), (s.shows === 1 ? "Show" : "Shows") + vs("shows", s.shows)],
    [num(s.episodes.length), (s.episodes.length === 1 ? "Episode" : "Episodes") + vs("episodes", s.episodes.length)], [num(s.hours), (s.hours === 1 ? "Hour" : "Hours") + vs("hours", s.hours)],
    [s.average ? s.average.toFixed(1) + ' <span class="star">★</span>' : "–", "Average rating"], [num(s.days), s.days === 1 ? "Day watching something" : "Days watching something"]]);
}
export const poster = (e) => '<li><button type="button" class="sum-poster" data-detail="' + esc(e.id) + '">' + (e.po ? '<img alt="" loading="lazy" src="' + IMG + "w342" + e.po + '">' : '<span class="noposter"></span>') + "<b>" + esc(e.title) + '</b><small class="stars">' + stars(e.rating) + "</small></button></li>";
export function chart(s) {
  const top = Math.max(1, ...s.bars.map((b) => b.n));
  return '<ol class="sum-bars">' + s.bars.map((b) => {
    const inner = "<em>" + (b.n || "") + '</em><i style="height:' + (b.n ? Math.max(4, Math.round((b.n / top) * 120)) : 2) + 'px"></i><span>' + b.label + "</span>";
    return '<li class="' + (b.n === top ? "hi" : b.n ? "" : "none") + '">' + (b.of && b.n ? '<a href="' + summaryHash(b.of) + '" aria-label="' + b.name + ": " + plural(b.n, "title") + '">' + inner + "</a>" : "<div>" + inner + "</div>") + "</li>";
  }).join("") + "</ol>";
}
export function highlights(s) {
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
