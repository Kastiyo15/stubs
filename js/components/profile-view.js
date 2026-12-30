// A profile as someone else receives it. Everything in `v` may have been written
// by another person, so all of it is escaped and pictures are checked.
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { fmtDate, parseDate, today } from "../core/format.js";
import { safePhoto } from "../core/profile.js";
import { okDate, okRating, safeImg } from "../core/validation.js";
import { block, tiles } from "./page-hero.js";
import { stars } from "./ratings.js";

const text = (v) => (typeof v === "string" ? v : "");
const rows = (v) => (Array.isArray(v) ? v : []);
const number = (v) => (Number.isFinite(v) ? v.toLocaleString() : "0");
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
export const watchedUnder = (a) => '<p class="poster-note">' + starsHtml(a.rating) + "<small>" + esc(ago(okDate(a.watched))) + "</small></p>";
const count = (n, one, many) => number(n) + " " + (n === 1 ? one : many);

// One title with its small poster, and whatever goes under its name.
export function titleRow(t, body, open = true, before = "", size = "w92") {
  const po = safeImg(text(t.po)), year = Number(t.year) || 0;
  return '<li class="profile-log">' + (po ? '<img alt="" loading="lazy" src="' + IMG + size + po + '">' : '<span class="noposter" aria-hidden="true"></span>') +
    "<div>" + before + opener(t, open, "<b>" + esc(text(t.title)) + "</b>" + (year ? " <small>" + year + "</small>" : ""), " text") + body + "</div></li>";
}
// opts: open (titles are buttons), covered(title), who (HTML naming the person),
// under(viewing) (HTML that goes below a review).
export const reviewCard = (a, opts = {}) => titleRow(a, '<p class="note">' + starsHtml(a.rating) + " " + esc(ago(okDate(a.watched))) + "</p>" +
  reviewText(a.review, opts.covered?.(a)) + (text(a.review) && opts.under ? opts.under(a) : ""), opts.open || false, opts.who || "", "w185");
export const reviewCards = (list, opts) => '<ul class="profile-logs review-cards">' + list.map((a) => reviewCard(a, opts)).join("") + "</ul>";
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
const viewAll = (tab, n) => '<button type="button" class="part-link" data-tab="' + tab + '">View all' + (Number.isFinite(n) ? " " + n.toLocaleString() : "") + "</button>";
export const copyButton = (l) => '<button type="button" class="btn" data-copy="' + esc(text(l.id)) + '" aria-label="' + esc("Save a copy of " + text(l.name)) + '">Save a copy</button>';
export const listBody = (l, opts = {}) => (text(l.desc) ? '<p class="list-desc">' + esc(l.desc) + "</p>" : "") + posterRow(l.items, opts.open, null, " wide") + more("list", opts.more && l.count > rows(l.items).length, text(l.id));
// A few posters side by side, standing for a whole list.
export const covers = (list) => '<span class="covers" aria-hidden="true">' + list.map((v) => safeImg(text(v))).filter(Boolean).slice(0, 3).map((po) => '<img alt="" loading="lazy" src="' + IMG + "w92" + po + '">').join("") + "</span>";

const has = { activity: (v) => Array.isArray(v.activity), reviews: (v) => Array.isArray(v.activity) && v.reviewed > 0, watchlist: (v) => Array.isArray(v.watchlist), lists: (v) => rows(v.lists).length > 0 };
// The tabs this person's page has, depending on what they share.
export const profileTabs = (v) => [["overview", "Overview"], ["activity", "Activity", v.watched], ["reviews", "Reviews", v.reviewed], ["watchlist", "Watchlist", v.saved], ["lists", "Lists", rows(v.lists).length]].filter(([k]) => !has[k] || has[k](v));
export function favouritesHtml(v, open) {
  return '<div class="two-panels">' + [["film", "Favourite films"], ["tv", "Favourite shows"]].map(([kind, title]) => {
    const picked = rows(v.favourites).filter((t) => (t.kind === "tv" ? "tv" : "film") === kind);
    return picked.length ? '<section class="panel"><h2>' + title + "</h2>" + posterRow(picked, open, null, " four") + "</section>" : "";
  }).join("") + "</div>";
}
const listCards = (v, opts) => '<ul class="list-cards">' + rows(v.lists).map((l) => {
  const body = covers(rows(l.items).map((t) => t?.po)) + "<span><b>" + esc(text(l.name) || "Untitled list") + "</b><small>" + count(l.count, "title", "titles") + "</small></span>";
  return "<li>" + (opts.listHref ? '<a class="list-card" href="' + esc(opts.listHref(text(l.id))) + '">' + body + "</a>" : '<div class="list-card">' + body + "</div>") + "</li>";
}).join("") + "</ul>";
// One tab of a person's page. opts: tab, open, more (buttons for the rest),
// covered, under, listHref(id), match (HTML), reviews (their newest ones), side.
export function profileView(v, opts = {}) {
  const tab = opts.tab || "overview", newest = rows(v.activity), wrap = (html) => '<div class="profile-view">' + html + "</div>";
  if (tab === "activity") return wrap(newest.length ? posterRow(newest, opts.open, watchedUnder, " wide") + more("activity", opts.more && newest.length >= 30) : '<p class="hint">Nothing with a date yet.</p>');
  if (tab === "reviews") return wrap(rows(opts.reviews).length ? reviewCards(opts.reviews, opts) + more("reviews", opts.more && opts.moreReviews) : '<p class="hint">' + (opts.reviews ? "Nothing with a date yet." : "Loading…") + "</p>");
  if (tab === "watchlist") return wrap(posterRow(v.watchlist, opts.open, null, " wide") + (rows(v.watchlist).length ? "" : '<p class="hint">Nothing on it at the moment.</p>') + more("watchlist", opts.more && v.saved > rows(v.watchlist).length));
  if (tab === "lists") return wrap(listCards(v, opts));
  const reviews = (rows(opts.reviews).length ? opts.reviews : newest.filter((a) => text(a?.review))).slice(0, 2);
  let out = has.activity(v) ? tiles([[number(v.watched), v.watched === 1 ? "title watched" : "titles watched"], Number.isFinite(v.average) && [v.average.toFixed(1) + ' <span class="star">★</span>', "average rating"],
    Number.isFinite(v.reviewed) && [number(v.reviewed), v.reviewed === 1 ? "review" : "reviews"], opts.match]) : "";
  if (rows(v.favourites).length) out += favouritesHtml(v, opts.open);
  out += opts.side || "";
  const all = (name, n) => (opts.fixed ? "" : viewAll(name, n));
  if (newest.length) out += block("Recently watched", posterRow(newest.slice(0, 6), opts.open, watchedUnder, " six"), newest.length > 6 ? all("activity", v.watched) : "");
  if (reviews.length) out += block("Latest reviews", reviewCards(reviews, opts), v.reviewed > reviews.length ? all("reviews", v.reviewed) : "");
  // With no activity to show, the page starts with what there is instead.
  if (!has.activity(v) || opts.fixed) {
    if (rows(v.watchlist).length) out += block("Watchlist", posterRow(v.watchlist.slice(0, 6), opts.open, null, " six"), v.saved > 6 ? all("watchlist", v.saved) : "");
    if (rows(v.lists).length) out += block("Lists", listCards(v, opts));
  }
  return wrap(out);
}
