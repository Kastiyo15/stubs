// The cards on the Lists page: franchises to continue, the person's own lists,
// and ready-made lists to add.
import { plural } from "../core/format.js";
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { catalogueKey } from "../core/franchise-catalogue.js";
import { watchOrderDescription } from "../core/franchise-watch-order.js";
import { listArtwork, listFacts, ruleSummary } from "../core/smart-list-model.js";
import { smartQaBtn } from "./quick-actions.js";

const svg = (path) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + path + "</svg>";
const FUNNEL = svg('<path d="M4 5h16l-6.5 7.5v6l-3 1.5v-7.5z"/>'), LINES = svg('<path d="M7 6h13M7 12h13M7 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
  PLUS = svg('<path d="M12 5v14M5 12h14"/>'), PIN = '<span class="smart-pin" title="Pinned" aria-label="Pinned">' + svg('<path d="m9 3 9 9-3 1-2 5-3-3-6 6 6-6-3-3 5-2z"/>') + "</span>";
const picture = (path, size) => '<img alt="" loading="lazy" decoding="async" src="' + IMG + size + esc(path) + '">';
const titles = (n) => plural(n, "title");
const stars = (n) => (n == null ? "" : '<span class="collection-rating" aria-label="Average rating ' + n.toFixed(1) + ' out of 5">★ ' + n.toFixed(1) + "</span>");

// Four posters can't sit evenly either side of the front one, so three are used.
export function posterFan(rows) {
  const found = listArtwork(rows, 5), covers = found.length === 4 ? found.slice(0, 3) : found;
  if (!covers.length) return "";
  const wide = covers.length === 1 && covers[0].backdrop;
  return (wide ? "" : '<span class="fan-glow">' + picture(covers[0].path, "w342") + "</span>") +
    '<span class="fan fan-' + (wide ? "wide" : covers.length) + '">' + covers.map((c) => '<span class="fan-card">' + picture(c.path, wide ? "w780" : "w342") + "</span>").join("") + "</span>";
}

export function listCard(l, rows) {
  const smart = !!l.rule, facts = listFacts(rows), summary = smart ? ruleSummary(l.rule) : l.desc || (l.ranked ? "Ranked list" : "Handpicked titles");
  return '<article class="card list-card"><button type="button" class="cmain" data-' + (smart ? "smart" : "lid") + '="' + esc(l.id) + '">' +
    '<span class="cimg list-art"><span class="smart-art-fallback">' + (smart ? FUNNEL : LINES) + "</span>" + posterFan(rows) + (l.pinned ? PIN : "") + "</span>" +
    '<span class="list-words"><span class="list-name"><span class="title">' + esc(l.name) + '</span><span class="list-kind' + (smart ? " smart" : "") + '">' + (smart ? FUNNEL + "Smart" : LINES + "Custom") + "</span></span>" +
    '<span class="list-about" title="' + esc(summary) + '">' + esc(summary) + "</span>" +
    '<span class="list-facts"><span>' + titles(facts.size) + "</span>" + (facts.size ? "<span>" + (facts.watched === facts.size ? "All watched" : facts.watched + " watched") + "</span>" : "") + stars(facts.average) + "</span>" +
    "</span></button>" + smartQaBtn(l) + "</article>";
}

// A wide picture if any title has one, starting with the next to watch.
export function continueCard({ l, progress: p }) {
  const pool = [p.next, ...p.titles.filter((e) => e.seen), ...p.titles], wide = pool.find((e) => e?.bd), art = wide?.bd || pool.find((e) => e?.po)?.po;
  return '<article class="card continue-card" data-k="franchise-' + esc(l.id) + '"><button type="button" class="cmain" data-franchise="' + esc(l.id) + '">' +
    '<span class="continue-art"' + (!art && l.catalogue && p.next ? ' data-catalogue-art="' + esc(catalogueKey(p.next)) + '" data-art-layout="cover"' : "") + ">" + (art ? picture(art, wide ? "w780" : "w342") : "") + "</span>" +
    '<span class="continue-words"><span class="title">' + esc(l.name) + "</span>" +
    (p.next ? '<span class="continue-next" title="' + esc("Next in " + watchOrderDescription[p.orderMode]) + '"><small>Next</small>' + esc(p.next.title) + "</span>" : "") +
    '<span class="continue-progress"><span aria-hidden="true">' + p.completed + " of " + p.total + '</span><progress class="collection-progress" max="' + p.total + '" value="' + p.completed + '" aria-label="' + p.completed + " of " + p.total + ' completed"></progress>' + stars(p.averageRating) + "</span>" +
    "</span></button>" + (l.catalogue ? "" : smartQaBtn(l)) + "</article>";
}

export function quickCard({ id, name, rule, matches }) {
  return '<div class="quick-card"><span class="quick-art" aria-hidden="true">' + listArtwork(matches).map((c) => picture(c.path, "w92")).join("") + "</span>" +
    '<span class="quick-words"><b>' + esc(name) + "</b><small>" + (rule.source === "watch" ? matches.length + " on your watchlist" : titles(matches.length)) + "</small></span>" +
    '<button type="button" class="btn sm" data-quick-list="' + id + '" aria-label="' + esc("Add " + name + " to your lists") + '">' + PLUS + "Add</button></div>";
}
