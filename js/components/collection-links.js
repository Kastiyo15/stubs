import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { safeImg } from "../core/validation.js";

const arrow = '<svg class="i collection-link-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
function picture(p, cls = "collection-link-art") {
  const path = safeImg(p?.po);
  return '<span class="' + cls + '">' + (path ? '<img src="' + IMG + 'w185' + esc(path) + '" alt="" loading="lazy" decoding="async">' : '') + '</span>';
}
function progress(c) {
  return c.parts && c.total
    ? '<progress class="collection-progress' + (c.status === "completed" ? " complete" : "") + '" value="' + c.watched + '" max="' + c.total + '" aria-label="' + c.percent + '% watched"></progress>'
    : "";
}
export function collectionProgressText(c) {
  return !c.parts ? "Film details not loaded" : !c.total ? "No confirmed releases" : c.watched + " of " + c.total + " watched";
}
export function collectionLink(c) {
  return '<button type="button" class="collection-link" data-open-collection="' + c.id + '" aria-label="View ' + esc(c.name + ", " + collectionProgressText(c)) + '">' +
    picture(c.po ? c : c.parts?.find(p => p.po)) +
    '<span class="collection-link-copy"><small>Part of collection</small><strong>' + esc(c.name) + '</strong><span class="collection-link-meta">' +
    esc(collectionProgressText(c)) + (c.parts && c.total ? '<b>' + c.percent + '%</b>' : '') + '</span>' + progress(c) + '</span>' + arrow + '</button>';
}
export function continuationCard(c) {
  const p = c.next;
  const meta = [p.year, p.watchlisted ? "On watchlist" : ""].filter(Boolean).join(" · ");
  return '<button type="button" class="collection-resume-card" data-open-collection="' + c.id + '" aria-label="View ' + esc(c.name + ", next " + p.title) + '">' +
    picture(p, "collection-resume-art") +
    '<span class="collection-resume-copy"><small class="collection-resume-name" title="' + esc(c.name) + '">' + esc(c.name) + '</small>' +
    '<strong title="' + esc(p.title) + '">' + esc(p.title) + '</strong>' +
    (meta ? '<small>' + esc(meta) + '</small>' : '') +
    '<span class="collection-link-meta">' + esc(collectionProgressText(c)) + '<b>' + c.percent + '%</b></span>' + progress(c) + '</span>' + arrow + '</button>';
}
export function collectionContinuationSection(collections, id, heading = "Continue a collection") {
  if (!collections.length) return "";
  return '<section class="collection-resume-section" id="' + id + '"><div class="collection-resume-heading"><h2>' + heading + '</h2>' +
    '<button type="button" class="plink" data-collections-view="in-progress">View all</button></div>' +
    '<div class="collection-resume-strip">' + collections.map(continuationCard).join("") + '</div></section>';
}
export function collectionStatsSection(s) {
  if (!s.tracked) return "";
  const metric = (label, n, filter) => '<button type="button" class="collection-stat-metric" data-collections-view="' + filter + '"><strong>' + n + '</strong><span>' + label + '</span></button>';
  return '<section class="panel collection-stat-panel" id="stat-collections"><div class="collection-resume-heading"><h2>Collections</h2><button type="button" class="plink" data-collections-view="all">View all</button></div>' +
    '<div class="collection-stat-metrics">' + metric("Completed", s.completed, "completed") + metric("In progress", s.inProgress, "in-progress") + metric("Not started", s.notStarted, "not-started") + '</div>' +
    (s.pending ? '<p class="dmeta">' + s.pending + ' ' + (s.pending === 1 ? "collection has" : "collections have") + ' unconfirmed release details.</p>' : '') +
    (s.best.length ? '<h3>Highest rated collections</h3><div class="collection-stat-best">' + s.best.map(c =>
      '<button type="button" class="collection-stat-rank" data-open-collection="' + c.id + '">' + picture(c.po ? c : c.parts.find(p => p.po)) +
      '<span><strong>' + esc(c.name) + '</strong><small>' + esc(collectionProgressText(c)) + '</small></span><b class="collection-rating">★ ' + c.averageRating.toFixed(1) + '</b>' + arrow + '</button>'
    ).join("") + '</div>' : '') + '</section>';
}
