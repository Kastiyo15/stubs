import { catalogueParent } from "../core/franchise-catalogue.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { raw } from "../core/library.js";
import { readPref, remember, writePref } from "../core/preferences.js";
import { reflow } from "../core/reflow.js";
import { editor, ui, viewState } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { collectionId } from "../core/collection-model.js";
import { collectionDisplayStatus, collectionFilters, collectionSorts, filterCollections, hiddenCollectionIds } from "../core/collection-overview.js";
import { collectionScanBusy, paintCollectionScanControls } from "../features/collection-backfill.js";
import { openCollectionDetail } from "../features/collection-panel.js";
import { collectionSnapshot } from "../services/collections.js";
import { rememberFilters } from "../core/filter-memory.js";
import { canLookUp, lookupHelp } from "../services/film-access.js";

const statusLabels = {
  "in-progress": "In progress",
  completed: "Completed",
  "not-started": "Not started",
  pending: "Details pending",
};

const eye = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="2.5"/></svg>';
const eyeOff = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M6.3 6.3C3.6 8.4 2 12 2 12s3.5 7 10 7a11 11 0 0 0 4.5-1M10 5.2a11 11 0 0 1 2-.2c6.5 0 10 7 10 7s-.8 1.7-2.4 3.5"/></svg>';

function artwork(c) {
  const backdrop = safeImg(c.backdrop) || (c.parts || []).map(p => safeImg(p.backdrop)).find(Boolean);
  let art = "", mode = "";
  if (backdrop) art = '<img src="' + IMG + 'w780' + esc(backdrop) + '" alt="" loading="lazy" decoding="async">';
  else {
    const posters = [...new Set((c.parts || []).map(p => safeImg(p.po)).filter(Boolean))].slice(0, 3);
    if (!posters.length && safeImg(c.po)) posters.push(c.po);
    if (posters.length) {
      mode = posters.length === 1 ? " collection-single-poster" : " collection-poster-strip";
      art = posters.map(p => '<img src="' + IMG + 'w342' + esc(p) + '" alt="" loading="lazy" decoding="async">').join("");
    }
  }
  return '<span class="collection-art' + mode + '">' + art + '</span>';
}

function collectionCard(c, hidden) {
  const status = collectionDisplayStatus(c);
  const name = c.name || "Collection " + c.id;
  const pending = !c.parts;
  const rating = c.averageRating != null
    ? '<span class="collection-rating" aria-label="Average personal rating ' + c.averageRating.toFixed(1) + ' out of 5"><span aria-hidden="true">★</span> ' + c.averageRating.toFixed(1) + '</span>'
    : '<span class="collection-unrated" title="No personal rating" aria-label="Not rated"><span aria-hidden="true">★ —</span></span>';
  const future = !pending && [c.upcoming ? c.upcoming + " upcoming" : "", c.unknown ? c.unknown + " date unknown" : ""].filter(Boolean).join(" · ");
  const metadata = pending ? '<span class="collection-pending">Film details not loaded yet</span>'
    : '<span class="collection-stat-row"><span>' +
      (c.total ? c.watched + " of " + c.total + " watched" : "No confirmed releases") +
      '</span>' + rating + '</span>' +
      (c.total ? '<progress class="collection-progress" value="' + c.watched + '" max="' + c.total + '" aria-label="' + esc(name + ": " + c.percent + "% watched") + '"></progress>' : '') +
      '<span class="collection-stat-row collection-foot"><span>' +
      (c.total ? (c.remaining ? c.remaining + (c.remaining === 1 ? " film left" : " films left") : "All watched") : "Release dates pending") +
      '</span>' + (c.total ? '<span class="collection-percent">' + c.percent + '%</span>' : '') + '</span>' +
      (future ? '<span class="collection-future">' + esc(future) + '</span>' : '');
  const label = (hidden ? "Show " : "Hide ") + name;
  const accessible = "View " + name + ", " + (pending ? "details pending" : c.total ? c.watched + " of " + c.total + " watched" : "no confirmed releases");
  return '<article class="card collection-card' + (status === "completed" ? " collection-complete" : "") + '" data-k="collection-' + c.id + '">' +
    '<button type="button" class="collection-open" data-collection-open="' + c.id + '" aria-label="' + esc(accessible) + '">' +
    '<span class="collection-media">' + artwork(c) +
    '<span class="collection-status ' + status + '">' + statusLabels[status] + '</span></span>' +
    '<span class="collection-body"><span class="collection-title" title="' + esc(name) + '">' + esc(name) + '</span>' +
    '<span class="collection-metadata">' + (!pending ? '<span class="franchise-source">' + c.parts.length + ' films · Collection</span>' : '') + metadata + '</span></span></button>' +
    '<button type="button" class="collection-visibility" data-collection-toggle="' + c.id + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + (hidden ? eye : eyeOff) + '</button></article>';

}

export function groupCollectionCards(rows, hidden) {
  const groups = new Map();
  for (const c of rows) {
    const parent = catalogueParent(c);
    const key = parent?.id || "";
    if (!groups.has(key)) groups.set(key, { parent, collections: [] });
    groups.get(key).collections.push(c);
  }
  return [...groups.values()].map(({parent,collections}) => {
    const head = parent
      ? '<div class="collection-group-heading"><div><h3>' + esc(parent.name) + '</h3><small>' + collections.length + (collections.length === 1 ? " film collection" : " film collections") + ' in this franchise</small></div><button type="button" class="btn sm" data-open-franchise="' + esc(parent.id) + '">View franchise ›</button></div>'
      : (groups.size > 1 ? '<div class="collection-group-heading"><h3>Other collections</h3></div>' : "");
    return head + collections.map(c=>collectionCard(c,hidden.has(c.id))).join("");
  }).join("");
}

function emptyHtml(s, total, hiddenCount) {
  const key = canLookUp();
  if (ui.collectionFilter === "hidden" && !hiddenCount) return '<div class="empty"><h2>No hidden collections</h2><p>Collections you hide can be restored here.</p><button type="button" class="btn" data-act="collections-clear">Show all collections</button></div>';
  if (s.found && (ui.collectionQuery || ui.collectionFilter !== "all"))
    return '<div class="empty"><h2>No matching collections</h2><p>Try a different search or status.</p><button type="button" class="btn" data-act="collections-clear">Clear filters</button></div>';
  if (s.found && !total) return '<div class="empty"><h2>All collections are hidden</h2><p>Restore the collections you want to track.</p><button type="button" class="btn" data-act="collections-hidden">View hidden collections</button></div>';
  if (collectionScanBusy()) return '<div class="empty collection-scanning"><span class="collection-spinner" aria-hidden="true"></span><h2>Finding your collections</h2><p>Checking TMDB for films in your diary and watchlist.</p></div>';
  if (!s.linked) return '<div class="empty"><h2>No linked films yet</h2><p>Log or watchlist films linked to TMDB to discover their collections.</p><button type="button" class="btn" data-act="collections-log">Log a film</button></div>';
  if (!key) return '<div class="empty"><h2>Find your collections</h2><p>' + lookupHelp("discover the collections in your library") + '</p></div>';
  if (s.pending) return '<div class="empty"><h2>Find your collections</h2><p>Check your library for related films and see how much of each collection you’ve watched.</p></div>';
  return '<div class="empty"><h2>No collections found</h2><p>No checked film belongs to a collection with at least two known films yet. New films may reveal more collections.</p></div>';
}

function paintOverview() {
  rememberFilters();
  const grid = $("#collection-grid"), snapshot = collectionSnapshot(raw()), hidden = hiddenCollectionIds(readPref("hiddenCollections", []));
  const total = snapshot.collections.filter(c => !hidden.has(c.id)).length;
  const hiddenCount = snapshot.found - total;
  const result = filterCollections(snapshot.collections, {
    query: ui.collectionQuery, filter: ui.collectionFilter, sort: ui.collectionSort, hidden,
  });
  $("#count").textContent = total + (total === 1 ? " collection" : " collections");
  $("#collections-query").value = ui.collectionQuery;
  $("#collectionSort").value = ui.collectionSort;
  for (const button of document.querySelectorAll("[data-collection-filter]")) {
    button.setAttribute("aria-pressed", String(button.dataset.collectionFilter === ui.collectionFilter));
    if (button.dataset.collectionFilter === "hidden") {
      button.textContent = hiddenCount ? "Hidden (" + hiddenCount + ")" : "Hidden";
      button.hidden = !hiddenCount && ui.collectionFilter !== "hidden";
    }
  }
  const resultCount = $("#collection-results");
  const filtered = ui.collectionQuery.trim() || ui.collectionFilter !== "all";
  resultCount.hidden = !filtered;
  resultCount.textContent = !filtered ? "" : ui.collectionFilter === "hidden"
    ? result.length + (result.length === 1 ? " hidden collection" : " hidden collections")
    : result.length + " of " + total + " collections";
  $("#collections-controls").hidden = !snapshot.found && !ui.collectionQuery && ui.collectionFilter === "all";
  paintCollectionScanControls(snapshot);
  const origin = editor.sheetKind && editor.lastFocus?.dataset.collectionOpen;
  grid.innerHTML = result.length ? groupCollectionCards(result, hidden) : emptyHtml(snapshot, total, hiddenCount);
  if (origin) editor.lastFocus = grid.querySelector('[data-collection-open="' + collectionId(origin) + '"]') || $("#collections-query");
}

export function renderCollectionOverview(switching = false) {
  if (ui.view !== "lists" || ui.ltab !== "collections" || viewState.smartDetail) return;
  if (switching) return paintOverview();
  return reflow("collection-grid", paintOverview);
}

export function updateCollectionOverview(change) {
  if (ui.view !== "lists" || ui.ltab !== "collections") return;
  if (Object.hasOwn(change, "query")) ui.collectionQuery = String(change.query);
  if (collectionFilters.includes(change.filter)) ui.collectionFilter = change.filter;
  if (collectionSorts.includes(change.sort)) {
    ui.collectionSort = change.sort;
    remember("collectionSort");
  }
  renderCollectionOverview();
}

export function handleCollectionOverview(button, action) {
  if (ui.view !== "lists" || ui.ltab !== "collections" || viewState.smartDetail) return false;
  if (button.dataset.collectionOpen) return openCollectionDetail(collectionId(button.dataset.collectionOpen), { source: button });
  if (button.dataset.collectionFilter) return updateCollectionOverview({ filter: button.dataset.collectionFilter });
  if (action === "collections-clear") {
    updateCollectionOverview({ query: "", filter: "all" });
    $("#collections-query").focus({ preventScroll: true });
    return;
  }
  if (action === "collections-hidden") return updateCollectionOverview({ filter: "hidden", query: "" });
  if (button.dataset.collectionToggle !== undefined) {
    const id = collectionId(button.dataset.collectionToggle);
    if (!id || !collectionSnapshot().collections.some(c => c.id === id)) return;
    const hidden = hiddenCollectionIds(readPref("hiddenCollections", [])), wasHidden = hidden.has(id);
    if (wasHidden) hidden.delete(id);
    else hidden.add(id);
    if (!writePref("hiddenCollections", [...hidden])) return;
    toast(wasHidden ? "Collection restored." : "Collection hidden. Restore it from Hidden.");
    renderCollectionOverview();
    const target = document.querySelector('[data-collection-filter="' + (wasHidden ? (ui.collectionFilter === "hidden" ? "hidden" : "all") : "hidden") + '"]');
    if (target && !target.hidden) target.focus({ preventScroll: true });
    else $("#collections-query").focus({ preventScroll: true });
    return;
  }
  return false;
}
