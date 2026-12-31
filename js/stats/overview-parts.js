// The sections of the Stats overview. Each takes plain facts and returns its
// markup, or nothing when there isn't enough to say.
import { stars } from "../components/ratings.js";
import { IMG, MONTHS } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { parseDate } from "../core/format.js";
import { catalogueKey } from "../core/franchise-catalogue.js";
import { avgOf } from "../core/library.js";
import { safeImg } from "../core/validation.js";

const count = (n) => n.toLocaleString("en-GB");
const plural = (n, one, many = one + "s") => count(n) + " " + (n === 1 ? one : many);
const percent = (n, d) => Math.round((100 * n) / d) + "%";
const STAR = '<span class="ov-star" aria-hidden="true">★</span><span class="sr"> stars</span>';
const rated = (n) => '<b class="ov-gold">' + n + " " + STAR + "</b>";
const and = (parts) => (parts.length < 2 ? parts.join("") : parts.slice(0, -1).join(", ") + " and " + parts.at(-1));
const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const inWords = (n) => words[n] ?? count(n);
const longDate = (day) => { const d = parseDate(day); return d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear(); };
// A button wraps as one box, so words that must follow the title without a gap go inside it.
const link = (e, tail = "") => '<button type="button" class="ov-link" data-detail="' + esc(e.id) + '">' + (tail ? "<u>" + esc(e.title) + "</u>" + esc(tail) : esc(e.title)) + "</button>";
// Long titles get a smaller headline, so they never fill the screen.
const heading = (text, size = "") => "<h3" + (size || text.length > 40 ? ' class="' + (text.length > 40 ? "small" : size) + '"' : "") + ">" + esc(text) + "</h3>";

const wideOf = (e) => safeImg(e?.bd), posterOf = (e) => safeImg(e?.po);
const picture = (path, size, cls = "") => path ? '<img' + (cls ? ' class="' + cls + '"' : "") + ' src="' + IMG + size + esc(path) + '" alt="" loading="lazy" decoding="async">' : "";
// A wide picture where the title has one, or its poster cropped to fit.
const cover = (e, size = "w1280") => wideOf(e) ? picture(wideOf(e), size) : picture(posterOf(e), "w780");
const poster = (e) => picture(posterOf(e) || wideOf(e), "w342");

/* ---------- opening figure ---------- */
export function lengthInDays(minutes) {
  const days = minutes / 1440, whole = Math.floor(days), part = days - whole;
  if (days < 1) return "";
  const said = part < 0.1 ? plural(whole, "day") : part < 0.5 ? "more than " + plural(whole, "day") : "nearly " + plural(whole + 1, "day");
  return "That’s " + said + " without a break.";
}

const NOUN = { all: "title", film: "film", tv: "show" };
export function leadSection({ kind, year, films, tv, completed, average, filmMinutes, tvMinutes, unknown = 0, art, thisYear }) {
  const total = filmMinutes + tvMinutes, titles = films + tv, inHours = total >= 60, hours = Math.floor(total / 60), tvHours = Math.floor(tvMinutes / 60);
  const when = year === "all" ? "You’ve" : "In " + year + (year === thisYear ? " you’ve" : " you");
  const what = when + " watched" + (inHours ? (kind === "film" ? " films" : kind === "tv" ? " TV" : "") + " for" : "");
  const kinds = and([films && plural(films, "film"), tv && plural(tv, "show")].filter(Boolean));
  const finished = titles < 2 || !completed ? "" : completed === titles ? ", all of them finished" : ", " + count(completed) + " of them finished";
  const split = kind === "all" && inHours && filmMinutes && tvMinutes
    ? '<div class="ov-split"><div class="split" aria-hidden="true"><i style="width:' + percent(tvMinutes, total) + ';background:var(--tv)"></i><i style="width:' + (100 - Math.round((100 * tvMinutes) / total)) + '%;background:var(--film)"></i></div>' +
      "<p><span>" + plural(tvHours, "hour") + " of TV</span><span>" + plural(hours - tvHours, "hour") + " of film</span></p></div>" : "";
  const kindName = art?.kind === "tv" ? "shows" : "films";
  return '<section class="ov-lead' + (art ? "" : " plain") + '">' + (art ? '<div class="ov-lead-art" aria-hidden="true">' + cover(art) + "</div>" : "") +
    '<div class="ov-lead-words"><h2><span>' + what + '</span><strong class="ov-num">' + count(inHours ? hours : titles) + "</strong><span>" + (inHours ? (hours === 1 ? "hour" : "hours") : titles === 1 ? NOUN[kind] : NOUN[kind] + "s") + "</span></h2>" +
    (lengthInDays(total) ? '<p class="ov-days">' + lengthInDays(total) + "</p>" : "") +
    "<p><b>" + kinds + "</b>" + finished + "." + (average ? " You rate them " + rated(average) + " on average." : "") + "</p>" + split +
    (unknown ? '<p class="ov-aside">' + plural(unknown, "episode") + " without a length " + (unknown === 1 ? "isn’t" : "aren’t") + " counted in the time.</p>" : "") + "</div>" +
    (art ? '<p class="ov-credit">' + link(art, art.rating === 5 ? ", one of your five-star " + kindName : "") + "</p>" : "") + "</section>";
}

/* ---------- favourites ---------- */
export function favouritesSection(top, five, ratedCount, kind) {
  if (!top.length) return "";
  const [first, ...rest] = top;
  const kindOf = (e) => '<span class="kind ' + e.kind + '">' + (e.kind === "tv" ? "TV" : "Film") + "</span>";
  const score = (e) => '<span class="stars" aria-label="' + e.rating + ' out of 5">' + stars(e.rating) + "</span>";
  const noun = NOUN[kind] + (five === 1 ? " has" : "s have");
  const tally = five ? '<div class="ov-five"><strong>' + count(five) + "</strong><p>" + noun + " your full five stars, " + percent(five, ratedCount) + " of all you’ve rated.</p>" +
    '<button type="button" class="ov-link" data-fx="rating" data-fv="5">See ' + (five === 1 ? "it" : "them all") + "</button></div>" : "";
  return '<section class="ov-favourites"><h2>Your favourites</h2><div class="ov-podium' + (rest.length || tally ? "" : " alone") + '">' +
    '<button type="button" class="ov-first" data-detail="' + esc(first.id) + '">' + cover(first) + '<span class="ov-rank" aria-hidden="true">1</span><span class="ov-first-words"><b>' + esc(first.title) + "</b><span>" + kindOf(first) + score(first) + "</span></span></button>" +
    (rest.length || tally ? '<div class="ov-rest">' + rest.map((e, i) => '<button type="button" class="ov-next" data-detail="' + esc(e.id) + '"><span class="ov-poster">' + poster(e) + '<span class="ov-rank" aria-hidden="true">' + (i + 2) + "</span></span><span>" + esc(e.title) + "</span></button>").join("") + tally + "</div>" : "") +
    "</div></section>";
}

/* ---------- story ---------- */
const BREAKS = { 0.5: "half a star", 1: "a star", 1.5: "one and a half stars" };
export const starGap = (n) => BREAKS[n] || (n % 1 ? inWords(Math.floor(n)) + " and a half" : inWords(n)) + " stars";
const TICKET = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5 20.5 5l.5 3.500a2.500 2.500 0 0 0 .7 5L22 17 4.500 19.500 4 16a2.500 2.500 0 0 0-.7-5z"/></svg>';
const MOST_TICKETS = 28;

export function startPart(first, kind, year) {
  if (!first) return "";
  const what = { all: "thing", film: "film", tv: "show" }[kind], art = cover(first);
  return '<article class="ov-start' + (art ? "" : " plain") + '">' + (art ? '<button type="button" class="ov-start-art" data-detail="' + esc(first.id) + '" aria-label="' + esc("Open " + first.title) + '">' + art + "</button>" : "") +
    '<div class="ov-words">' + heading((year === "all" ? "It all started with " : year + " started with ") + first.title + (/[.!?…]$/.test(first.title) ? "" : "."), "big") +
    "<p>The first " + what + " you " + (year === "all" ? "ever logged" : "logged that year") + ", on " + longDate(first.watched) + ".</p></div></article>";
}
export function changePart(revised) {
  if (!revised) return "";
  const { e, first } = revised, gap = e.rating - first.rating;
  return '<article class="ov-change"><div class="ov-words">' + heading("You changed your mind.") +
    '<p class="ov-swap"><s><span class="sr">From </span>' + first.rating + " " + STAR + '</s> <b><span class="sr">to </span>' + e.rating + " " + STAR + "</b></p>" +
    "<p>" + link(e) + (gap < 0 ? " slipped " : " climbed ") + starGap(Math.abs(gap)) + " between your first and latest ratings.</p></div>" +
    (posterOf(e) ? '<span class="ov-poster">' + poster(e) + "</span>" : "") + "</article>";
}
export function monthPart(peak, year) {
  if (!peak || peak[1] < 3) return "";
  const [month, n] = peak, name = MONTHS[+month.slice(5) - 1] + (year === "all" ? " " + month.slice(0, 4) : "");
  return '<article class="ov-month"><div class="ov-words">' + heading(name + " was your busiest month.", "mid") +
    '<div class="ov-tickets" aria-hidden="true">' + TICKET.repeat(Math.min(n, MOST_TICKETS)) + "</div>" +
    "<p>" + count(n) + " viewings" + (n <= MOST_TICKETS ? ", one stub for each." : ".") + "</p></div></article>";
}
// `long` and `short` are { n, average } for films either side of two hours.
export function lengthPart({ long, short, longest }) {
  if (!long || !short) return "";
  const gap = long.average - short.average, says = Math.abs(gap) < 0.05 ? "Length doesn’t matter to you." : gap > 0 ? "You like them long." : "You like them short.";
  const row = (x, text, best) => '<div class="ov-length' + (best ? " best" : "") + '"><p><strong>' + x.average.toFixed(2) + " " + STAR + "</strong><span>" + plural(x.n, text[0], text[1]) + '</span></p><i style="width:' + Math.round(x.average * 20) + '%"></i></div>';
  const art = wideOf(longest);
  return '<article class="ov-lengths">' + (art ? '<div class="ov-lengths-art" aria-hidden="true">' + picture(art, "w1280") + "</div>" : "") +
    '<div class="ov-words">' + heading(says, "big") + (longest ? "<p>The longest you’ve sat through is " + link(longest, ", at " + longest.runtime + " minutes.") + "</p>" : "") + "</div>" +
    '<div class="ov-bars">' + row(long, ["film of two hours or more", "films of two hours or more"], gap >= 0) + row(short, ["shorter film", "shorter films"], gap <= 0) + "</div></article>";
}
// `most` is the genre logged most; `best` the one rated highest, from five ratings up.
export function genrePart(most, best, titles) {
  if (!most) return "";
  const used = new Set();
  const part = (g, text, note) => {
    const has = titles.filter((e) => posterOf(e) && e.genres.some((x) => x.toLowerCase() === g.name.toLowerCase())), e = has.find((x) => !used.has(x.id)) || has[0];
    if (e) used.add(e.id);
    return "<article>" + (e ? '<button type="button" class="ov-genre-art" data-fx="genres" data-fv="' + esc(g.name) + '" aria-label="' + esc("See your " + g.name + " titles") + '">' + picture(posterOf(e), "w500") + "</button>" : "") +
      '<div class="ov-words">' + heading(text, "mid") + "<p>" + note + "</p></div></article>";
  };
  const logged = plural(most.n, "title") + (most.r ? ", averaging " + rated(avgOf(most)) : "");
  const same = best && best.name === most.name;
  return '<div class="ov-genres">' + (same ? part(most, most.name + " fills your diary and wins your heart.", logged) :
    part(most, most.name + " fills your diary.", logged) + (best ? part(best, best.name + " wins your heart.", rated(avgOf(best)) + " on average, your best genre, from " + plural(best.r, "rating")) : "")) + "</div>";
}
export function storySection({ start, change, month, lengths, genres }) {
  const pair = change || month ? '<div class="ov-pair">' + change + month + "</div>" : "", all = start + pair + lengths + genres;
  return all ? '<section class="ov-story"><h2>Your story</h2>' + all + "</section>" : "";
}

/* ---------- collections and franchises ---------- */
function world({ l, progress: p }, size) {
  const seen = p.titles.filter((e) => e.seen).sort((a, b) => (b.rating || 0) - (a.rating || 0));
  const pool = [...seen, ...(p.next ? [p.next] : []), ...p.titles], e = pool.find(wideOf) || pool.find(posterOf);
  return '<button type="button" class="ov-world" data-open-franchise="' + esc(l.id) + '"><span class="ov-world-art"' +
    (!e && l.catalogue && p.next ? ' data-catalogue-art="' + esc(catalogueKey(p.next)) + '" data-art-layout="cover"' : "") + ">" + (e ? cover(e, size) : "") + "</span>" +
    '<span class="ov-world-words"><b>' + esc(l.name) + "</b><span>" + count(p.completed) + " of " + count(p.total) + " watched" + (p.averageRating == null ? "" : ' <span class="collection-rating">★ ' + p.averageRating.toFixed(1) + "</span>") + "</span></span>" +
    '<progress class="collection-progress" max="' + p.total + '" value="' + p.completed + '" aria-label="' + p.percent + '% watched"></progress></button>';
}
const tallyOf = (s, attr, one) => {
  const say = (n, text, filter, cls = "") => '<button type="button" class="ov-count' + cls + '" ' + attr + '="' + filter + '">' + count(n) + " " + text + "</button>";
  const parts = [s.completed && say(s.completed, (s.completed === 1 ? one : one + "s") + " finished", "completed", " done")].filter(Boolean);
  if (s.inProgress) parts.push(say(s.inProgress, (parts.length ? "" : (s.inProgress === 1 ? one : one + "s") + " ") + "on the go", "in-progress"));
  if (s.notStarted) parts.push(say(s.notStarted, (parts.length ? "" : (s.notStarted === 1 ? one : one + "s") + " ") + "still to start", "not-started"));
  return parts.length ? '<p class="ov-tally">' + and(parts) + ".</p>" : "";
};
const shortName = (c) => c.name.replace(/ Collection$/i, "");
function bestCollections(best) {
  if (!best.length) return "";
  const perfect = best.filter((c) => c.averageRating === 5), rows = perfect.length ? perfect : best;
  const name = (c) => '<button type="button" class="ov-link" data-open-collection="' + c.id + '">' + esc(shortName(c)) + "</button>" + (perfect.length ? "" : " (" + c.averageRating.toFixed(1) + " " + STAR + ")");
  const open = rows.filter((c) => c.watched < c.total), left = open.length === 1 && open[0].total - open[0].watched;
  return "<p>" + (perfect.length ? "Your five-star collection" : "Your highest rated collection") + (rows.length === 1 ? ": " : "s: ") + and(rows.map(name)) +
    (left ? ", with " + inWords(left) + " " + esc(shortName(open[0])) + (left === 1 ? " film" : " films") + " left to see" : "") + ".</p>";
}
// `rows` are the franchises in progress, best rated first.
export function worldsSection(collections, franchises) {
  const c = collections?.tracked ? collections : null, f = franchises?.tracked ? franchises : null;
  if (!c && !f) return "";
  const rows = f ? f.rows.slice(0, 4) : [], [lead, ...rest] = rows;
  const banners = lead ? '<div class="ov-worlds' + (rest.length ? "" : " alone") + '">' + world(lead, "w1280") + (rest.length ? '<div>' + rest.map((x) => world(x, "w780")).join("") + "</div>" : "") + "</div>" : "";
  const franchiseTally = f && (f.completed || f.notStarted || f.inProgress > rows.length) ? tallyOf(f, "data-franchises-view", "franchise") : "";
  return '<section class="ov-progress"><div class="ov-head"><h2>Worlds you’re working through</h2>' + (f ? '<button type="button" class="ov-link" data-franchises-view="all">All franchises</button>' : "") + (c ? '<button type="button" class="ov-link" data-collections-view="all">All collections</button>' : "") + "</div>" + banners +
    '<div class="ov-tallies">' + franchiseTally + (c ? tallyOf(c, "data-collections-view", "collection") + bestCollections(c.best) +
      (c.pending ? '<p class="ov-aside">' + plural(c.pending, "collection has", "collections have") + " unconfirmed release details.</p>" : "") : "") + "</div></section>";
}

/* ---------- small print ---------- */
export const fact = (label, value) => ({ label, value });
export const titleFact = (label, e, more = "") => ({ label, html: link(e, more) });
export const smallPrint = (facts) => '<section class="ov-small"><h2>The small print</h2><dl>' + facts.map((x) => "<div><dt>" + x.label + "</dt><dd>" + (x.html || esc(String(x.value))) + "</dd></div>").join("") + "</dl></section>";
