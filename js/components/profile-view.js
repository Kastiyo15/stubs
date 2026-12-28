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
export const posterRow = (titles) => '<ul class="profile-posters">' + rows(titles).map((t) => {
  const po = safeImg(text(t.po)), name = text(t.title), year = Number(t.year) || 0;
  return "<li>" + (po ? '<img alt="" loading="lazy" src="' + IMG + "w185" + po + '">' : '<span class="noposter" aria-hidden="true"></span>') +
    "<span>" + esc(name) + (year ? " <small>" + year + "</small>" : "") + "</span></li>";
}).join("") + "</ul>";
const section = (title, body) => '<section class="profile-part"><h3>' + title + "</h3>" + body + "</section>";
const count = (n, one, many) => number(n) + " " + (n === 1 ? one : many);

function activityRow(a) {
  const po = safeImg(text(a.po)), rating = okRating(a.rating), year = Number(a.year) || 0;
  return '<li class="profile-log">' + (po ? '<img alt="" loading="lazy" src="' + IMG + "w92" + po + '">' : '<span class="noposter" aria-hidden="true"></span>') +
    "<div><b>" + esc(text(a.title)) + "</b>" + (year ? " <small>" + year + "</small>" : "") + '<p class="note">' + esc(fmtDate(okDate(a.watched))) +
    (rating ? ' <span class="stars" role="img" aria-label="' + rating + ' out of 5">' + stars(rating) + "</span>" : "") + "</p>" +
    (text(a.review) ? '<p class="profile-review">' + esc(a.review) + "</p>" : "") + "</div></li>";
}
export function profileView(v) {
  let out = profileHead(v);
  if (rows(v.favourites).length) for (const [kind, title] of [["film", "Favourite films"], ["tv", "Favourite shows"]]) {
    const picked = v.favourites.filter((t) => (t.kind === "tv" ? "tv" : "film") === kind);
    if (picked.length) out += section(title, posterRow(picked));
  }
  if (Array.isArray(v.activity)) out += section("Recent activity", '<p class="note">' + count(v.watched, "title", "titles") + " watched · " + count(v.rated, "rating", "ratings") +
    (Number.isFinite(v.reviewed) ? " · " + count(v.reviewed, "review", "reviews") : "") + "</p>" +
    (v.activity.length ? '<ul class="profile-logs">' + v.activity.map(activityRow).join("") + "</ul>" : ""));
  if (Array.isArray(v.watchlist)) out += section("Watchlist", '<p class="note">' + count(v.saved, "title", "titles") + (v.saved > v.watchlist.length ? ", first " + v.watchlist.length + " shown" : "") + "</p>" + posterRow(v.watchlist));
  for (const l of rows(v.lists)) out += section(esc(text(l.name) || "Untitled list"), '<p class="note">' + count(l.count, "title", "titles") + "</p>" +
    (text(l.desc) ? "<p>" + esc(l.desc) + "</p>" : "") + posterRow(l.items));
  return '<div class="profile-view">' + out + "</div>";
}
