import { locationText } from "../core/title-location.js";
import { qaBtn, closeQM, qm } from "../components/quick-actions.js";
import { personalStars } from "../components/ratings.js";
import { diarySizes, renderPageControls } from "../components/pagination.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { candidateFromItem } from "../core/title-candidates.js";
import { suggestionInfo } from "../features/suggestion-details.js";
import { raw } from "../core/library.js";
import { rawLists } from "../core/lists.js";
import { fmtDate } from "../core/format.js";
import { render } from "../core/navigation.js";
import { readPref, writePref } from "../core/preferences.js";
import { reflow } from "../core/reflow.js";
import { customTitles, filterSmartTitles, ruleParts, smartIndex } from "../core/smart-list-model.js";
import { editor, ui, viewState } from "../core/state.js";
import { STATUS } from "../core/validation.js";
import { smartEdit, smartLists, smartRows } from "../features/smart-lists.js";
import { openList } from "../features/list-editor.js";
import { openDetail } from "../features/title-details.js";

const layouts = ["grid", "poster", "list"];
const filters = ["all", "watched", "unwatched", "completed", "unfinished"];

function openCollectionDetail(id, custom = false) {
  if (!(custom ? rawLists() : smartLists()).some((l) => l.id === id)) return;
  const saved = readPref(custom ? "customLayout" : "smartLayout", "grid");
  viewState.smartDetail = {
    id, custom,
    layout: layouts.includes(saved) ? saved : "grid",
    query: "",
    sort: custom ? "manual" : smartLists().find((l) => l.id === id)?.rule?.viewCount ? "views" : "title",
    filter: "all",
    kind: "all",
    genre: "",
    page: 1,
    overviewScroll: window.scrollY,
    results: [],
  };
  const tab = custom ? "custom" : "smart";
  if (ui.view !== "lists" || (ui.ltab !== "all" && ui.ltab !== tab)) {
    ui.view = "lists";
    ui.ltab = tab;
    ui.lq = "";
    $("#lsq").value = "";
  }
  render();
  window.scrollTo(0, 0);
  $("#ptitle").focus({ preventScroll: true });
}
const openSmartDetail = (id) => openCollectionDetail(id);
const openCustomDetail = (id) => openCollectionDetail(id, true);

function closeSmartDetail() {
  const state = viewState.smartDetail;
  if (!state) return;
  viewState.smartDetail = null;
  render();
  window.scrollTo(0, state.overviewScroll);
  const target = document.querySelector((state.custom ? '[data-lid="' : '[data-smart="') + CSS.escape(state.id) + '"]');
  (target || $("#fab")).focus({ preventScroll: true });
}

function editSmartDetail() {
  const state = viewState.smartDetail;
  const l = (state?.custom ? rawLists() : smartLists()).find((x) => x.id === state?.id);
  if (l) state.custom ? openList(l.id) : smartEdit(l);
}

function viewStatus(e, compact = false) {
  if (!e.seen) return "Not logged";
  if (compact && e.kind !== "tv") return e.views + (e.views === 1 ? " view" : " views");
  if (e.kind === "tv") {
    const status = STATUS[e.status] || "Logged";
    return status + (e.views > 1 ? " · " + e.views + " logs" : "");
  }
  return e.views === 1 ? "Watched once" : e.views + " viewings";
}

function titleCard(e, layout, custom = false, list) {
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
  const location = locationText(e, true);
  const rating = e.rating ? '<span class="smart-personal-rating" title="' +
    esc("Rating from " + (fmtDate(e.watched) || "an undated viewing")) + '">' + personalStars(e.rating) + '</span>' : "";
  const first = e.firstSeen
    ? '<span class="smart-first"><span>First logged</span> <b>' + esc(fmtDate(e.firstSeen)) + '</b></span>'
    : "";
  return '<article class="card smart-title-card" data-k="' + esc(e.key) + '">' +
    '<button type="button" class="cmain" ' + (e.id ? 'data-id="' + esc(e.id) + '"' : 'data-custom-item="' + e.itemIndex + '"') + '>' +
    '<span class="cimg smart-title-art">' + art + (e.rank ? '<span class="custom-rank" aria-label="Rank ' + e.rank + '">' + e.rank + '</span>' : "") + '</span>' +
    '<span class="smart-title-body">' +
      '<span class="smart-title-info"><span class="title">' + esc(e.title) + '</span>' +
      '<span class="smart-title-meta">' + esc(meta) + '</span>' + (location ? '<span class="smart-title-meta smart-title-location" title="' + esc(locationText(e)) + '">' + esc(location) + '</span>' : "") + "</span>" +
      '<span class="smart-title-stats"><span class="smart-view-status' + (e.seen ? " seen" : "") + '" title="' + esc(e.kind === "tv" && e.seen ? "Latest diary status: " + viewStatus(e) : viewStatus(e)) + '">' +
      (e.seen ? '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>' : "") +
      esc(viewStatus(e, layout === "poster")) + '</span>' + (custom && !e.id ? '<span class="custom-log-label">View title</span>' : "") + rating + '</span>' + first +
    '</span></button>' + (e.id || custom ? qaBtn(e, { custom, id: list.id, item: custom ? list.items[e.itemIndex] : null }) : '') + '</article>';
}

function resultPage(state, results) {
  const defaults = { grid: 24, list: 20, poster: 48 };
  const saved = readPref("listPageSize:" + state.layout, defaults[state.layout]);
  const size = diarySizes.includes(saved) ? saved : defaults[state.layout];
  const pages = Math.max(1, Math.ceil(results.length / size));
  state.page = Math.max(1, Math.min(state.page, pages));
  const start = (state.page - 1) * size, end = Math.min(start + size, results.length);
  renderPageControls($("#smart-pages"), state.page, pages, "data-smart-page");
  const select = $("#smart-size");
  if (!select.options.length) select.innerHTML = diarySizes.map(n => '<option value="' + n + '">' + n + ' per page</option>').join("");
  select.value = size;
  $("#smart-result-bar").hidden = false;
  $("#smart-result-count").textContent = !results.length ? "0 titles" :
    "Showing " + (start + 1) + "–" + end + " of " + results.length + (results.length === 1 ? " title" : " titles");
  return results.slice(start, end);
}

function setListPageSize(size) {
  const state = viewState.smartDetail;
  if (state && diarySizes.includes(size) && writePref("listPageSize:" + state.layout, size))
    updateSmartDetail({ page: 1 });
}

function paintDetail(l) {
  const state = viewState.smartDetail;
  if (qm?.btn.closest("#smart-titles")) closeQM(false);
  const lastKey = editor.lastFocus?.closest("#smart-titles .card")?.dataset.k;
  const custom = state.custom;
  const titles = custom ? customTitles(l, smartIndex(raw(), l.items)) : smartRows(l.rule);
  const seen = titles.filter((e) => e.seen).length;
  const head = $("#ptitle");
  head.textContent = l.name;
  head.title = l.name;
  head.tabIndex = -1;
  const pagehead = head.closest(".pagehead");
  pagehead.classList.add("smart-pagehead");
  pagehead.classList.toggle("smart-pagehead-long", l.name.length > 25);
  $("#count").textContent = custom ? (l.ranked ? "Ranked Custom List" : "Custom List") : "Smart List";
  $("#fab").hidden = false;
  $("#fab").textContent = custom ? "Edit list" : "Edit rules";
  const rules = custom ? [] : ruleParts(l.rule);
  const info = $("#smart-detail-rules");
  info.setAttribute("aria-label", custom ? "List description" : "Active rules");
  info.innerHTML = custom ? (l.desc ? '<p class="custom-detail-desc">' + esc(l.desc) + '</p>' : "") :
    (rules.length ? rules : ["All diary and watchlist entries"])
      .map((part) => '<span class="smart-rule-label">' + esc(part) + '</span>').join("");
  info.hidden = custom && !l.desc;
  $("#smart-detail").classList.toggle("custom-detail", custom);
  $("#smart-q").setAttribute("aria-label", custom ? "Search this Custom List" : "Search this Smart List");
  $("#smart-sort option[value=manual]").hidden = !custom;
  $("#smart-sort option[value=manual]").disabled = !custom;
  $("#smart-kind").hidden = false;
  const genres = [...new Set(titles.flatMap(e => e.genres || []))].sort((a,b) => a.localeCompare(b));
  if (state.genre && !genres.includes(state.genre)) state.genre = "";
  $("#smart-genre").innerHTML = '<option value="">All genres</option>' + genres.map(g => '<option value="' + esc(g) + '">' + esc(g) + '</option>').join("");
  $("#smart-genre").value = state.genre;
  $("#smart-kind").value = state.kind;
  $("#smart-pages").setAttribute("aria-label", custom ? "Custom List pages" : "Smart List pages");
  $("#smart-detail .vt").setAttribute("aria-label", custom ? "Custom List layout" : "Smart List layout");
  $("#smart-total").textContent = titles.length + (titles.length === 1 ? " title" : " titles");
  $("#smart-progress-text").textContent = seen + " logged · " + titles.filter((e) => e.completed).length + " completed";
  $("#smart-q").value = state.query;
  $("#smart-sort").value = state.sort;
  document.querySelectorAll("[data-smart-filter]").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.smartFilter === state.filter)));
  document.querySelectorAll("[data-smart-layout]").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.smartLayout === state.layout)));

  const results = filterSmartTitles(titles.filter((e) => (state.kind === "all" || e.kind === state.kind) && (!state.genre || e.genres.includes(state.genre))), state.query, state.filter, state.sort);
  state.results = results;
  $("#smart-random").disabled = !results.length;
  const visible = resultPage(state, results), grid = $("#smart-titles");
  grid.className = "grid" + (state.layout === "grid" ? "" : " " + state.layout);
  if (!titles.length) {
    grid.innerHTML = custom
      ? '<div class="empty"><h2>No titles yet</h2><p>Add films and TV shows to build your collection.</p><button type="button" class="btn" data-act="smart-edit">Add titles</button></div>'
      : '<div class="empty"><h2>No matching titles yet</h2><p>This list will update automatically when a title matches your rules.</p><button type="button" class="btn" data-act="smart-edit">Edit rules</button></div>';
  } else if (!results.length) {
    grid.innerHTML = '<div class="empty"><h2>No results</h2><p>Try a different search or viewing status.</p><button type="button" class="btn" data-act="smart-clear">Clear filters</button></div>';
  } else {
    grid.innerHTML = visible.map((e) => titleCard(e, state.layout, custom, l)).join("");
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
  const l = (state.custom ? rawLists() : smartLists()).find((x) => x.id === state.id);
  if (!l) return closeSmartDetail();
  renderSmartDetail(l);
}

function handleSmartDetail(t, a) {
  if (t.dataset.smart) return openSmartDetail(t.dataset.smart);
  if (t.dataset.lid) return openCustomDetail(t.dataset.lid);
  const state = viewState.smartDetail;
  if (!state || ui.view !== "lists") return false;
  if (state.custom && t.dataset.customItem !== undefined) {
    const it = state.results.find((e) => e.itemIndex === +t.dataset.customItem);
    if (it) openCollectionTitle(it, t);
    return;
  }
  if (a === "smart-back") return closeSmartDetail();
  if (a === "smart-edit") return editSmartDetail();
  if (a === "smart-clear") {
    updateSmartDetail({ query: "", filter: "all", kind: "all", genre: "" });
    return $("#smart-q").focus({ preventScroll: true });
  }
  if (a === "smart-random") {
    const rows = state.results;
    if (rows.length) openCollectionTitle(rows[Math.floor(Math.random() * rows.length)], t);
    return;
  }
  if (t.dataset.smartFilter && filters.includes(t.dataset.smartFilter)) {
    if (state.filter !== t.dataset.smartFilter) updateSmartDetail({ filter: t.dataset.smartFilter });
    return;
  }
  if (t.dataset.smartLayout && layouts.includes(t.dataset.smartLayout)) {
    if (state.layout !== t.dataset.smartLayout) {
      writePref(state.custom ? "customLayout" : "smartLayout", t.dataset.smartLayout);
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

function openCollectionTitle(e, trigger) {
  if (e.id) return openDetail(e.id, { source: trigger });
  return suggestionInfo(candidateFromItem(e), { feedback: false });
}

export { openSmartDetail, openCustomDetail, closeSmartDetail, editSmartDetail, handleSmartDetail, renderSmartDetail, updateSmartDetail, setListPageSize };
