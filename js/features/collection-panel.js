import { openEpisodeLog } from "./episode-log.js";
import { catalogueParent } from "../core/franchise-catalogue.js";
// Collection detail uses the same responsive sheet and trail navigation as
// the rest of Stubs. Progress is always derived from current diary records.
import { chooseFranchiseForCollection } from "./franchise-actions.js";
import { trail } from "../components/dialog.js";
import { sBody, showSheet, saveTrail, openEntryWithCollectionReturn } from "../components/sheets.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, plural, uid } from "../core/format.js";
import { raw } from "../core/library.js";
import { collectionId, collectionIndex } from "../core/collection-model.js";
import { collectionAdditions, collectionFilmFilters, collectionFilmSorts, collectionTitleRecord, filterCollectionFilms } from "../core/collection-detail-model.js";
import { editor } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { render } from "../core/navigation.js";
import { collectionDetail, loadCollectionDetails } from "../services/collections.js";
import { saveEntry, transaction } from "../services/writes.js";
import { openSheet } from "./review-editor.js";
import { suggestionInfo } from "./suggestion-details.js";
import { openDetail } from "./title-details.js";
import { canLookUp } from "../services/film-access.js";

const plus = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const check = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';
const bookmark = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v16l-6-4-6 4z"/></svg>';
const live = state => editor.sheetKind === "collection" && editor.collection === state;
const current = state => collectionDetail(state.id, raw(), undefined, state.ref);
const nameOf = c => c.name || "Collection " + c.id;

function poster(part, size = "w342") {
  const path = safeImg(part.po);
  return '<span class=" collection-film-art">' + (path
    ? '<img src="' + IMG + size + esc(path) + '" alt="" loading="lazy" decoding="async">': '') + '</span>';
}

function filmStatus(p) {
  if (p.watched) return '<span class="collection-film-status seen">' + check + 'Watched</span>';
  if (p.watchlisted) return '<span class="collection-film-status saved">' + bookmark + 'Watchlist</span>';
  return '<span class="collection-film-status">' + (p.release === "upcoming" ? "Upcoming" : p.release === "unknown" ? "Date unknown" : "Unwatched") + '</span>';
}
function filmMeta(p) {
  return p.release === "upcoming" ? fmtDate(p.date) : p.release === "unknown" ? "Release date unknown" : p.year || "Release date unknown";
}
function filmRating(p) {
  return p.watched ? p.rating
    ? '<span class="collection-film-rating" aria-label="Your rating ' + p.rating + ' out of 5">★ ' + p.rating.toFixed(1) + '</span>'
    : '<span class="collection-film-unrated">Not rated</span>' : "";
}
function addButton(p, extra = "") {
  if (p.watched || p.watchlisted) return "";
  return '<button type="button" class="collection-film-add ' + extra + '" data-cf-add="' + p.id + '" aria-label="Add ' + esc(p.title) + ' to watchlist" title="Add to watchlist">' + plus + '</button>';
}
function filmCard(p) {
  return '<article class="collection-film-card" data-cf-key="' + p.id + '"><button class="collection-film-main" type="button" data-cf-film="' + p.id + '" aria-label="View ' + esc(p.title) + '">' +
    poster(p) +
    '<span class="collection-film-body"><strong title="' + esc(p.title) + '">' + esc(p.title) + '</strong><small>' + esc(filmMeta(p)) + '</small>' +
    '<span class="collection-film-bottom">' + filmStatus(p) + filmRating(p) + '</span></span></button>' + addButton(p) + '</article>';
}
function nextFilm(p) {
  return '<section class="collection-next"><h3>Up next</h3><div class="collection-next-row">' +
    '<button class="collection-next-main" type="button" data-cf-film="' + p.id + '" data-cf-next="true" aria-label="View ' + esc(p.title) + '">' +
    poster(p, "w185") + '<span class="collection-next-info"><strong>' + esc(p.title) + '</strong><small>' + esc(filmMeta(p)) + '</small>' + filmStatus(p) + '</span>' +
    '<span class="collection-next-arrow" aria-hidden="true">›</span></button>' + addButton(p, "next-add") + '</div></section>';
}
function header(c) {
  const art = safeImg(c.backdrop) || (c.parts || []).map(p => safeImg(p.backdrop)).find(Boolean);
  const po = safeImg(c.po) || (c.parts || []).map(p => safeImg(p.po)).find(Boolean);
  const years = (c.parts || []).filter(p => p.year && p.release !== "upcoming").map(p => p.year);
  const span = years.length ? (Math.min(...years) === Math.max(...years) ? String(years[0]) : Math.min(...years) + "–" + Math.max(...years)) : "";
  const meta = c.parts ? [span, plural(c.parts.length, "film")].filter(Boolean).join(" · ") : "Film collection";
  return '<div class="hero tall collection-hero' + (art ? "" : " noimg") + '"' +
    (art ? ' style="--img:url(\'' + IMG + 'w780' + esc(art) + '\')"' : "") + '>' +
    (trail.length ? '<button class="btn sm go-back" data-new="back">‹ Back</button>' : "") +
    '<div class="hero-t">' + (po ? '<img class="collection-hero-poster" src="' + IMG + 'w185' + esc(po) + '" alt="">' : "") +
    '<div><b>' + esc(nameOf(c)) + '</b><small class="hero-m">' + esc(meta) + '</small></div></div></div>';
}
function stats(c) {
  const releaseNote = [c.upcoming ? c.upcoming + " upcoming" : "", c.unknown ? c.unknown + " with unknown release dates" : ""].filter(Boolean);
  return '<section class="collection-panel-stats" aria-label="Collection progress"><div class="collection-panel-numbers">' +
    '<div><span>Watched</span><strong>' + (c.total ? c.watched + '/' + c.total : '—') + '</strong></div>' +
    '<div><span>Avg. rating</span><strong class="collection-panel-rating">' + (c.averageRating == null ? '—' : '★ ' + c.averageRating.toFixed(1)) + '</strong></div>' +
    '<div><span>Completion</span><strong class="' + (c.status === "completed" ? "complete" : "") + '">' + (c.total ? c.percent + '%' : '—') + '</strong></div></div>' +
    (c.total ? '<progress class="collection-progress' + (c.status === "completed" ? ' complete' : '') + '" max="' + c.total + '" value="' + c.watched + '" aria-label="' + c.percent + '% of released films watched"></progress>' : '') +
    '<p class="collection-panel-release">' + (c.total ? (c.remaining ? plural(c.remaining, "film") + " left to watch" : "All released films watched") : "No confirmed releases") +
    (releaseNote.length ? " · " + releaseNote.join(" · ") : "") + '</p></section>';
}
function filters(state, count) {
  const labels = { all: "All", watched: "Watched", remaining: "Remaining", watchlisted: "Watchlist", upcoming: "Upcoming" };
  const sorts = { release: "Release order", newest: "Newest first", title: "Title A–Z", rating: "Highest rated" };
  return '<div class="collection-film-controls"><h3>Films <span>' + count + '</span></h3><select id="collection-film-sort" aria-label="Sort collection films">' +
    collectionFilmSorts.map(k => '<option value="' + k + '"' + (state.sort === k ? " selected" : "") + '>' + sorts[k] + '</option>').join("") + '</select></div>' +
    '<div class="collection-panel-filters" role="group" aria-label="Collection film status">' +
    collectionFilmFilters.map(k => '<button type="button" class="chip" data-cf-filter="' + k + '" aria-pressed="' + (state.filter === k) + '">' + labels[k] + '</button>').join("") + '</div>';
}
function loadNotice(state, c) {
  if (state.loading) return '<p class="collection-panel-note" role="status">Checking collection details…</p>';
  if (state.error) return '<div class="collection-panel-note collection-panel-retry" role="status"><span>' +
    (c.parts ? "Showing cached details. Refresh unavailable." : "Couldn’t load collection details.") +
    '</span><button type="button" class="btn sm" data-act="cf-refresh">Retry</button></div>';
  if (!c.fresh) return '<div class="collection-panel-note collection-panel-retry"><span>' + (c.parts ? "Showing saved collection details." : "Collection details not loaded.") +
    '</span><button type="button" class="btn sm" data-act="' + (canLookUp() ? "cf-refresh" : "goto-lookups") + '">' +
    (canLookUp() ? "Refresh" : "Set up TMDB") + '</button></div>';
  return "";
}

function undoAvailable(state) {
  const msg = $("#change-undo"), button = msg?.querySelector("button");
  return !!state.undo && !msg?.hidden && button?.onclick === state.undo;
}
function actionHtml(state, c) {
  if (c.parts && c.parts.length < 2) return "";
  const hasAddable = !!c.parts && c.addable.length > 0;
  const label = c.parts
    ? hasAddable ? "Add " + plural(c.addable.length, "film") + " to watchlist"
      : c.remaining ? "Remaining films already watchlisted" : "No released films to add"
    : "Collection details not loaded";
  return '<div class="collection-panel-feedback" role="status">' + (state.message ? '<span>' + esc(state.message) + '</span>' : '') +
    (undoAvailable(state) ? '<button type="button" class="btn sm" data-act="cf-undo">Undo</button>' : '') + '</div>' +
    '<button type="button" class="btn pri collection-bulk-add" data-act="cf-add-all"' + (hasAddable ? "" : " disabled") + '>' +
    (hasAddable ? plus : "") + esc(label) + '</button>';
}
function bodyHtml(state, c) {
  let body = header(c) + loadNotice(state, c);
  if (!c.parts) return body +
    '<div class="empty collection-panel-empty"><h2>' + (state.loading ? "Loading films" : "Film details unavailable") + '</h2><p>' +
    (state.loading ? "Retrieving the collection from TMDB." : "Load collection details to see release order and progress.") + '</p></div>';
  if (c.parts.length < 2) return body + '<div class="empty collection-panel-empty"><h2>Not a multi-film collection</h2><p>TMDB currently lists fewer than two films. This collection is excluded from your overview.</p></div>';
  body += stats(c);
  const parent = catalogueParent(c);
  if (parent) body += '<div class="collection-franchise-action"><button class="btn sm" type="button" data-open-franchise="' + esc(parent.id) + '">View ' + esc(parent.name) + ' franchise ›</button></div>';
  if (c.parts.length) body += '<div class="collection-franchise-action"><button type="button" class="btn sm" data-act="cf-franchise">+ Add to custom franchise</button></div>';
  if (c.next) body += nextFilm(c.next);
  if (c.overview) body += '<details class="collection-description"' + (state.aboutOpen ? " open" : "") + '><summary>About this collection</summary><p>' + esc(c.overview) + '</p></details>';
  const films = filterCollectionFilms(c.parts, state.filter, state.sort);
  body += filters(state, films.length);
  body += '<div class="collection-film-grid">' + (films.length ? films.map(filmCard).join("") :
    '<div class="empty collection-panel-empty"><h2>No films here</h2><p>' + (c.parts.length ? "Try another filter." : "No films returned by TMDB.") + '</p></div>') + '</div>';
  return body;
}
function focusSelector(node) {
  if (!node) return "";
  if (node.id === "collection-film-sort") return "#collection-film-sort";
  if (node.dataset.cfNext) return '[data-cf-next="true"]';
  if (node.dataset.cfFilm) return '.collection-film-card [data-cf-film="' + node.dataset.cfFilm + '"]';
  if (node.dataset.cfAdd) return '[data-cf-add="' + node.dataset.cfAdd + '"]';
  if (node.dataset.cfFilter) return '[data-cf-filter="' + node.dataset.cfFilter + '"]';
  if (node.dataset.act?.startsWith("cf-")) return '[data-act="' + node.dataset.act + '"]';
  if (node.matches(".collection-description summary")) return ".collection-description summary";
  return "";
}

export function captureCollectionPanel() {
  const state = editor.collection;
  if (!state) return null;
  return {
    id: state.id, ref: state.ref, filter: state.filter, sort: state.sort,
    aboutOpen: !!$("#collection-panel-content .collection-description")?.open,
    scroll: sBody().scrollTop,
    focus: focusSelector(document.activeElement?.closest?.("#sheet button,#sheet select,#sheet summary")) || state.filmFocus || "",
  };
}

export function refreshCollectionPanel({ force = false, focus = "" } = {}) {
  const state = editor.collection, content = $("#collection-panel-content"), actions = $("#collection-panel-actions");
  if (!state || !live(state) || !content || !actions) return;
  const c = current(state);
  if (!c) return;
  const description = content.querySelector(".collection-description");
  if (description) state.aboutOpen = description.open;
  const stamp = JSON.stringify([c, state.filter, state.sort, state.loading, state.error, state.message, undoAvailable(state)]);
  if (!force && state.stamp === stamp) return;
  state.stamp = stamp;
  const scroll = sBody().scrollTop;
  const active = document.activeElement;
  const wanted = focus || focusSelector(active.closest?.("#sheet button,#sheet select,#sheet summary"));
  const quick = active.dataset?.cfAdd;
  content.innerHTML = bodyHtml(state, c);
  actions.innerHTML = actionHtml(state, c);
  const title = $("#sh-title");
  if (title) title.textContent = nameOf(c);
  sBody().scrollTop = scroll;
  const target = wanted && $("#sheet " + wanted);
  if (target && !target.disabled) target.focus({ preventScroll: true });
  else if (quick) $("#sheet [data-cf-film='" + collectionId(quick) + "']")?.focus({ preventScroll: true });
  else if (wanted) $("#sheet").focus({ preventScroll: true });
}

async function refreshMetadata(state) {
  if (state.loading || !canLookUp()) return;
  state.loading = true;
  state.error = false;
  refreshCollectionPanel();
  try {
    await loadCollectionDetails(state.id);
    state.error = false;
  } catch {
    state.error = true;
  } finally {
    state.loading = false;
    // The cache may also be needed by the overview; never overwrite a
    // different panel if the original request completed after navigation.
    render();
  }
}

export function openCollectionDetail(id, { restore = null, source = null, ref = null, ancestors = [] } = {}) {
  id = collectionId(id);
  const c = collectionDetail(id, raw(), undefined, restore?.ref || ref);
  if (!c) return;
  if (!editor.sheetKind) {
    editor.lastFocus = source || document.activeElement;
    trail.length = 0;
    trail.push(...ancestors);
  }
  const state = {
    id, ref: { id, name: c.name, po: c.po, backdrop: c.backdrop },
    filter: collectionFilmFilters.includes(restore?.filter) ? restore.filter : "all",
    sort: collectionFilmSorts.includes(restore?.sort) ? restore.sort : "release",
    aboutOpen: !!restore?.aboutOpen, loading: false, error: false, message: "", undo: null, stamp: "",
  };
  editor.collection = state;
  editor.detail = null;
  editor.person = null;
  editor.sheetKind = "collection";
  $("#sheet").innerHTML = '<h2 class="dh"><span id="sh-title" class="sr">' + esc(nameOf(c)) +
    '</span><button class="x" data-act="close" aria-label="Close">×</button></h2><div id="notice"></div>' +
    '<div id="collection-panel-content">' + bodyHtml(state, c) + '</div>' +
    '<div class="actions collection-panel-actions" id="collection-panel-actions">' + actionHtml(state, c) + '</div>';
  showSheet(restore?.focus ? "#sheet " + restore.focus : null);
  if (restore?.scroll) sBody().scrollTop = restore.scroll;
  if (!c.fresh && canLookUp()) refreshMetadata(state);
}

function addFilms(state, singleId = null, metadata = {}) {
  const rows = raw(), c = collectionDetail(state.id, rows, undefined, state.ref);
  const parts = collectionAdditions(c, rows, singleId);
  if (!parts.length) { toast("Already watched or on your watchlist."); refreshCollectionPanel({ force: true }); return false; }
  const records = parts.map(p => collectionTitleRecord(p, { id: uid(), added: Date.now(), metadata: singleId == null ? {} : metadata }));
  const label = plural(records.length, "film") + " added to watchlist";
  if (!transaction(() => records.forEach(e => saveEntry(e, true)), label)) {
    toast("Couldn’t save to this browser. No films were added.");
    return false;
  }
  state.message = label + ".";
  state.undo = $("#change-undo button")?.onclick;
  render();
  setTimeout(() => {
    if (live(state) && !undoAvailable(state)) refreshCollectionPanel({ force: true });
  }, 14100);
  return true;
}

function exactRecord(part) {
  return collectionIndex(raw()).get(part.id)?.record || null;
}
function openRecord(part) {
  const record = exactRecord(part);
  if (!record) return;
  saveTrail();
  return openDetail(record.id);
}
function logFilm(part, metadata = {}) {
  const record = exactRecord(part);
  openEntryWithCollectionReturn(() => {
    if (record && !record.wl) return record.kind === "tv" && ["watching", "caught"].includes(record.status) ? openEpisodeLog(record.id) : openSheet(null, { again: record });
    const draft = record || collectionTitleRecord(part, { id: uid(), added: Date.now(), metadata });
    return openSheet(null, { fromWl: draft });
  });
}
function openFilm(state, id) {
  const part = current(state)?.parts?.find(p => p.id === id);
  if (!part) return;
  state.filmFocus = focusSelector(document.activeElement?.closest?.("#sheet button")) || '[data-cf-film="' + id + '"]';
  if (exactRecord(part)) return openRecord(part);
  return suggestionInfo(part, {
    feedback: false, recommendations: false,
    lookup: () => exactRecord(part),
    add: (_c, metadata) => addFilms(state, part.id, metadata),
    openRecord: () => openRecord(part),
    openLog: (_c, metadata) => logFilm(part, metadata),
    redraw: () => { if (live(state)) refreshCollectionPanel({ force: true }); },
  });
}

export function updateCollectionFilmSort(sort) {
  const state = editor.collection;
  if (!state || !live(state) || !collectionFilmSorts.includes(sort)) return;
  state.sort = sort;
  refreshCollectionPanel({ force: true, focus: "#collection-film-sort" });
}

export function handleCollectionPanel(button, action) {
  const state = editor.collection;
  if (!state || !live(state)) return false;
  if (button.dataset.cfFilm) return openFilm(state, collectionId(button.dataset.cfFilm));
  if (button.dataset.cfAdd) return addFilms(state, collectionId(button.dataset.cfAdd));
  if (button.dataset.cfFilter && collectionFilmFilters.includes(button.dataset.cfFilter)) {
    state.filter = button.dataset.cfFilter;
    return refreshCollectionPanel({ force: true });
  }
  if (action === "cf-refresh") return refreshMetadata(state);
  if (action === "cf-franchise") return chooseFranchiseForCollection(current(state));
  if (action === "cf-add-all") return addFilms(state);
  if (action === "cf-undo") {
    if (!undoAvailable(state)) { state.message = "Undo is no longer available."; return refreshCollectionPanel({ force: true }); }
    const undo = state.undo;
    state.undo = null;
    state.message = "";
    undo();
    return refreshCollectionPanel({ force: true });
  }
  return false;
}
