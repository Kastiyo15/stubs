// A profile as someone else receives it. Everything in `v` may have been written
// by another person, so all of it is escaped and pictures are checked.
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { safePhoto } from "../core/profile.js";
import { okDate, okRating, safeImg } from "../core/validation.js";
import { stars } from "./ratings.js";

const text = (v) => (typeof v === "string" ? v : "");
const rows = (v) => (Array.isArray(v) ? v : []);
const number = (v) => (Number.isFinite(v) ? v.toLocaleString() : "0");
export function avatar(p, size = "") {
  const photo = safePhoto(p.photo), name = text(p.name) || text(p.username);
  return '<span class="avatar' + (size ? " " + size : "") + '" aria-hidden="true">' + (photo ? '<img alt="" src="' + photo + '">' : esc([...name][0]?.toUpperCase() || "?")) + "</span>";
}
export const profileHead = (p, extra = "") =>
  '<div class="profile-head">' + avatar(p, "big") + '<div><h2>' + esc(text(p.name)) + '</h2><p class="note">@' + esc(text(p.username)) + "</p>" +
  (text(p.bio) ? '<p class="profile-bio">' + esc(p.bio) + "</p>" : "") + extra + "</div></div>";
// With `open`, a title is a button that opens its details.
const opener = (t, open, body, extra = "") => (open && t.tmdb ? '<button type="button" class="title-open' + extra + '" data-title="' +
  esc(JSON.stringify({ kind: t.kind === "tv" ? "tv" : "film", tmdb: Number(t.tmdb) || 0, title: text(t.title), year: Number(t.year) || "", po: safeImg(text(t.po)) || "" })) + '">' + body + "</button>" : body);
// Covered when the reader hasn't seen the title, because it may give things away.
export const reviewText = (review, covered) => (!text(review) ? "" : covered
  ? '<details class="review-cover"><summary>Show review · not watched yet</summary><p class="profile-review">' + esc(review) + "</p></details>"
  : '<p class="profile-review">' + esc(review) + "</p>");
export const posterItems = (titles, open) => rows(titles).map((t) => {
  const po = safeImg(text(t.po)), name = text(t.title), year = Number(t.year) || 0;
  return "<li>" + opener(t, open, (po ? '<img alt="" loading="lazy" src="' + IMG + "w185" + po + '">' : '<span class="noposter" aria-hidden="true"></span>') +
    "<span>" + esc(name) + (year ? " <small>" + year + "</small>" : "") + "</span>") + "</li>";
}).join("");
export const posterRow = (titles, open) => '<ul class="profile-posters">' + posterItems(titles, open) + "</ul>";
const section = (title, body) => '<section class="profile-part"><h3>' + title + "</h3>" + body + "</section>";
const count = (n, one, many) => number(n) + " " + (n === 1 ? one : many);

// One title with its small poster, and whatever goes under its name.
export function titleRow(t, body, open = true, before = "") {
  const po = safeImg(text(t.po)), year = Number(t.year) || 0;
  return '<li class="profile-log">' + (po ? '<img alt="" loading="lazy" src="' + IMG + "w92" + po + '">' : '<span class="noposter" aria-hidden="true"></span>') +
    "<div>" + before + opener(t, open, "<b>" + esc(text(t.title)) + "</b>" + (year ? " <small>" + year + "</small>" : ""), " text") + body + "</div></li>";
}
// opts: open (titles are buttons), covered(title), who (HTML naming the person),
// under(viewing) (HTML that goes below a review).
export function activityRow(a, opts = {}) {
  const rating = okRating(a.rating);
  return titleRow(a, '<p class="note">' + esc(fmtDate(okDate(a.watched))) +
    (rating ? ' <span class="stars" role="img" aria-label="' + rating + ' out of 5">' + stars(rating) + "</span>" : "") + "</p>" + reviewText(a.review, opts.covered?.(a)) + (text(a.review) && opts.under ? opts.under(a) : ""), !!opts.open, opts.who || "");
}
const more = (part, on, list = "") => (on ? '<button type="button" class="btn sm profile-more" data-more="' + part + '" data-list="' + esc(list) + '">Show more</button>' : "");
export const listBody = (l, opts = {}) => '<p class="note">' + count(l.count, "title", "titles") + "</p>" + (text(l.desc) ? "<p>" + esc(l.desc) + "</p>" : "") +
  posterRow(l.items, opts.open) + more("list", opts.more && l.count > rows(l.items).length, text(l.id)) +
  (opts.copy && l.count ? '<button type="button" class="btn sm profile-more" data-copy="' + esc(text(l.id)) + '" aria-label="' + esc("Save a copy of " + text(l.name)) + '">Save a copy</button>' : "");
// opts.more adds buttons for the rest of each part; the others are as above.
export function profileView(v, opts = {}) {
  let out = profileHead(v);
  if (rows(v.favourites).length) for (const [kind, title] of [["film", "Favourite films"], ["tv", "Favourite shows"]]) {
    const picked = v.favourites.filter((t) => (t.kind === "tv" ? "tv" : "film") === kind);
    if (picked.length) out += section(title, posterRow(picked, opts.open));
  }
  if (Array.isArray(v.activity)) out += section("Recent activity", '<p class="note">' + count(v.watched, "title", "titles") + " watched · " + count(v.rated, "rating", "ratings") +
    (Number.isFinite(v.reviewed) ? " · " + count(v.reviewed, "review", "reviews") : "") + "</p>" +
    (v.activity.length ? '<ul class="profile-logs">' + v.activity.map((a) => activityRow(a, opts)).join("") + "</ul>" + more("activity", opts.more && v.activity.length >= 30) : ""));
  if (Array.isArray(v.watchlist)) out += section("Watchlist", '<p class="note">' + count(v.saved, "title", "titles") + (!opts.more && v.saved > v.watchlist.length ? ", first " + v.watchlist.length + " shown" : "") + "</p>" + posterRow(v.watchlist, opts.open) + more("watchlist", opts.more && v.saved > v.watchlist.length));
  for (const l of rows(v.lists)) out += section(esc(text(l.name) || "Untitled list"), listBody(l, opts));
  return '<div class="profile-view">' + out + "</div>";
}
