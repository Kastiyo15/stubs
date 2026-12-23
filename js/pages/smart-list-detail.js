import { qaBtn, closeQM, qm } from "../components/quick-actions.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { render } from "../core/navigation.js";
import { readPref, writePref } from "../core/preferences.js";
import { reflow } from "../core/reflow.js";
import { filterSmartTitles, ruleParts } from "../core/smart-list-model.js";
import { editor, ui, viewState } from "../core/state.js";
import { STATUS } from "../core/validation.js";
import { smartEdit, smartLists, smartRows } from "../features/smart-lists.js";
import { openDetail } from "../features/title-details.js";

const layouts = ["grid", "poster", "list"];
const filters = ["all", "watched", "unwatched"];

function openSmartDetail(id) {
  if (!smartLists().some((l) => l.id === id)) return;
  const saved = readPref("smartLayout", "grid");
  viewState.smartDetail = {
    id,
    layout: layouts.includes(saved) ? saved : "grid",
    query: "",
    sort: "title",
    filter: "all",
    page: 1,
    overviewScroll: window.scrollY,
    results: [],
  };
  render();
  window.scrollTo(0, 0);
  $("#ptitle").focus({ preventScroll: true });
}

function closeSmartDetail() {
  const state = viewState.smartDetail;
  if (!state) return;
  viewState.smartDetail = null;
  render();
  window.scrollTo(0, state.overviewScroll);
  const target = document.querySelector('[data-smart="' + CSS.escape(state.id) + '"]');
  (target || $("#fab")).focus({ preventScroll: true });
}

function editSmartDetail() {
  const l = smartLists().find((x) => x.id === viewState.smartDetail?.id);
  if (l) smartEdit(l);
}

function viewStatus(e, compact = false) {
  if (!e.seen) return "Unwatched";
  if (compact) return e.views + (e.kind === "tv" ? (e.views === 1 ? " log" : " logs") : (e.views === 1 ? " view" : " views"));
  if (e.kind === "tv") {
    const status = STATUS[e.status] || "Logged";
    return status + (e.views > 1 ? " · " + e.views + " logs" : "");
  }
  return e.views === 1 ? "Watched once" : e.views + " viewings";
}

function titleCard(e, layout) {
  const usePoster = layout === "poster" || layout === "list";
  const path = usePoster ? e.po || e.bd : e.bd || e.po;
  const size = path === e.po ? "w342" : "w780";
  const art = path
    ? '<img alt="" loading="lazy" decoding="async" class="' +
      (path === e.po ? "smart-portrait" : "smart-landscape") + '" src="' + IMG + size + esc(path) + '">'
    : "";
  const kind = e.kind === "tv" ? "TV" : "Film";
  const meta = (layout === "poster" ? [e.year || kind] : [kind, e.year, e.runtime ? e.runtime + " min" : ""])
    .filter(Boolean).join(" · ");
  const rating = e.rating ? '<span class="smart-personal-rating" aria-label="My rating: ' +
    e.rating + ' out of 5"><span aria-hidden="true">★</span> ' + e.rating.toFixed(1) + '</span>' : "";
  const first = e.firstSeen
    ? '<span class="smart-first"><span>First logged</span> <b>' + esc(fmtDate(e.firstSeen)) + '</b></span>'
    : "";
  return '<article class="card smart-title-card" data-k="' + esc(e.key) + '">' +
    '<button type="button" class="cmain" data-id="' + esc(e.id) + '">' +
    '<span class="cimg smart-title-art">' + art + '</span>' +
    '<span class="smart-title-body">' +
      '<span class="smart-title-info"><span class="title">' + esc(e.title) + '</span>' +
      '<span class="smart-title-meta">' + esc(meta) + '</span></span>' +
      '<span class="smart-title-stats"><span class="smart-view-status' + (e.seen ? " seen" : "") + '" title="' + esc(viewStatus(e)) + '">' +
      (e.seen ? '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>' : "") +
      esc(viewStatus(e, layout === "poster")) + '</span>' + rating + '</span>' + first +
    '</span></button>' + qaBtn(e) + '</article>';
}

function resultPage(state, results) {
  const size = state.layout === "poster" ? 48 : 24;
  const pages = Math.max(1, Math.ceil(results.length / size));
  state.page = Math.max(1, Math.min(state.page, pages));
  const start = (state.page - 1) * size;
  const end = Math.min(start + size, results.length);
  const nav = $("#smart-pages");
  nav.hidden = pages < 2;
  nav.innerHTML = pages > 1
    ? '<button type="button" class="btn sm" data-smart-page="' + (state.page - 1) + '"' +
      (state.page === 1 ? " disabled" : "") + '>‹ Previous</button>' +
      '<span>Page ' + state.page + ' of ' + pages + '</span>' +
      '<button type="button" class="btn sm" data-smart-page="' + (state.page + 1) + '"' +
      (state.page === pages ? " disabled" : "") + '>Next ›</button>'
    : "";
  $("#smart-result-bar").hidden = pages === 1 && !state.query.trim() && state.filter === "all";
  $("#smart-result-count").textContent = !results.length
    ? "0 titles"
    : (pages > 1 ? "Showing " + (start + 1) + "–" + end + " of " : "") + results.length +
      (results.length === 1 ? " title" : " titles");
  return results.slice(start, end);
}

function paintDetail(l) {
  const state = viewState.smartDetail;
  if (qm?.btn.closest("#smart-titles")) closeQM(false);
  const lastKey = editor.lastFocus?.closest("#smart-titles .card")?.dataset.k;
  const titles = smartRows(l.rule), seen = titles.filter((e) => e.seen).length;
  const pct = titles.length ? Math.round(seen / titles.length * 100) : 0;
  const head = $("#ptitle");
  head.textContent = l.name;
  head.title = l.name;
  head.tabIndex = -1;
  const pagehead = head.closest(".pagehead");
  pagehead.classList.add("smart-pagehead");
  pagehead.classList.toggle("smart-pagehead-long", l.name.length > 25);
  $("#count").textContent = "Smart List";
  $("#fab").textContent = "Edit rules";
  const rules = ruleParts(l.rule);
  $("#smart-detail-rules").innerHTML = (rules.length ? rules : ["All diary and watchlist entries"])
    .map((part) => '<span class="smart-rule-label">' + esc(part) + '</span>').join("");
  $("#smart-total").textContent = titles.length + (titles.length === 1 ? " title" : " titles");
  $("#smart-progress-text").textContent = seen + " watched · " + (titles.length - seen) + " unwatched";
  $("#smart-progress-bar").setAttribute("aria-valuenow", String(pct));
  $("#smart-progress-bar i").style.width = pct + "%";
  $("#smart-q").value = state.query;
  $("#smart-sort").value = state.sort;
  document.querySelectorAll("[data-smart-filter]").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.smartFilter === state.filter)));
  document.querySelectorAll("[data-smart-layout]").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.smartLayout === state.layout)));

  const results = filterSmartTitles(titles, state.query, state.filter, state.sort);
  state.results = results;
  $("#smart-random").disabled = !results.length;
  const visible = resultPage(state, results), grid = $("#smart-titles");
  grid.className = "grid" + (state.layout === "grid" ? "" : " " + state.layout);
  if (!titles.length) {
    grid.innerHTML = '<div class="empty"><h2>No matching titles yet</h2><p>This list will update automatically when a title matches your rules.</p><button type="button" class="btn" data-act="smart-edit">Edit rules</button></div>';
  } else if (!results.length) {
    grid.innerHTML = '<div class="empty"><h2>No results</h2><p>Try a different search or viewing status.</p><button type="button" class="btn" data-act="smart-clear">Clear filters</button></div>';
  } else {
    grid.innerHTML = visible.map((e) => titleCard(e, state.layout)).join("");
  }
  // Refresh a sheet's return target if its card was replaced by a live update.
  if (lastKey && editor.sheetKind)
    editor.lastFocus = [...grid.children].find((card) => card.dataset.k === lastKey)?.querySelector(".cmain") ||
      $("[data-act=smart-back]");
}

function renderSmartDetail(l, switching = false) {
  $("#lists-overview").hidden = true;
  $("#smart-detail").hidden = false;
  if (switching) return paintDetail(l);
  return reflow("smart-titles", () => paintDetail(l));
}

function updateSmartDetail(change) {
  const state = viewState.smartDetail;
  if (!state || ui.view !== "lists") return;
  if (change) {
    Object.assign(state, change);
    if (!Object.hasOwn(change, "page")) state.page = 1;
  }
  const l = smartLists().find((x) => x.id === state.id);
  if (!l) return closeSmartDetail();
  renderSmartDetail(l);
}

function handleSmartDetail(t, a) {
  if (t.dataset.smart) return openSmartDetail(t.dataset.smart);
  const state = viewState.smartDetail;
  if (!state || ui.view !== "lists") return false;
  if (a === "smart-back") return closeSmartDetail();
  if (a === "smart-edit") return editSmartDetail();
  if (a === "smart-clear") {
    updateSmartDetail({ query: "", filter: "all" });
    return $("#smart-q").focus({ preventScroll: true });
  }
  if (a === "smart-random") {
    const rows = state.results;
    if (rows.length) openDetail(rows[Math.floor(Math.random() * rows.length)].id, { source: t });
    return;
  }
  if (t.dataset.smartFilter && filters.includes(t.dataset.smartFilter)) {
    if (state.filter !== t.dataset.smartFilter) updateSmartDetail({ filter: t.dataset.smartFilter });
    return;
  }
  if (t.dataset.smartLayout && layouts.includes(t.dataset.smartLayout)) {
    if (state.layout !== t.dataset.smartLayout) {
      writePref("smartLayout", t.dataset.smartLayout);
      updateSmartDetail({ layout: t.dataset.smartLayout });
    }
    return;
  }
  if (t.dataset.smartPage) {
    updateSmartDetail({ page: +t.dataset.smartPage });
    $("#smart-result-count").focus({ preventScroll: true });
    $("#smart-result-count").scrollIntoView({ block: "start" });
    return;
  }
  return false;
}

export { closeSmartDetail, editSmartDetail, handleSmartDetail, renderSmartDetail, updateSmartDetail };
