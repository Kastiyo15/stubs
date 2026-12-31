import { franchiseShelf, newFranchise } from "./franchises.js";
import { filterFranchises } from "../core/franchise-model.js";
import { renderCollectionOverview } from "./collections.js";
import { reflow } from "../core/reflow.js";
import { popup } from "../components/dialog.js";
import { continueCard, listCard, quickCard } from "../components/list-cards.js";
import { toast } from "../components/toast.js";
import { uid } from "../core/format.js";
import { readPreferenceRaw, writePreferenceRaw } from "../core/preference-store.js";
import { quickChoices, quickLists } from "../core/quick-lists.js";
import { observeCatalogueArtwork } from "../services/franchise-artwork.js";
import { saveList } from "../services/writes.js";
import { closeQM, qm } from "../components/quick-actions.js";
import { $ } from "../core/dom.js";
import { libraryRows } from "../core/library.js";
import { rawLists, handpickedLists } from "../core/lists.js";
import { availableFranchises, franchiseLibrary } from "../core/franchise-library.js";
import { appState, ui, viewState } from "../core/state.js";
import { newList } from "../features/list-editor.js";
import { smartEdit, smartLists, smartRows } from "../features/smart-lists.js";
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
  if (ui.ltab !== "all") ui.ltab = type === "franchises" ? type : "lists";
  if (type === "franchises") ui.franchiseFilter = "all";
  else if (ui.lkind !== type) ui.lkind = "all";
  ui.lq = "";
  $("#lsq").value = "";
}

function createList() {
  if (viewState.smartDetail) return editSmartDetail();
  if (ui.ltab !== "franchises" && ui.lkind === "smart") return smartEdit();
  if (ui.ltab !== "franchises" && ui.lkind === "custom") return newList();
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
  if (!["all", "lists", "franchises", "collections"].includes(tab) || tab === ui.ltab) return;
  ui.ltab = tab;
  ui.lkind = "all";
  renderLists(true);
  if (tab === "collections") $("#lists .list-tabs [data-list-tab=collections]")?.scrollIntoView({block:"nearest",inline:"nearest"});
}
function selectListKind(kind) {
  if (!["all", "smart", "custom"].includes(kind) || kind === ui.lkind) return;
  ui.lkind = kind;
  renderLists();
}

const HIDDEN = "quicklistshidden";
function showQuickLists(on) {
  writePreferenceRaw(HIDDEN, on ? "0" : "1");
  $("#ltools .tb-more").open = false;
  renderLists();
  if (on) $("#quick-lists").scrollIntoView({ block: "nearest" });
  else $("#ltools .tb-more summary").focus({ preventScroll: true });
  if (!on) toast("Quick lists hidden. Use View to bring them back.");
}
function addQuickList(id) {
  const choice = quickChoices().find((x) => x.id === id), l = choice && { id: uid(), name: choice.name, rule: choice.rule, items: [] };
  if (!l || !saveList(l)) return;
  renderLists();
  document.querySelector('[data-smart="' + CSS.escape(l.id) + '"]')?.focus({ preventScroll: true });
  toast("Added “" + l.name + "” to your lists.");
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
  return reflow("llist", () => reflow("franchise-grid", drawBody));
}

function drawBody() {
  rememberFilters();
  if (qm?.smart) closeQM(false);
  const custom = rawLists(), smart = smartLists(), data = libraryRows(), library = franchiseLibrary(data), franchises = library.tracked,
    q = ui.lq.trim().toLowerCase(), tab = ui.ltab;
  for (const b of document.querySelectorAll("[data-list-tab]"))
    b.setAttribute("aria-pressed", String(b.dataset.listTab === tab));
  const hide = (...ids) => { for (const id of ids) $("#" + id).hidden = true; };
  const showCollections = tab === "collections";
  $("#collections-overview").hidden = !showCollections;
  $("#fab").hidden = showCollections;
  if (showCollections) {
    hide("ltools", "continue", "your-lists", "quick-lists", "franchises", "lists-empty", "franchise-filters", "franchise-results");
    return renderCollectionOverview(true);
  }
  const franchiseTab = tab === "franchises";
  $("#fab").textContent = franchiseTab ? "+ Custom franchise" : "+ Create";
  const opts = {query:ui.lq,sort:franchiseTab ? ui.franchiseSort : ui.lsort,filter:franchiseTab ? ui.franchiseFilter : "all"};
  $("#lsort").hidden = franchiseTab;
  $("#franchiseSort").hidden = !franchiseTab;
  $("#franchise-filters").hidden = !franchiseTab;
  $("#lsq").placeholder = franchiseTab ? "Search franchises or their titles" : "Search lists or the titles in them";
  const frRows = tab === "lists" ? [] : filterFranchises(franchises, data, opts);
  const browseRows = franchiseTab ? filterFranchises(library.browse, data, opts) : [];
  // All shows the franchises under way. A search there covers every tracked one.
  const showFranchises = franchiseTab || !!q && frRows.length > 0;
  $("#franchises").hidden = !showFranchises;
  if (showFranchises) franchiseShelf(frRows,{dedicated:franchiseTab,browseRows});
  else { $("#franchise-grid").replaceChildren(); $("#franchise-catalogue").hidden = true; $("#franchise-catalogue-grid").replaceChildren(); }
  const quickHidden = readPreferenceRaw(HIDDEN) === "1";
  $("#quick-show").hidden = franchiseTab || !quickHidden;
  if (franchiseTab) {
    $("#count").textContent = franchises.length + (franchises.length === 1 ? " franchise" : " franchises");
    $("#ltools").hidden = false;
    $("#franchiseSort").value = ui.franchiseSort;
    const narrowed = !!q || ui.franchiseFilter !== "all", results = $("#franchise-results");
    results.hidden = !narrowed;
    results.textContent = narrowed ? frRows.length + " of " + franchises.length + " franchises" : "";
    return hide("continue", "your-lists", "quick-lists", "lists-empty");
  }
  $("#franchise-results").hidden = true;
  const own = custom.length + smart.length, count = tab === "lists" ? own : own + franchises.length;
  $("#count").textContent = count + (count === 1 ? " list" : " lists");
  $("#ltools").hidden = !appState.store.lists.length && !franchises.length && !ui.lq && !quickHidden;
  $("#lsort").value = ui.lsort;

  const under = q ? [] : frRows.filter((x) => x.progress.status === "in-progress").slice(0, CONTINUE);
  $("#continue").hidden = !under.length;
  $("#continue-grid").innerHTML = under.map(continueCard).join("");
  observeCatalogueArtwork($("#continue"));

  const index = smartIndex(data);
  const row = (l, matches) => {
    const size = matches.length;
    return { l, matches, size, progress: size ? Math.round(matches.filter((e) => e.seen).length / size * 100) : 0 };
  };
  const rows = [
    ...(ui.lkind === "smart" ? [] : custom.map((l) => row(l, customTitles(l, smartIndex(data, l.items))))),
    ...(ui.lkind === "custom" ? [] : smart.map((l) => row(l, smartRows(l.rule, index)))),
  ].filter(({ l, matches }) => matchesSearch(l, matches, q)).sort((a, b) => compareLists(a, b, ui.lsort));
  const none = !!q && !rows.length && ui.lkind === "all";
  $("#your-lists").hidden = none;
  $("#your-lists-count").textContent = rows.length + (rows.length === 1 ? " list" : " lists");
  for (const b of document.querySelectorAll("[data-list-kind]"))
    b.setAttribute("aria-pressed", String(b.dataset.listKind === ui.lkind));
  $("#llist").innerHTML = rows.map(({ l, matches }) => listCard(l, matches)).join("") + (rows.length ? (tab === "lists" && !q ? createTile() : "") : none ? "" : emptyLists(q));

  const quick = q || quickHidden || ui.lkind === "custom" ? [] : quickLists(smart, index);
  $("#quick-lists").hidden = !quick.length;
  $("#quick-grid").innerHTML = quick.map(quickCard).join("");
  const noResults = $("#lists-empty");
  noResults.hidden = !none || showFranchises;
  noResults.innerHTML = noResults.hidden ? "" :
    '<div class="empty"><h2>No matching lists</h2><p>Try another list name, rule or title.</p><button type="button" class="btn" data-act="lists-clear">Clear search</button></div>';
}

const CONTINUE = 8;
const plus = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const createTile = () => '<button type="button" class="smart-create" data-act="list-create">' + plus + "<strong>" + ({ smart: "Create Smart List", custom: "Create Custom List" }[ui.lkind] || "Create a list") + "</strong></button>";
function emptyLists(q) {
  const [title, text, act, label] = q ? ["No matching " + ui.lkind + " lists", "Try another list name, rule or title.", "lists-clear", "Clear search"]
    : ui.lkind === "smart" ? ["No Smart Lists yet", "Save a set of rules to create a list that updates as you watch.", "list-create", "Create Smart List"]
    : ui.lkind === "custom" ? ["No custom lists yet", "Handpick titles and track how many you’ve logged.", "list-create", "Create a list"]
    : ["No lists yet", "Handpick titles, or set rules and let a Smart List fill itself.", "list-create", "Create a list"];
  return '<div class="smart-empty">' + plus + "<div><strong>" + title + "</strong><p>" + text + '</p></div><button type="button" class="btn" data-act="' + act + '">' + label + "</button></div>";
}

export { addQuickList, createList, listStats, renderLists, revealListType, selectListKind, selectListTab, showQuickLists };
