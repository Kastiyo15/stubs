import { franchiseShelf, newFranchise } from "./franchises.js";
import { filterFranchises } from "../core/franchise-model.js";
import { renderCollectionOverview } from "./collections.js";
import { reflow } from "../core/reflow.js";
import { popup } from "../components/dialog.js";
import { closeQM, qm } from "../components/quick-actions.js";
import { $ } from "../core/dom.js";
import { libraryRows } from "../core/library.js";
import { rawLists, handpickedLists } from "../core/lists.js";
import { availableFranchises, franchiseLibrary } from "../core/franchise-library.js";
import { appState, ui, viewState } from "../core/state.js";
import { newList } from "../features/list-editor.js";
import { smartEdit, smartLists, smartRows, smartShelf, customShelf } from "../features/smart-lists.js";
import { compareLists, customTitles, matchesSearch, smartIndex } from "../core/smart-list-model.js";
import { editSmartDetail, renderSmartDetail } from "./smart-list-detail.js";
import { rememberFilters } from "../core/filter-memory.js";

function listStats(l) {
  const index = smartIndex(libraryRows(), l.items), titles = customTitles(l, index);
  const reps = new Map(titles.filter((e) => e.seen).map((e) => [e.identity, e]));
  return { kf: index.key, reps, watched: titles.filter((e) => e.seen).length };
}

function revealListType(type) {
  if (ui.view !== "lists" || viewState.smartDetail) return;
  if (ui.ltab !== "all") ui.ltab = type;
  if(type==="franchises") ui.franchiseFilter="all";
  ui.lq = "";
  $("#lsq").value = "";
}

function createList() {
  if (viewState.smartDetail) return editSmartDetail();
  if (ui.ltab === "smart") return smartEdit();
  if (ui.ltab === "custom") return newList();
  if (ui.ltab === "franchises") return newFranchise();
  popup("Create a list", `<div class="list-create-choices">
    <button type="button" id="create-custom" class="list-choice"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span><strong>Custom list</strong><small>Choose the films and TV shows you want to include.</small></span><span aria-hidden="true">›</span></button>
    <button type="button" id="create-smart" class="list-choice"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6.5 7.5v6l-3 1.5v-7.5z"/></svg><span><strong>Smart List</strong><small>Automatically collect titles that match your rules.</small></span><span aria-hidden="true">›</span></button>
    <button type="button" id="create-franchise" class="list-choice"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="8" height="13" rx="1.5"/><rect x="13" y="7" width="8" height="13" rx="1.5"/></svg><span><strong>Custom franchise</strong><small>Create a custom franchise with your own films, TV shows and order.</small></span><span aria-hidden="true">›</span></button>
  </div>`);
  $("#create-custom").onclick = () => newList();
  $("#create-smart").onclick = () => smartEdit();
  $("#create-franchise").onclick = newFranchise;
}

function selectListTab(tab) {
  if (!["all", "custom", "smart", "collections", "franchises"].includes(tab) || tab === ui.ltab) return;
  ui.ltab = tab;
  renderLists(true);
  if (tab === "franchises") $("#lists .list-tabs [data-list-tab=franchises]")?.scrollIntoView({block:"nearest",inline:"nearest"});
}

function renderLists(switching = false) {
  if (viewState.smartDetail) {
    const l = (viewState.smartDetail.franchise ? availableFranchises() : viewState.smartDetail.custom ? handpickedLists() : smartLists()).find((x) => x.id === viewState.smartDetail.id);
    if (l) return renderSmartDetail(l, switching);
    viewState.smartDetail = null;
  }
  $("#lists-overview").hidden = false;
  $("#smart-detail").hidden = true;
  $("#ptitle").textContent = "Lists";
  $("#ptitle").removeAttribute("title");
  $("#ptitle").removeAttribute("tabindex");
  $("#ptitle").closest(".pagehead").classList.remove("smart-pagehead", "smart-pagehead-long");
  $("#smart-titles").replaceChildren();
  if (switching === true) return drawBody();
  return reflow("smart-grid", () => reflow("llist", () => reflow("franchise-grid", drawBody)));
}

function drawBody() {
  rememberFilters();
  if (qm?.smart) closeQM(false);
  const el = $("#llist"), ls = rawLists(), smart = smartLists(), data = libraryRows(), library = franchiseLibrary(data), franchises = library.tracked,
    q = ui.lq.trim().toLowerCase(), tab = ui.ltab, so = ui.lsort;
  for (const b of document.querySelectorAll("[data-list-tab]"))
    b.setAttribute("aria-pressed", String(b.dataset.listTab === tab));
  const showCollections = tab === "collections";
  $("#collections-overview").hidden = !showCollections;
  $("#fab").hidden = showCollections;
  if (showCollections) {
    for (const id of ["ltools", "smart", "custom-lists", "franchises", "lists-empty", "franchise-filters", "franchise-results"]) $("#" + id).hidden = true;
    return renderCollectionOverview(true);
  }
  const franchiseTab = tab === "franchises";
  $("#fab").textContent = franchiseTab ? "+ Custom franchise" : "+ Create";
  $("#lsort option[value=progress]").textContent=franchiseTab?"Completion":"Progress";
  const opts = {query:ui.lq,sort:franchiseTab ? ui.franchiseSort : so,filter:franchiseTab ? ui.franchiseFilter : "all"};
  $("#lsort").hidden = franchiseTab;
  $("#franchiseSort").hidden = !franchiseTab;
  $("#franchise-filters").hidden = !franchiseTab;
  $("#lsq").placeholder = franchiseTab ? "Search franchises or their titles" : "Search lists or the titles in them";
  const frRows = (tab === "all" || franchiseTab) ? filterFranchises(franchises, data, opts) : [];
  const browseRows = franchiseTab ? filterFranchises(library.browse, data, opts) : [];
  const showFranchises = franchiseTab || (tab === "all" && frRows.length > 0);
  $("#franchises").hidden = !showFranchises;
  if (showFranchises) franchiseShelf(frRows,{dedicated:franchiseTab,browseRows});
  else { $("#franchise-grid").replaceChildren(); $("#franchise-catalogue").hidden = true; $("#franchise-catalogue-grid").replaceChildren(); }
  if (franchiseTab) {
    $("#count").textContent = franchises.length + (franchises.length === 1 ? " franchise" : " franchises");
    $("#ltools").hidden = false;
    $("#franchiseSort").value = ui.franchiseSort;
    const narrowed = !!q || ui.franchiseFilter !== "all", results = $("#franchise-results");
    results.hidden = !narrowed;
    results.textContent = narrowed ? frRows.length + " of " + franchises.length + " franchises" : "";
    for (const id of ["smart", "custom-lists", "lists-empty"]) $("#" + id).hidden = true;
    return;
  }
  const count = tab === "smart" ? smart.length : tab === "custom" ? ls.length : smart.length + ls.length + franchises.length;
  $("#count").textContent = count + (tab === "smart" ? " smart" : tab === "custom" ? " custom" : "") +
    (count === 1 ? " list" : " lists");
  $("#franchise-results").hidden = true;
  $("#ltools").hidden = !appState.store.lists.length && !franchises.length && !ui.lq;
  $("#lsort").value = so;
  const includeCustom = tab !== "smart", includeSmart = tab !== "custom";
  const rows = includeCustom ? ls.map((l) => {
    const matches = customTitles(l, smartIndex(data, l.items));
    const watched = matches.filter((e) => e.seen).length;
    return { l, matches, size: matches.length, progress: matches.length ? Math.round(watched / matches.length * 100) : 0 };
  }).filter(({l, matches}) => matchesSearch(l, matches, q)).sort((a, b) => compareLists(a, b, so)) : [];

  const index = smartIndex(includeSmart ? data : []);
  const smartRowsView = includeSmart ? smart.map((l) => {
    const matches = smartRows(l.rule, index);
    const size = matches.length, done = matches.filter((e) => e.seen).length;
    return { l, matches, size, progress: size ? Math.round(done / size * 100) : 0 };
  }).filter(({ l, matches }) => matchesSearch(l, matches, q))
    .sort((a, b) => compareLists(a, b, so)) : [];

  const showCustom = includeCustom && (!q || rows.length > 0);
  const showSmart = includeSmart && (!q || smartRowsView.length > 0);
  $("#smart").hidden = !showSmart;
  $("#custom-lists").hidden = !showCustom;
  const noResults = $("#lists-empty");
  noResults.hidden = showCustom || showSmart || showFranchises;
  noResults.innerHTML = noResults.hidden ? "" :
    '<div class="empty"><h2>No matching lists</h2><p>Try another list name, rule or title.</p><button type="button" class="btn" data-act="lists-clear">Clear search</button></div>';

  if (showSmart) smartShelf(smartRowsView, tab === "smart" && !q);
  else $("#smart-grid").replaceChildren();

  if (!showCustom) {
    el.replaceChildren();
    return;
  }
  customShelf(rows, tab === "custom" && !q);
}

export { createList, listStats, renderLists, revealListType, selectListTab };
