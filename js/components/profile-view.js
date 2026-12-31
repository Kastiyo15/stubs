// A profile as someone else receives it. Everything in `v` may have been written
// by another person, so all of it is escaped and pictures are checked.
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { fmtDate, parseDate, today } from "../core/format.js";
import { safePhoto } from "../core/profile.js";
import { okDate, okRating, safeImg } from "../core/validation.js";
import { stars } from "./ratings.js";

const text = (v) => (typeof v === "string" ? v : "");
const rows = (v) => (Array.isArray(v) ? v : []);
// Without a photo, each name keeps its own colour.
export function avatar(p, size = "") {
  const photo = safePhoto(p.photo), name = text(p.name) || text(p.username);
  return '<span class="avatar tone-' + [...name].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 9973, 7) % 12 + (size ? " " + size : "") + '" aria-hidden="true">' + (photo ? '<img alt="" src="' + photo + '">' : esc([...name][0]?.toUpperCase() || "?")) + "</span>";
}
// "today", "3 days ago", or the date once that is easier to read.
export function ago(date) {
  const then = parseDate(date), days = then ? Math.round((parseDate(today()) - then) / 86400000) : -1;
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : days > 1 && days < 15 ? days + " days ago" : fmtDate(date);
}
export const starsHtml = (value) => { const rating = okRating(value); return rating ? '<span class="stars" role="img" aria-label="' + rating + ' out of 5">' + stars(rating) + "</span>" : ""; };
const HEART = '<svg class="i mark-liked" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/></svg>';
const AGAIN = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5"/></svg>';
export const NOTE = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9"/></svg>';
// Stars, then liked, rewatched and reviewed. The library's own word for `again` is rewatch.
export const marks = (t, note = true) => '<span class="marks">' + starsHtml(t.rating) + (t.liked === true ? HEART + '<span class="sr">Liked</span>' : "") + (t.again === true || t.rewatch === true ? AGAIN + '<span class="sr">Rewatch</span>' : "") + (note === true && text(t.review) ? NOTE + '<span class="sr">Reviewed</span>' : "") + "</span>";
// With `open`, a title is a button that opens its details. The reader's own
// titles without a TMDB link open the entry itself.
export const opener = (t, open, body, extra = "") => (open === "own" && !t.tmdb ? '<button type="button" class="title-open' + extra + '" data-open-entry="' + esc(text(t.id)) + '">' + body + "</button>" : open && t.tmdb ? '<button type="button" class="title-open' + extra + '" data-title="' +
  esc(JSON.stringify({ kind: t.kind === "tv" ? "tv" : "film", tmdb: Number(t.tmdb) || 0, title: text(t.title), year: Number(t.year) || "", po: safeImg(text(t.po)) || "" })) + '">' + body + "</button>" : body);
// Covered when the reader hasn't seen the title, because it may give things away.
export const reviewText = (review, covered) => (!text(review) ? "" : covered
  ? '<details class="review-cover"><summary>Show review · not watched yet</summary><p class="profile-review">' + esc(review) + "</p></details>"
  : '<p class="profile-review">' + esc(review) + "</p>");
// under(title): HTML that goes below the name.
export const posterItems = (titles, open, under) => rows(titles).map((t) => {
  const po = safeImg(text(t.po)), name = text(t.title), year = Number(t.year) || 0;
  return "<li>" + opener(t, open, (po ? '<img alt="" loading="lazy" src="' + IMG + "w185" + po + '">' : '<span class="noposter" aria-hidden="true"></span>') +
    "<span>" + esc(name) + (year ? " <small>" + year + "</small>" : "") + "</span>") + (under ? under(t) : "") + "</li>";
}).join("");
export const posterRow = (titles, open, under, look = "") => '<ul class="profile-posters' + look + '">' + posterItems(titles, open, under) + "</ul>";

// One title with its small poster, and whatever goes under its name.
export function titleRow(t, body, open = true, before = "", size = "w92") {
  const po = safeImg(text(t.po)), year = Number(t.year) || 0;
  return '<li class="profile-log">' + (po ? '<img alt="" loading="lazy" src="' + IMG + size + po + '">' : '<span class="noposter" aria-hidden="true"></span>') +
    "<div>" + before + opener(t, open, "<b>" + esc(text(t.title)) + "</b>" + (year ? " <small>" + year + "</small>" : ""), " text") + body + "</div></li>";
}
// opts: open (titles are buttons), covered(title), who (HTML naming the person),
// under(viewing) (HTML that goes below a review).
export const reviewCard = (a, opts = {}) => titleRow(a, '<p class="note">' + marks(a, false) + " " + esc(ago(okDate(a.watched))) + "</p>" +
  reviewText(a.review, opts.covered?.(a)) + (text(a.review) && opts.under ? opts.under(a) : ""), opts.open || false, opts.who || "", "w185");
export const reviewCards = (list, opts, look = "") => '<ul class="profile-logs review-cards' + look + '">' + list.map((a) => reviewCard(a, opts)).join("") + "</ul>";
// Friends' activity: a short row for each viewing, under the day it happened. The
// whole row opens the title, and a written review has a button of its own.
export function feedDays(viewings) {
  const days = [];
  for (const x of viewings) {
    const day = ago(okDate(x.watched));
    if (days.at(-1)?.day !== day) days.push({ day, items: [] });
    days.at(-1).items.push(x);
  }
  return days.map(({ day, items }) => '<h3 class="feed-day">' + esc(day) + '</h3><ul class="feed-rows">' + items.map((x) => {
    const po = safeImg(text(x.po)), year = Number(x.year) || 0;
    return "<li>" + opener(x, true, '<span class="feed-line">' + (po ? '<img alt="" loading="lazy" src="' + IMG + "w92" + po + '">' : '<span class="noposter" aria-hidden="true"></span>') +
      '<span class="feed-words"><span class="feed-title"><b>' + esc(text(x.title)) + "</b>" + (year ? " <small>" + year + "</small>" : "") + '</span><span class="feed-by">' + avatar(x.person, "mini") + "<span>" + esc(text(x.person.name)) + "</span>" + starsHtml(x.rating) + "</span></span></span>") +
      (text(x.review) ? '<button type="button" class="btn sm" data-thread="' + esc(x.id) + '" data-person="' + esc(x.person.id) + '" aria-label="' + esc("Read " + text(x.person.name) + "’s review of " + text(x.title)) + '">Review</button>' : "") + "</li>";
  }).join("") + "</ul>").join("");
}
export const more = (part, on, list = "") => (on ? '<button type="button" class="btn sm profile-more" data-more="' + part + '" data-list="' + esc(list) + '">Show more</button>' : "");
export const copyButton = (l) => '<button type="button" class="btn" data-copy="' + esc(text(l.id)) + '" aria-label="' + esc("Save a copy of " + text(l.name)) + '">Save a copy</button>';
export const listBody = (l, opts = {}) => (text(l.desc) ? '<p class="list-desc">' + esc(l.desc) + "</p>" : "") + posterRow(l.items, opts.open, null, " wide") + more("list", opts.more && l.count > rows(l.items).length, text(l.id));
// A few posters side by side, standing for a whole list.
export const covers = (list) => '<span class="covers" aria-hidden="true">' + list.map((v) => safeImg(text(v))).filter(Boolean).slice(0, 3).map((po) => '<img alt="" loading="lazy" src="' + IMG + "w92" + po + '">').join("") + "</span>";
