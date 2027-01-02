// The page about one person: the reader's own profile and a friend's look and
// work the same. `v` is what that person shares (or this device's library) and
// `s` their counts. Both may hold other people's words, so everything is escaped.
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { parseDate } from "../core/format.js";
import { SORTS, STARS } from "../core/profile-titles.js";
import { okDate, okRating, safeImg } from "../core/validation.js";
import { compareCounts, compareView, matchNote, matchOf } from "./compare-view.js";
import { badgePart } from "./badges.js";
import { pageTabs, section } from "./page-hero.js";
import { ago, avatar, covers, marks, NOTE, more, opener, reviewCards, starsHtml } from "./profile-view.js";

const text = (v) => (typeof v === "string" ? v : "");
const rows = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
const plain = (v) => (Array.isArray(v) ? v : []);
const whole = (v) => (Number.isFinite(v) ? v : 0);
const number = (v) => whole(v).toLocaleString();
export const firstName = (v) => text(v.name).trim().split(/\s+/)[0] || text(v.username) || "them";
const to = (tab, label, about, more = "") => '<button type="button" class="part-link" data-tab="' + tab + '"' + more + (about ? ' aria-label="' + esc(about) + '"' : "") + ">" + label + "</button>";

/* ---------- the top ---------- */
// Everything but the name is HTML. line: their level.
export const personHead = ({ back = "", name, face, sub = "", bio = "", line = "", acts = "", stats = "" }) => '<header class="hero-head pro-top">' + back + '<div class="pro-who">' + face +
  '<div class="pro-words"><div class="pro-name"><h1 tabindex="-1">' + esc(name) + "</h1>" + (acts ? '<div class="pro-acts">' + acts + "</div>" : "") + "</div>" + (sub ? '<p class="hero-sub">' + sub + "</p>" : "") + (bio ? '<p class="hero-bio">' + bio + "</p>" : "") + line + '</div><div class="pro-stat-slot">' + stats + "</div>" + "</div></header>";
export function statStrip(v, s, match) {
  const all = [Number.isFinite(v.watched) && [number(v.watched), v.watched === 1 ? "title" : "titles"], s && [number(plain(s.months).reduce((a, n) => a + whole(n), 0)), "this year"],
    Number.isFinite(v.average) && [v.average.toFixed(1) + '<span class="stars" aria-hidden="true"> ★</span>', "average"], match && [match, "match"]].filter(Boolean);
  return all.length ? '<ul class="pro-stats">' + all.map(([value, label]) => "<li><b>" + value + "</b> <span>" + label + "</span></li>").join("") + "</ul>" : "";
}
// Only what this person shares gets a tab. `friend` adds the comparison.
// own: your page, where badges is a number and that tab is always there.
// races: how many challenges the reader shares with them.
export const personTabs = (v, s, friend, races = 0) => [["profile", v.own ? "Overview" : "Profile"], Array.isArray(v.activity) && ["diary", "Diary", s ? s.dated : undefined], Array.isArray(v.activity) && ["titles", "Films and TV", v.watched], v.stats === true && ["stats", v.own ? "Shared stats" : "Stats"],
  Array.isArray(v.activity) && v.reviewed > 0 && ["reviews", "Reviews", v.reviewed], (v.own || rows(v.badges).length > 0) && ["badges", "Badges", v.own ? v.badges : rows(v.badges).length], Array.isArray(v.watchlist) && ["watchlist", "Watchlist", v.saved], rows(v.lists).length > 0 && ["lists", "Lists", rows(v.lists).length],
  friend && ["challenges", "Challenges", races], friend && ["together", "You and " + esc(firstName(v))]].filter(Boolean);
export const personTabBar = (tabs, on, name) => (tabs.length > 1 ? pageTabs(tabs, on, "tab", name) : "");

/* ---------- small parts ---------- */
export const posters = (list, open, under, look = "") => '<ul class="pro-posters' + look + '">' + rows(list).map((t) => {
  const po = safeImg(text(t.po)), year = Number(t.year) || 0, name = esc(text(t.title)) + (year ? " " + year : "");
  // The name is under the picture, so it shows whenever the picture doesn't.
  return "<li>" + opener(t, open, '<span class="pro-poster" title="' + name + '"><span>' + name + "</span>" + (po ? '<img alt="" loading="lazy" src="' + IMG + "w185" + po + '">' : "") + "</span>") + (under ? under(t) : "") + "</li>";
}).join("") + "</ul>";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthOf = (day) => day.slice(0, 7), thisYear = () => String(new Date().getFullYear());
const badge = (month) => { const [y, m] = month.split("-"); return '<span class="pro-month"><b>' + MONTHS[m - 1] + "</b>" + (y === thisYear() ? "" : "<small>" + y + "</small>") + "</span>"; };
const dated = (list) => rows(list).filter((t) => okDate(t.watched) && parseDate(t.watched));
// The latest viewings as plain lines, under the month they belong to.
function shortDiary(list, open) {
  const months = [];
  for (const t of list) {
    if (months.at(-1)?.month !== monthOf(t.watched)) months.push({ month: monthOf(t.watched), items: [] });
    months.at(-1).items.push(t);
  }
  return '<div class="pro-log">' + months.map(({ month, items }) => "<div>" + badge(month) + "<ul>" + items.map((t) => '<li><span class="pro-day">' + Number(t.watched.slice(8)) + "</span>" + opener(t, open, "<span>" + esc(text(t.title)) + "</span>", " text") + starsHtml(t.rating) + "</li>").join("") + "</ul></div>").join("") + "</div>";
}
const bars = (list, label, names) => { const values = plain(list).map(whole), top = Math.max(1, ...values); return '<div class="pro-bars" role="img" aria-label="' + esc(label) + '">' + values.map((n, i) => '<span title="' + esc(names[i] + ": " + n.toLocaleString()) + '"><i' + (n === top ? ' class="top"' : "") + ' style="height:' + Math.max(3, Math.round(n / top * 100)) + '%"></i></span>').join("") + "</div>"; };
function ratingsPart(s) {
  const values = plain(s?.ratings).map(whole), total = values.reduce((a, n) => a + n, 0);
  if (values.length !== 10 || !total) return "";
  const names = values.map((_, i) => (i + 1) / 2 + (i === 1 ? " star" : " stars")), most = values.indexOf(Math.max(...values));
  return section("ratings", "Ratings", '<div class="pro-hist"><span class="stars" aria-hidden="true">★</span>' + bars(values, number(total) + " ratings. Most often " + names[most] + ", " + number(values[most]) + " times.", names) + '<span class="stars" aria-hidden="true">★★★★★</span></div>', '<span class="pro-count">' + number(total) + "</span>");
}
function genresPart(s) {
  const list = rows(s?.genres).filter((g) => whole(g.n) > 0), top = Math.max(1, ...list.map((g) => g.n));
  return list.length ? section("genres", "Most watched", '<ul class="pro-genres">' + list.map((g) => "<li><span>" + esc(text(g.name)) + '</span><i aria-hidden="true"><i style="width:' + Math.round(g.n / top * 100) + '%"></i></i><small>' + number(g.n) + "</small></li>").join("") + "</ul>") : "";
}
function yearPart(s) {
  const months = plain(s?.months).map(whole), total = months.reduce((a, n) => a + n, 0);
  return months.length === 12 && total ? section("year", String(whole(s.year)), bars(months, months.map((n, i) => LONG[i] + " " + n).join(", "), LONG) + '<div class="pro-letters" aria-hidden="true">' + MONTHS.map((m) => "<span>" + m[0] + "</span>").join("") + "</div>", '<span class="pro-count">' + number(total) + " logged</span>") : "";
}
// Two people's stars for one title.
const pair = (t, v, me) => '<p class="pro-pair"><span><span class="sr">' + esc(firstName(v)) + " gave it </span>" + avatar(v, "mini") + starsHtml(t.theirs) + '</span><span><span class="sr">You gave it </span>' + avatar(me || { name: "You" }, "mini") + starsHtml(t.mine) + "</span></p>";
function togetherPart(v, c, me) {
  const match = matchOf(c), one = (label, t) => (t ? '<li class="pro-line">' + poster(t) + "<div><small>" + label + "</small>" + opener(t, true, "<b>" + esc(text(t.title)) + "</b>", " text") + pair(t, v, me) + "</div></li>" : "");
  if (!c || !Number.isFinite(c.seen)) return "";
  const lines = one("You agree on", rows(c.agree)[0]) + one("You disagree on", rows(c.differ)[0]);
  return section("together", "You and " + esc(firstName(v)), '<p class="pro-match">' + (match === null ? "" : "<b>" + match + "%</b>") + "<span>" + (match === null ? matchNote(c) + "." : "taste match, from " + number(c.rated) + " titles you’ve both rated") + "</span></p>" + (lines ? '<ul class="pro-lines">' + lines + "</ul>" : ""), to("together", "Compare", "Compare with " + firstName(v)));
}
const poster = (t) => { const po = safeImg(text(t.po)); return po ? '<img alt="" loading="lazy" src="' + IMG + "w92" + po + '">' : '<span class="noposter" aria-hidden="true"></span>'; };
export const listLinks = (list, href) => '<ul class="pro-lists">' + rows(list).map((l) => {
  const n = whole(l.count), body = covers(rows(l.items).map((t) => t.po)) + "<span><b>" + esc(text(l.name) || "Untitled list") + "</b><small>" + number(n) + (n === 1 ? " title" : " titles") + "</small></span>";
  return "<li>" + (href ? '<a href="' + esc(href(text(l.id))) + '">' + body + "</a>" : "<div>" + body + "</div>") + "</li>";
}).join("") + "</ul>";

/* ---------- the Profile tab ---------- */
// opts: open; fixed (nothing to press); own; c (the comparison), me; reviews,
// covered(title), under(review); listHref(id); tags { part: HTML }; change (HTML
// beside Top picks); badges (HTML); hint (HTML when there are no favourites); people (HTML), peopleSide.
export function profileOverview(v, s, opts = {}) {
  const { open = false, fixed, own, c, me } = opts, who = esc(firstName(v)), tag = (k) => opts.tags?.[k] || "", go = (...a) => (fixed ? "" : to(...a));
  const log = dated(v.activity), shares = Array.isArray(v.activity), reviews = (rows(opts.reviews).length ? rows(opts.reviews) : log.filter((t) => text(t.review))).slice(0, 2);
  const count = (n) => '<span class="pro-count">' + number(n) + "</span>", all = (tab, n, about, label = number(n)) => (n ? (fixed ? count(n) : to(tab, label, about)) : "");
  const picks = (kind) => rows(v.favourites).filter((t) => (t.kind === "tv") === (kind === "tv"));
  const favs = [["film", "Films"], ["tv", "Shows"]].filter(([k]) => picks(k).length).map(([k, label]) => "<div>" + posters(picks(k), open, null, " four") + '<p class="pro-under">' + label + "</p></div>").join("");
  const saved = rows(v.watchlist), both = rows(c?.watchlist), n = whole(c?.saved);
  const watchlist = saved.length ? section("watchlist", "Watchlist", posters(saved.slice(0, 5), open, null, " five") + (n && both[0] ? '<p class="pro-under">' + (n === 1 ? "<b>" + esc(text(both[0].title)) + "</b> is" : "<b>" + number(n) + " titles</b> are") + " on yours too</p>" : ""), tag("watchlist") + all("watchlist", whole(v.saved) || saved.length, "Whole watchlist")) : "";
  const lists = rows(v.lists).length ? section("lists", "Lists", listLinks(rows(v.lists).slice(0, 3), fixed ? null : opts.listHref), all("lists", rows(v.lists).length, "All lists")) : "";
  const recent = log.slice(0, 8), loved = rows(s?.loved);
  const main = (favs || opts.hint ? section("favourites", "Top picks", (favs && '<div class="pro-favs">' + favs + "</div>") + (opts.hint || ""), tag("favourites") + (opts.change || "")) : "") +
    (recent.length ? section("recent", "Recently watched", posters(recent, open, marks, " eight"), tag("activity") + go("diary", "All", "All of the diary")) : "") +
    (loved.length ? section("loved", "Loved by " + who + ", not seen by you", posters(loved, open, marks, " eight"), go("titles", "All", "All titles you haven’t seen", ' data-loved="1"')) : "") +
    (reviews.length ? section("reviews", "Latest reviews", reviewCards(reviews, { ...opts, open }, " plain"), tag("reviews") + (v.reviewed > reviews.length ? all("reviews", v.reviewed, "All " + number(v.reviewed) + " reviews", "All " + number(v.reviewed)) : "")) : "");
  const diary = log.length ? section("diary", "Diary", shortDiary(log.slice(0, 14), open), s ? all("diary", whole(s.dated), "All " + number(s.dated) + " diary entries") : go("diary", "All", "All of the diary")) : "";
  const badges = opts.badges || (rows(v.badges).length ? section("badges", "Badges", badgePart(rows(v.badges), plain(v.badge_picks)), fixed ? count(v.badges.length) : to("badges", "All " + number(v.badges.length), "All badges")) : "");
  const middle = diary + ratingsPart(s) + genresPart(s), side = (own || fixed ? "" : togetherPart(v, c, me)) + (main ? watchlist + lists : "") + (opts.people ? section("people", "Friends", opts.people, opts.peopleSide || "") : "");
  const first = main || watchlist + lists;
  // Badges on their own are the page. Otherwise they start the last column, and on a smaller screen the one beside the favourites.
  const medals = first ? badges : "", part = (name, html) => (html ? '<div class="' + name + '">' + html + "</div>" : "");
  return '<div class="pro-cols' + (middle && (side || medals) ? "" : middle || side || medals ? " two" : " one") + '"><div>' + (first || badges || (shares ? '<p class="hint">Nothing with a date yet.</p>' : "")) + "</div>" + part("pro-medals", medals) + part("pro-middle", middle) + part("pro-last", side) + "</div>";
}

/* ---------- Diary, and Films and TV ---------- */
const select = (name, label, options, on) => '<select data-pick="' + name + '" aria-label="' + label + '">' + options.map(([k, t]) => '<option value="' + esc(String(k)) + '"' + (String(k) === String(on) ? " selected" : "") + ">" + esc(String(t)) + "</option>").join("") + "</select>";
// f: the choices so far. unseen: whether "Not seen by you" makes sense here.
export function titleTools(part, f, s, unseen) {
  const chip = (key, value, label, on) => '<button type="button" class="chip" data-chip="' + key + '" data-value="' + value + '" aria-pressed="' + !!on + '">' + label + "</button>";
  const years = plain(s?.years).filter(Number.isInteger), sorts = part === "diary" ? ["newest", "oldest", "rating"] : ["newest", "rating", "title", "release"];
  return '<div class="pro-tools"><div class="pro-chips" role="group" aria-label="Show">' + chip("kind", "", "All", !f.kind) + chip("kind", "film", "Films", f.kind === "film") + chip("kind", "tv", "TV", f.kind === "tv") + (unseen ? chip("unseen", "1", "Not seen by you", f.unseen) : "") + '</div><div class="pro-picks">' +
    (years.length ? select("year", "Year watched", [["", "Any year"], ...years.map((y) => [y, y])], f.year) : "") + select("stars", "Rating", STARS, f.stars) + select("sort", "Order", sorts.map((k) => [k, part === "titles" && k === "newest" ? "Last watched" : SORTS[k]]), f.sort) + "</div></div>";
}
// opts: open, mine(title) (HTML for the reader's side), person (whose reviews
// these are, null for the reader's own), talk (reviews can be opened).
export function diaryRows(list, f, opts = {}) {
  const byDate = f.sort !== "rating";
  let month = "";
  return '<ul class="pro-diary' + (byDate ? "" : " loose") + '">' + dated(list).map((t) => {
    const now = monthOf(t.watched), first = byDate && now !== month, po = safeImg(text(t.po)), year = Number(t.year) || 0, title = text(t.title);
    month = now;
    return (first ? '<li class="pro-heading"><h2>' + LONG[now.slice(5) - 1] + " " + now.slice(0, 4) + "</h2></li>" : "") + '<li class="pro-row"><span class="pro-badge">' + (first ? badge(now) : "") + '</span><span class="pro-day">' + (byDate ? Number(t.watched.slice(8)) : esc(ago(t.watched))) + "</span>" +
      opener(t, opts.open, (po ? '<img alt="" loading="lazy" src="' + IMG + "w92" + po + '">' : '<span class="noposter" aria-hidden="true"></span>') + '<span class="pro-title"><b>' + esc(title) + "</b>" + (year ? " <small>" + year + "</small>" : "") + "</span>") +
      '<span class="pro-year">' + (year || "") + '</span><span class="pro-marks">' + marks(t, false) + (text(t.review) ? (opts.talk ? '<button type="button" class="pro-note" data-thread="' + esc(text(t.id)) + '"' + (opts.person ? ' data-person="' + esc(opts.person) + '"' : "") + ' aria-label="' + esc("Read the review of " + title) + '">' + NOTE + "</button>" : '<span class="pro-note">' + NOTE + '<span class="sr">Reviewed</span></span>') : "") + "</span>" +
      '<span class="pro-mine">' + (opts.mine?.(t) || "") + "</span></li>";
  }).join("") + "</ul>";
}
export const diaryAside = (s) => { const all = yearPart(s) + ratingsPart(s) + genresPart(s); return all && '<aside class="pro-aside" aria-label="At a glance">' + all + "</aside>"; };

/* ---------- the other tabs ---------- */
export const reviewsTab = (list, opts = {}) => (rows(list).length ? reviewCards(rows(list), opts, " plain pair") + more("reviews", opts.more) : '<p class="hint">' + (list ? "Nothing with a date yet." : "Loading…") + "</p>");
export const watchlistTab = (v, opts = {}) => (rows(v.watchlist).length ? posters(v.watchlist, opts.open, opts.under, " dense") + more("watchlist", opts.more && v.saved > rows(v.watchlist).length) : '<p class="hint">Nothing on it at the moment.</p>');
export const youStars = (rating) => (okRating(rating) ? '<span class="pro-you">You ' + starsHtml(rating) + "</span>" : '<span class="pro-you">Seen by you</span>');
// The whole comparison, under the match.
export function togetherTab(v, c, me, note) {
  if (!c) return '<p class="hint" role="status">' + (note ? esc(note) : "Loading…") + "</p>";
  const match = matchOf(c);
  return '<div class="pro-versus">' + avatar(v, "mid") + avatar(me || { name: "You" }, "mid") + (Number.isFinite(c.seen) ? '<p class="pro-match">' + (match === null ? "" : "<b>" + match + "%</b>") + "<span>" + matchNote(c) + "</span></p>" : "") + compareCounts(c) + "</div>" + compareView(c);
}
