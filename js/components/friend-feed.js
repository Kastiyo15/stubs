// The Friends page's rows and small parts. Everything here may have been written
// by another person, so all of it is escaped and pictures are checked.
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { fmtDate, parseDate, today } from "../core/format.js";
import { okDate, okRating, safeImg } from "../core/validation.js";
import { matchOf } from "./compare-view.js";
import { firstName, posters, youStars } from "./profile-page.js";
import { avatar, marks, opener, reviewText, starsHtml } from "./profile-view.js";

const STAR = '<span class="star" aria-hidden="true">★</span>';
const text = (v) => (typeof v === "string" ? v : "");
const rows = (v) => (Array.isArray(v) ? v : []);
export const FEED_KINDS = [["", "Everything"], ["reviews", "Reviews"], ["film", "Films"], ["tv", "TV"]];
const small = (t, size = "w92") => { const po = safeImg(text(t.po)); return po ? '<img alt="" loading="lazy" src="' + IMG + size + po + '">' : '<span class="noposter" aria-hidden="true"></span>'; };
const year = (t) => (Number(t.year) ? " <small>" + Number(t.year) + "</small>" : "");

// "Today", "3d", "2w", then the date.
export function age(date) {
  const then = parseDate(okDate(date)), days = then && Math.round((parseDate(today()) - then) / 86400000);
  if (!then) return "";
  if (days === 0) return "Today";
  if (days < 0 || days > 34) return esc(fmtDate(okDate(date)));
  const [n, short, long] = days < 14 ? [days, "d", " day"] : [Math.floor(days / 7), "w", " week"];
  return '<span aria-hidden="true">' + n + short + '</span><span class="sr">' + n + long + (n === 1 ? "" : "s") + " ago</span>";
}
// "S1–S3, S5" as words. Anything else is left out.
export function seasonWords(seasons) {
  const parts = text(seasons).split(", ");
  if (!parts.every((p) => /^S\d{1,3}(–S\d{1,3})?$/.test(p))) return "";
  const said = parts.map((p) => p.replaceAll("S", "").replace("–", " to "));
  return (said.length > 1 || said[0].includes(" ") ? "seasons " : "season ") + (said.length > 1 ? said.slice(0, -1).join(", ") + " and " : "") + said.at(-1);
}
// Viewings and what happened on the reader's own reviews, in one order. Three or
// more titles a friend logged for one day, without reviews, share a row.
export function feedRows(items, events = [], end = true) {
  const list = [];
  for (const x of rows(items)) {
    const last = list.at(-1);
    if (x.review) { list.push({ day: x.watched, items: [x] }); continue; }
    // A review in the middle of a day doesn't split the rest of it.
    const same = list.findLast((r) => r.day === x.watched && !r.items[0].review && r.items[0].person.id === x.person.id);
    if (same && last.day === x.watched) same.items.push(x); else list.push({ day: x.watched, items: [x] });
  }
  // The last day may go on in the part that hasn't been read yet.
  if (!end && list.length > 1) {
    const { day, items: [x] } = list.at(-1);
    while (list.length > 1 && list.at(-1).day === day && list.at(-1).items[0].person.id === x.person.id) list.pop();
  }
  const out = list.flatMap((r) => (r.items.length > 2 ? [r] : r.items.map((x) => ({ day: r.day, items: [x] }))));
  const oldest = out.at(-1)?.day || "";
  for (const e of [...rows(events)].reverse()) {
    const day = okDate(text(e.at).slice(0, 10));
    if (!end && day < oldest) continue;
    const at = out.findIndex((r) => r.day <= day);
    out.splice(at < 0 ? out.length : at, 0, { day, event: e });
  }
  return out;
}

const face = (p) => '<button type="button" class="face-link" data-friend="open" data-person="' + esc(p.id) + '" aria-label="' + esc("Open " + text(p.name) + "’s profile") + '">' + avatar(p, "line") + "</button>";
const li = (look, who, body, r) => '<li class="fr-row' + look + '">' + who + body + '<span class="fr-age">' + age(r.day) + "</span></li>";
const name = (p) => "<b>" + esc(firstName(p)) + "</b>";
function logRow(r, opts) {
  const [x] = r.items, seasons = x.kind === "tv" ? seasonWords(x.seasons) : "";
  return li("", face(x.person), opener(x, true, small(x), " fr-poster").replace("<button ", '<button tabindex="-1" aria-hidden="true" ') + '<div class="fr-words"><p>' + name(x.person) + (x.again === true ? " rewatched " : " watched ") + (seasons ? seasons + " of " : "") +
    opener(x, true, "<b>" + esc(text(x.title)) + "</b>", " text") + year(x) + "</p>" + marks(x) + '</div><div class="fr-mine">' + opts.mine(x) + "</div>", r);
}
const reviewRow = (r, opts) => { const [x] = r.items; return li(" fr-review", face(x.person), opener(x, true, small(x, "w185"), " fr-poster").replace("<button ", '<button tabindex="-1" aria-hidden="true" ') + '<div class="fr-words"><p>' + name(x.person) + " reviewed</p>" +
  opener(x, true, "<b>" + esc(text(x.title)) + "</b>" + year(x), " text fr-title") + marks(x, false) + reviewText(x.review, opts.covered(x)) + opts.under(x) + "</div>", r); };
function groupRow(r) {
  const [x] = r.items, few = r.items.slice(0, 12), rest = r.items.length - few.length;
  return li(" fr-group", face(x.person), '<div class="fr-words"><p>' + name(x.person) + " logged <b>" + r.items.length + ' titles</b></p><ul class="fr-many">' + few.map((t) => { const rating = okRating(t.rating);
    return "<li>" + opener(t, true, small(t) + '<span class="sr">' + esc(text(t.title)) + "</span>") + (rating ? '<span class="fr-score">' + rating + STAR + '<span class="sr"> out of 5</span></span>' : "") + "</li>"; }).join("") + (rest ? '<li class="fr-rest">+' + rest + "</li>" : "") + "</ul></div>", r);
}
function eventRow(r, opts) {
  const e = r.event, p = opts.person(e), said = text(e.said);
  return li(" fr-event" + (e.fresh ? " fresh" : ""), p.known ? face(p) : avatar(p, "line"), '<div class="fr-words"><p>' + name(p) + (e.liked && said ? " liked and commented on" : said ? " commented on" : " liked") + " your review of <b>" + esc(text(e.title)) + "</b>" + (e.fresh ? ' <span class="fr-new">New</span>' : "") + "</p>" + (said ? '<p class="fr-said">“' + esc(said) + "”</p>" : "") +
    '</div><div class="fr-mine"><button type="button" class="pro-add" data-news="' + esc(e.id) + '" aria-label="' + esc((said ? "Reply on" : "Open") + " your review of " + text(e.title)) + '">' + (said ? "Reply" : "View") + "</button></div>", r);
}
// opts: mine(title), covered(title) and under(viewing) as elsewhere; person(event).
export const feedHtml = (list, opts) => '<ul class="fr-rows">' + list.map((r) => (r.event ? eventRow(r, opts) : r.items.length > 2 ? groupRow(r) : r.items[0].review ? reviewRow(r, opts) : logRow(r, opts))).join("") + "</ul>";
// What the reader's own library says: their stars, or a way to save it.
export const mineHtml = (t, m, want) => (m.seen ? youStars(m.rating) : m.saved ? '<span class="pro-you">On your watchlist</span>' : t.tmdb ? '<button type="button" class="pro-add" data-want="' + esc(JSON.stringify(want)) + '" aria-label="' + esc("Add " + text(t.title) + " to your watchlist") + '">+ Watchlist</button>' : "");
export const feedTools = (pick, friends) => '<div class="pro-tools"><div class="pro-chips" role="group" aria-label="Show">' + FEED_KINDS.map(([k, label]) => '<button type="button" class="chip" data-feed="' + k + '" aria-pressed="' + (pick.kind === k) + '">' + label + "</button>").join("") + "</div>" +
  (friends.length > 1 ? '<div class="pro-picks"><select id="feed-person" aria-label="Friend"><option value="">All friends</option>' + friends.map((p) => '<option value="' + esc(p.id) + '"' + (p.id === pick.person ? " selected" : "") + ">" + esc(text(p.name)) + "</option>").join("") + "</select></div>" : "") + "</div>";

/* ---------- beside the feed ---------- */
const pair = (p, rating) => "<span>" + avatar(p, "mini") + starsHtml(rating) + "</span>";
export const bothHtml = (list, person, me) => '<ul class="pro-lines">' + rows(list).map((t) => '<li class="pro-line">' + small(t) + "<div>" + opener(t, true, "<b>" + esc(text(t.title)) + "</b>", " text") + '<p class="pro-pair">' + pair(person(t), t.theirs) + pair(me, t.mine) + "</p></div></li>").join("") + "</ul>";
export const lovedHtml = (list, person) => posters(list, true, (t) => '<p class="fr-by">' + avatar(person(t), "mini") + '<span class="sr">' + esc(text(person(t).name)) + ", </span><span>" + okRating(t.rating) + STAR + '<span class="sr"> out of 5</span></span></p>', " four");
const matchCell = (g) => { const m = matchOf(g && { rated: g.rated, gap: g.gap === null ? NaN : Number(g.gap) }); return g ? '<span class="fr-match"' + (m === null ? ' title="A match needs 5 titles you’ve both rated"' : "") + "><b>" + (m === null ? "–" : m + "%") + "</b><small>match</small></span>" : ""; };
// glance: what the account says about each of them, or null until it has.
export const friendRows = (friends, glance, look = "", note = null) => '<ul class="fr-friends' + look + '">' + friends.map((p) => {
  const g = glance?.get(p.id), last = text(g?.last?.title);
  return '<li><button type="button" class="fr-friend" data-friend="open" data-person="' + esc(p.id) + '">' + avatar(p, "line") + "<span><b>" + esc(text(p.name)) + "</b><small>" + (note ? note(p) : "") + (last ? "<span>Last watched " + esc(last) + "</span>" : note ? "" : "@" + esc(p.username)) + "</small></span>" + matchCell(g) + "</button></li>";
}).join("") + "</ul>";
export const faceStrip = (friends) => '<ul class="fr-faces">' + friends.map((p) => '<li><button type="button" data-friend="open" data-person="' + esc(p.id) + '" aria-label="' + esc("Open " + text(p.name) + "’s profile") + '">' + avatar(p, "strip") + "<span>" + esc(firstName(p)) + "</span></button></li>").join("") +
  '<li><button type="button" data-friend="find" aria-label="Find people"><span class="fr-find" aria-hidden="true">+</span><span>Find</span></button></li></ul>';
