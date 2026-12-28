import { pageScrollY, scrollPage } from "../core/page-scroll.js";
import { catalogueKey } from "../core/franchise-catalogue.js";
import { observeCatalogueArtwork } from "../services/franchise-artwork.js";
import { franchiseProgressFor } from "../core/franchise-model.js";
import { availableWatchOrders, setFranchiseWatchMode, timelineFor, watchOrderLabels, watchOrderDescription } from "../core/franchise-watch-order.js";
import { editCatalogueWatchOrder } from "../features/catalogue-order-editor.js";
import { toast } from "../components/toast.js";
import { createFilterPanel, matchesExtra, titleScore } from "../components/filter-panel.js";
import { PAGE_SORTS } from "../core/title-sort.js";
import { TITLE_FILTERS } from "../core/title-filters.js";
import { norm } from "../core/library.js";
import { uid } from "../core/format.js";
import { saveEntry, transaction } from "../services/writes.js";
import { titleArtwork, titleLocation, titleKind, titleFlags } from "../components/title-card.js";
import { observeScores, tileScore } from "../services/scores.js";
import { qaBtn, closeQM, qm } from "../components/quick-actions.js";
import { diarySizes, renderPageControls } from "../components/pagination.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { candidateFromItem } from "../core/title-candidates.js";
import { suggestionInfo } from "../features/suggestion-details.js";
import { raw } from "../core/library.js";
import { rawLists } from "../core/lists.js";
import { availableFranchises } from "../core/franchise-library.js";
import { toggleFranchiseFollow } from "./franchises.js";
import { fmtDate } from "../core/format.js";
import { render } from "../core/navigation.js";
import { readPref, writePref } from "../core/preferences.js";
import { reflow } from "../core/reflow.js";
import { customTitles, filterSmartTitles, ruleParts, smartIndex } from "../core/smart-list-model.js";
import { editor, ui, viewState } from "../core/state.js";
import { STATUS } from "../core/validation.js";
import { smartEdit, smartLists, smartRows } from "../features/smart-lists.js";
import { openList, newList } from "../features/list-editor.js";
import { openDetail } from "../features/title-details.js";
import { rememberDetailFilters, restoreDetailFilters } from "../core/filter-memory.js";

const layouts = ["grid", "poster", "list"];
const filters = ["all", "watched", "unwatched", "completed", "unfinished"];
const franchiseFilters = ["remaining","watchlist","upcoming"];
const smartPanel = createFilterPanel({
  ids: { toggle: "#sd-toggle", panel: "#sd-panel", box: "#sextra-filters", chips: "#smart-active", clear: "#sd-clear", badge: "#sd-num" },
  keys: ["cast","directors","tags","rating","liked","fav","status",...TITLE_FILTERS],
  searchableKeys:["cast","directors"],
  rows: () => viewState.smartDetail?.pool || [],
  values: () => viewState.smartDetail?.extra,
  apply: (next) => updateSmartDetail({ extra: next }),
  reset: () => updateSmartDetail({ extra: {}, kind: "all", genre: "", filter:"all" }),
  extra:()=>{const s=viewState.smartDetail;return s?[...(s.kind!=="all"?[["kind",s.kind==="film"?"Films":"TV"]]:[]),...(s.genre?[["genre",s.genre]]:[])]:[];},
  clearExtra:k=>updateSmartDetail({[k]:k==="kind"?"all":""}),
});

const detailLists = state => state?.franchise ? availableFranchises() : state?.custom ? rawLists() : smartLists();

function openCollectionDetail(id, custom = false, franchise = false) {
  const list = detailLists({custom,franchise}).find(l => l.id === id);
  if (!list) return;
  const saved = readPref(franchise ? "franchiseLayout" : custom ? "customLayout" : "smartLayout", franchise ? "list" : "grid");
  const fallbackSort=custom?"manual":smartLists().find(l=>l.id===id)?.rule?.viewCount?"views":"title";
  const sort=readPref("listSort:"+id,fallbackSort);
  viewState.smartDetail = {
    id, custom, franchise,
    layout: layouts.includes(saved) ? saved : "grid",
    query: "",
    sort: PAGE_SORTS.list.includes(sort) || custom && sort==="manual" ? sort : fallbackSort,
    filter: "all",
    kind: "all",
    genre: "",
    extra: {},
    ...restoreDetailFilters(id),
    page: 1,
    overviewScroll: pageScrollY(),
    results: [],
  };
  const tab = franchise ? "franchises" : custom ? "custom" : "smart";
  if (ui.view !== "lists" || (ui.ltab !== "all" && ui.ltab !== tab) || list.catalogue && !list.tracked && ui.ltab === "all") {
    ui.view = "lists";
    ui.ltab = tab;
    ui.lq = "";
    $("#lsq").value = "";
  }
  render();
  scrollPage(0);
  $("#ptitle").focus({ preventScroll: true });
  return true;
}
const openSmartDetail = (id) => openCollectionDetail(id);
const openCustomDetail = (id) => openCollectionDetail(id, true);
const openFranchiseDetail = (id) => openCollectionDetail(id, true, true);

function closeSmartDetail() {
  const state = viewState.smartDetail;
  if (!state) return;
  viewState.smartDetail = null;
  render();
  scrollPage(state.overviewScroll);
  const target = document.querySelector((state.franchise ? '[data-franchise="' : state.custom ? '[data-lid="' : '[data-smart="') + CSS.escape(state.id) + '"]');
  (target || $("#fab")).focus({ preventScroll: true });
}

function editSmartDetail() {
  const state = viewState.smartDetail;
  const l = detailLists(state).find((x) => x.id === state?.id);
  if (l?.catalogue) return newList(franchiseProgressFor(l,raw()).titles.map(e=>({...l.items[e.itemIndex],po:e.po})),{franchise:true,name:l.name + " (custom)"});
  if (l) state.custom ? openList(l.id) : smartEdit(l);
}

function viewStatus(e, compact = false, franchise = false) {
  if (franchise) {
    if (e.upcoming) return "Upcoming";
    if (e.completed) return "Completed";
    if (e.seen) return STATUS[e.status] || "In progress";
    if (e.watchlisted) return "Watchlist";
  }
  if (!e.seen) return "Not logged";
  if (!e.views) return "Watched";
  if (compact && e.kind !== "tv") return e.views + (e.views === 1 ? " view" : " views");
  if (e.kind === "tv") {
    const status = STATUS[e.status] || "Logged";
    return status + (e.views > 1 ? " · " + e.views + " logs" : "");
  }
  return e.views === 1 ? "Watched once" : e.views + " viewings";
}

function titleCard(e, layout, custom = false, list) {
  const franchise = !!list.franchise;
  const {path,url}=titleArtwork(e,layout);
  const art=path?'<img alt="" loading="lazy" decoding="async" class="'+(path===e.po?"smart-portrait":"smart-landscape")+'" src="'+esc(url)+'">':"";
  const meta=titleKind(e)+(e.year?' · '+e.year:"")+(layout!=="poster"&&e.runtime?' · '+e.runtime+' min':"");
  const location=titleLocation(e);
  const rating=titleFlags(e,{summary:true,rewatch:false});
  const first = e.firstSeen
    ? '<span class="smart-first"><span>First logged</span> <b>' + esc(fmtDate(e.firstSeen)) + '</b></span>'
    : "";
  return '<article class="card smart-title-card" data-k="' + esc(e.key) + '">' +
    '<button type="button" class="cmain" ' + (e.id ? 'data-id="' + esc(e.id) + '"' : 'data-custom-item="' + e.itemIndex + '"') + '>' +
    '<span class="cimg smart-title-art"' + (list.catalogue && !path ? ' data-catalogue-art="' + esc(catalogueKey(e)) + '" data-art-layout="' + layout + '"' : "") + '>' + art + tileScore(e) + (e.rank ? '<span class="custom-rank" aria-label="' + (franchise ? "Watch position " : "Rank ") + e.rank + '">' + e.rank + '</span>' : "") + '</span>' +
    '<span class="smart-title-body">' +
      '<span class="smart-title-info"><span class="title">' + esc(e.title) + '</span>' +
      '<span class="smart-title-meta">' + meta + '</span>' + (location ? '<span class="smart-title-meta smart-title-location">' + location + '</span>' : "") + "</span>" +
      '<span class="smart-title-stats"><span class="smart-view-status' + ((franchise ? e.completed : e.seen) ? " seen" : franchise && e.seen ? " watching" : franchise && e.watchlisted ? " saved" : "") + '" title="' + esc(e.kind === "tv" && e.seen ? "Latest diary status: " + viewStatus(e,false,franchise) : viewStatus(e,false,franchise)) + '">' +
      ((franchise ? e.completed : e.seen) ? '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>' : "") +
      esc(viewStatus(e, layout === "poster", franchise)) + '</span>' + (custom && !e.id ? '<span class="custom-log-label">View title</span>' : "") + (rating ? '<span class="smart-personal-rating">'+rating+'</span>' : "") + '</span>' + first +
    '</span></button>' + (e.id || custom && !list.catalogue ? qaBtn(e, { custom: custom && !list.catalogue, id: list.id, item: custom ? list.items[e.itemIndex] : null }) : '') + '</article>';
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

function watchOrderControl(p,l) {
  const modes = availableWatchOrders(l);
  return '<div class="franchise-watch-order"><div class="franchise-watch-order-top"><strong>Watch order</strong>' +
    '<div class="franchise-watch-options" role="group" aria-label="Watch order">' + modes.map(mode=>
      '<button type="button" class="chip" data-watch-order="' + mode + '" aria-pressed="' + (p.orderMode===mode) + '">' + watchOrderLabels[mode] + '</button>').join("") +
    '</div></div>' +
    (p.orderMode==="timeline" ? '<p class="hint">'+esc(timelineFor(l).note)+'</p>' : "") +
    (p.orderMode==="custom" && l.catalogue ? '<button type="button" class="btn sm" data-act="catalogue-order-edit">Edit custom order</button>' : "") +
    '</div>';
}

function franchiseHeader(p, l) {
  const next = p.next;
  const art = next?.po ? '<img loading="lazy" alt="" src="' + IMG + 'w185' + esc(next.po) + '">' : "";
  return (p.total ? '<progress class="collection-progress franchise-progress' + (p.status === "completed" ? " complete" : "") + '" value="' + p.completed + '" max="' + p.total + '" aria-label="' + p.percent + '% complete"></progress>' : '') +
    '<div class="franchise-summary"><span>' + (p.total ? p.percent + '% complete' : "No released titles") + (p.upcoming ? " · " + p.upcoming + " upcoming" : "") + '</span>' +
    (p.averageRating != null ? '<span class="collection-rating">★ ' + p.averageRating.toFixed(1) + ' average</span>' : '') + '</div>' +
    watchOrderControl(p,l) +
    (next ? '<button type="button" class="collection-link franchise-next" data-act="franchise-next"><span class="collection-link-art">' + art + '</span>' +
      '<span class="collection-link-copy"><small>Up next in ' + watchOrderDescription[p.orderMode] + ' · ' + (next.kind === "tv" ? "TV" : "Film") + '</small><strong>' + esc(next.title) + '</strong><small>' + esc(viewStatus(next,false,true)) + '</small></span><span class="collection-link-arrow" aria-hidden="true">›</span></button>' : "") +
    '<div class="franchise-detail-actions"><button type="button" class="btn pri" data-act="franchise-bulk"' + (p.addable.length ? "" : " disabled") + '>' +
    (p.addable.length ? "Add " + p.addable.length + (p.addable.length === 1 ? " title" : " titles") + " to watchlist" : "No new titles to add") + '</button>' + (l.catalogue ? '<button type="button" class="btn" data-act="catalogue-follow" aria-pressed="' + !!l.followed + '">' + (l.followed ? '✓ Following' : '+ Follow franchise') + '</button><button type="button" class="btn" data-act="smart-edit">Create custom copy</button>' : '<button type="button" class="btn" data-act="smart-edit">' + (p.orderMode==="custom" ? "Edit watch order" : "Edit franchise") + '</button>') + '</div>';
}
function bulkFranchiseWatchlist(state) {
  const l = availableFranchises().find(x => x.id === state.id);
  if (!l) return;
  const p = franchiseProgressFor(l,raw()), add = p.addable;
  if (!add.length) return;
  const records = add.map(e => norm({...l.items[e.itemIndex], po:e.po, bd:e.bd, id:uid(), added:Date.now(), wl:true, watched:"", rating:0}));
  if (transaction(() => records.forEach(e => saveEntry(e,true)), records.length + (records.length === 1 ? " title added to watchlist" : " titles added to watchlist"))) {
    render();
    ($("#franchise-detail-extra [data-act=franchise-next]") || $("#ptitle")).focus({preventScroll:true});
    toast(records.length + (records.length === 1 ? " title added to Watchlist." : " titles added to Watchlist."));
  }
}

function paintDetail(l) {
  const state = viewState.smartDetail;
  if (qm?.btn.closest("#smart-titles")) closeQM(false);
  const wasNext = editor.lastFocus?.dataset.act === "franchise-next";
  const lastKey = editor.lastFocus?.closest("#smart-titles .card")?.dataset.k;
  const custom = state.custom;
  const franchise = state.franchise, progress = franchise ? franchiseProgressFor(l,raw()) : null;
  const titles = franchise ? progress.titles : custom ? customTitles(l, smartIndex(raw(), l.items)) : smartRows(l.rule);
  const seen = titles.filter((e) => e.seen).length;
  const head = $("#ptitle");
  head.textContent = l.name;
  head.title = l.name;
  head.tabIndex = -1;
  const pagehead = head.closest(".pagehead");
  pagehead.classList.add("smart-pagehead");
  pagehead.classList.toggle("smart-pagehead-long", l.name.length > 25);
  $("#count").textContent = franchise ? (l.catalogue ? "Catalogue franchise" : "Custom franchise") : custom ? (l.ranked ? "Ranked Custom List" : "Custom List") : "Smart List";
  $("#fab").hidden = !!l.catalogue;
  $("#fab").textContent = franchise ? "Edit franchise" : custom ? "Edit list" : "Edit rules";
  $("#fab").removeAttribute("data-add");
  const rules = custom ? [] : ruleParts(l.rule);
  const info = $("#smart-detail-rules");
  info.setAttribute("aria-label", custom ? "List description" : "Active rules");
  info.innerHTML = custom ? (l.desc ? '<p class="custom-detail-desc">' + esc(l.desc) + '</p>' : "") :
    (rules.length ? rules : ["All diary and watchlist entries"])
      .map((part) => '<span class="smart-rule-label">' + esc(part) + '</span>').join("");
  info.hidden = custom && !l.desc;
  $("#smart-detail").classList.toggle("custom-detail", custom);
  $("#smart-detail").classList.toggle("franchise-detail", franchise);
  $("#smart-detail .smart-back").lastChild.textContent = franchise && ui.ltab === "franchises" ? " Back to franchises" : " Back to lists";
  $("#smart-random").hidden = franchise;
  $("#smart-q").setAttribute("aria-label", franchise ? "Search this franchise" : custom ? "Search this Custom List" : "Search this Smart List");
  $("#smart-sort option[value=manual]").hidden = !custom;
  $("#smart-sort option[value=manual]").disabled = !custom;
  $("#smart-sort option[value=manual]").textContent = franchise ? "Watch order" : "Your order";
  $("#smart-kind").hidden = false;
  const genres = [...new Set(titles.flatMap(e => e.genres || []))].sort((a,b) => a.localeCompare(b));
  if (state.genre && !genres.includes(state.genre)) state.genre = "";
  $("#smart-genre").innerHTML = '<option value="">All genres</option>' + genres.map(g => '<option value="' + esc(g) + '">' + esc(g) + '</option>').join("");
  $("#smart-genre").value = state.genre;
  $("#smart-kind").value = state.kind;
  state.pool = titles;
  $("#sd-toggle").hidden = false;
  smartPanel.draw();
  $("#smart-pages").setAttribute("aria-label", custom ? "Custom List pages" : "Smart List pages");
  $("#smart-detail .vt").setAttribute("aria-label", custom ? "Custom List layout" : "Smart List layout");
  $("#smart-total").textContent = titles.length + (titles.length === 1 ? " title" : " titles");
  $("#smart-progress-text").textContent = franchise ? progress.completed + " of " + progress.total + " completed" : seen + " logged · " + titles.filter((e) => e.completed).length + " completed";
  const extra = $("#franchise-detail-extra");
  extra.hidden = !franchise;
  extra.innerHTML = franchise ? franchiseHeader(progress,l) : "";
  $("#smart-q").value = state.query;
  $("#smart-sort").value = state.sort;
  document.querySelectorAll("[data-smart-filter]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.smartFilter === state.filter));
    b.hidden = franchiseFilters.includes(b.dataset.smartFilter) ? !franchise : franchise && ["watched","unwatched","unfinished"].includes(b.dataset.smartFilter);
  });
  document.querySelectorAll("[data-smart-layout]").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.smartLayout === state.layout)));

  const extraValues = state.extra;
  let base = titles.filter(e => (state.kind === "all" || e.kind === state.kind) && (!state.genre || e.genres.includes(state.genre)) && matchesExtra(e, extraValues));
  if (franchise) {
    if (state.filter === "remaining") base = base.filter(e => !e.completed && !e.upcoming);
    if (state.filter === "watchlist") base = base.filter(e => e.watchlisted && !e.completed);
    if (state.filter === "upcoming") base = base.filter(e => e.upcoming);
  }
  const results = filterSmartTitles(base, state.query, state.filter, state.sort, titleScore);
  state.results = results;
  $("#smart-random").disabled = !results.length;
  const visible = resultPage(state, results), grid = $("#smart-titles");
  grid.className = "grid" + (state.layout === "grid" ? "" : " " + state.layout);
  $("#smart-cols").closest("label").hidden = state.layout !== "grid";
  if (!titles.length) {
    grid.innerHTML = custom
      ? '<div class="empty"><h2>No titles yet</h2><p>Add films and TV shows to build your collection.</p><button type="button" class="btn" data-act="smart-edit">Add titles</button></div>'
      : '<div class="empty"><h2>No matching titles yet</h2><p>This list will update automatically when a title matches your rules.</p><button type="button" class="btn" data-act="smart-edit">Edit rules</button></div>';
  } else if (!results.length) {
    grid.innerHTML = '<div class="empty"><h2>No results</h2><p>Try a different search or viewing status.</p><button type="button" class="btn" data-act="smart-clear">Clear filters</button></div>';
  } else {
    grid.innerHTML = visible.map((e) => titleCard(e, state.layout, custom, l)).join("");
  }
  if (l.catalogue) observeCatalogueArtwork(grid);
  observeScores();
  // Refresh a sheet's return target if its card was replaced by a live update.
  if (wasNext && editor.sheetKind) editor.lastFocus = $("#franchise-detail-extra [data-act=franchise-next]") || $("[data-act=smart-back]");
  else if (lastKey && editor.sheetKind)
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
    if (Object.hasOwn(change,"sort")) writePref("listSort:"+state.id,state.sort);
    if (!Object.hasOwn(change, "page")) state.page = 1;
  }
  const l = detailLists(state).find((x) => x.id === state.id);
  if (!l) return closeSmartDetail();
  rememberDetailFilters(state.id, state);
  renderSmartDetail(l);
}

function handleSmartDetail(t, a) {
  if (t.dataset.franchise) return openFranchiseDetail(t.dataset.franchise);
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
  if (state.franchise && t.dataset.watchOrder) {
    const l = availableFranchises().find(x=>x.id===state.id);
    const mode = t.dataset.watchOrder;
    if (l && setFranchiseWatchMode(l,mode)) {
      updateSmartDetail({sort:"manual"});
      $("#franchise-detail-extra [data-watch-order="+mode+"]")?.focus({preventScroll:true});
    } else if (l) toast("Couldn’t save watch order. Check browser storage.");
    return;
  }
  if (state.franchise && a === "catalogue-order-edit") {
    const l = availableFranchises().find(x=>x.id===state.id && x.catalogue);
    if (l) editCatalogueWatchOrder(l,()=>{
      updateSmartDetail({sort:"manual"});
      $("#franchise-detail-extra [data-act=catalogue-order-edit]")?.focus({preventScroll:true});
    });
    return;
  }
  if (state.franchise && a === "franchise-next") {
    const list = availableFranchises().find(l=>l.id===state.id);
    const next = list && franchiseProgressFor(list,raw()).next;
    if (next) return openCollectionTitle(next,t);
    return;
  }
  if (state.franchise && a === "catalogue-follow") {
    if (toggleFranchiseFollow(state.id)) { updateSmartDetail(); $("#franchise-detail-extra [data-act=catalogue-follow]")?.focus({preventScroll:true}); }
    return;
  }
  if (state.franchise && a === "franchise-bulk") return bulkFranchiseWatchlist(state);
  if (a === "smart-edit") return editSmartDetail();
  if (a === "smart-clear") {
    updateSmartDetail({ query: "", filter: "all", kind: "all", genre: "", extra: {} });
    return $("#smart-q").focus({ preventScroll: true });
  }
  if (a === "smart-random") {
    const rows = state.results;
    if (rows.length) openCollectionTitle(rows[Math.floor(Math.random() * rows.length)], t);
    return;
  }
  if (t.dataset.smartFilter && (filters.includes(t.dataset.smartFilter) || state.franchise && franchiseFilters.includes(t.dataset.smartFilter))) {
    if (state.filter !== t.dataset.smartFilter) updateSmartDetail({ filter: t.dataset.smartFilter });
    return;
  }
  if (t.dataset.smartLayout && layouts.includes(t.dataset.smartLayout)) {
    if (state.layout !== t.dataset.smartLayout) {
      writePref(state.franchise ? "franchiseLayout" : state.custom ? "customLayout" : "smartLayout", t.dataset.smartLayout);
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

export { smartPanel, openSmartDetail, openCustomDetail, openFranchiseDetail, closeSmartDetail, editSmartDetail, handleSmartDetail, renderSmartDetail, updateSmartDetail, setListPageSize };
