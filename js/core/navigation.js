import { pageScrollY, scrollPage } from "./page-scroll.js";
import { reflow } from "./reflow.js";
import { animate } from "./motion.js";
import { renderFilters } from "../components/filters.js";
import { diaryNav, watchLayout, watchNav } from "../components/pagination.js";
import { $, RM } from "./dom.js";
import { all, diaryEntries, uniq, watchedTitles, wlAll } from "./library.js";
import { appState, editor, ui, viewState } from "./state.js";
import { renderDiary } from "../pages/diary.js";
import { closeDiscoverAutocomplete, renderDiscover } from "../pages/discover.js";
import { renderHome } from "../pages/home.js";
import { rememberHomeRows } from "../components/home-scroll.js";
import { closeSmartDetail } from "../pages/smart-list-detail.js";
import { renderLists } from "../pages/lists.js";
import { refreshTitleFranchises } from "../features/franchise-integrations.js";
import { refreshTitleCollection } from "../features/collection-integrations.js";
import { refreshCollectionPanel } from "../features/collection-panel.js";
import { openSettings, settingsHtml, paintFoot } from "../pages/settings.js";
import { renderStats } from "../pages/stats.js";
import { renderWatched, watchedNav } from "../pages/watched.js";
import { renderWatch } from "../pages/watchlist.js";

function applyLayout() {
  const c = "grid" + (ui.layout === "list" ? " list" : ui.layout === "poster" ? " poster" : "");
  $("#list").className = c;
  $("#wlist").className = "grid" + (watchLayout() === "grid" ? "" : " " + watchLayout());
  document
    .querySelectorAll("[data-layout]")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(b.dataset.layout === (b.closest("#watch") ? watchLayout() : b.closest("#watched") ? ui.seenlayout : ui.layout)),
      ),
    );
}

/* ---------- render ---------- */
function render() {
  const id = { diary: "list", watched: "seen-grid", watch: "wlist", lists: "llist" }[ui.view];
  if (id && ui.view === lastView) return reflow(id, paint);
  return paint();
}

function paint() {
  const previous = lastView;
  const originCollection = editor.sheetKind && editor.lastFocus?.dataset.openCollection;
  if (ui.view !== "lists") {
    viewState.smartDetail = null;
    $("#ptitle").removeAttribute("title");
    $("#ptitle").removeAttribute("tabindex");
    $("#ptitle").closest(".pagehead").classList.remove("smart-pagehead", "smart-pagehead-long");
  }
  const switching = previous !== ui.view;
  if (switching && previous === "discover") closeDiscoverAutocomplete();
  if (switching && previous === "home") rememberHomeRows($("#home"));
  if (switching) document.documentElement.classList.remove("tb-sheet");
  if (switching) {
    pageMoves.forEach((a) => a.cancel());
    pageMoves.length = 0;
  }
  const library = all(), diary = diaryEntries(library), n = uniq(diary, "rated", library).length;
  applyLayout();
  const wn = wlAll().length,
    ln = appState.store.lists.length,
    v = ui.view;
  $("#ptitle").textContent = {
    home: "Home",
    diary: "Your diary",
    watch: "Watchlist",
    watched: "Watched",
    discover: "Discover",
    lists: "Lists",
    stats: "Stats",
    settings: "Settings",
  }[v];
  $("#count").textContent =
    v === "settings"
      ? "Sync, keys and your data"
      : v === "discover"
        ? "Films and TV tailored to your diary"
        : v === "watched"
          ? watchedTitles(library).length + " titles watched"
          : v === "watch"
          ? wn + (wn === 1 ? " title to watch" : " titles to watch")
          : v === "lists"
            ? ln + (ln === 1 ? " list" : " lists")
            : v === "home"
              ? ""
              : n + (n === 1 ? " title logged" : " titles logged") +
                " · " + diary.length + (diary.length === 1 ? " viewing" : " viewings");
  if (v === "stats") $("#count").textContent = watchedTitles(library).length + " titles watched · " + diary.length + " logs";
  for (const k of ["home", "diary", "watched", "watch", "discover", "lists", "stats"]) {
    $("#v-" + k).setAttribute("aria-pressed", String(v === k));
  }
  for (const k of ["home", "diary", "watched", "watch", "discover", "lists", "stats", "settings"])
    $("#" + k).hidden = v !== k;
  $("#menu").setAttribute("aria-pressed", String(v === "settings"));
  $("#menu2").setAttribute("aria-pressed", String(v === "settings"));
  $("#fab").hidden = v === "settings";
  $("#fab").textContent =
    v === "watched" ? "+ Add watched title" : v === "watch" ? "+ Add a title" : v === "lists" ? "+ New list" : "+ Log a title";
  // Add actions become a floating button on phones; edit actions stay in the header.
  $("#fab").toggleAttribute("data-add", true);
  document.documentElement.dataset.view = v;

  if (v === "settings") {
    if (!viewState.settingsBuilt) {
      $("#settings").innerHTML = settingsHtml();
      viewState.settingsBuilt = true;
    }
  } else viewState.settingsBuilt = false;
  if (v === "diary") {
    renderFilters();
    renderDiary(switching);
  } else if (v === "watched") renderWatched(switching);
  else if (v === "watch") renderWatch(switching);
  else if (v === "discover") renderDiscover(switching);
  else if (v === "home") renderHome(switching);
  else if (v === "lists") renderLists(switching);
  else if (v === "stats") renderStats(switching);
  paintFoot();
  refreshCollectionPanel();
  refreshTitleCollection();
  refreshTitleFranchises();
  if (originCollection && !editor.lastFocus?.isConnected) editor.lastFocus = $("#" + v + ' [data-open-collection="' + originCollection + '"]') || $("#v-" + v) || $("#menu");
  if (v !== lastView) {
    lastView = v;
    enterView(v, previous);
  }
}

let lastView = null;

const order = ["home", "diary", "watched", "watch", "discover", "lists", "stats", "settings"];
let pageMoves = [];
// Keep the content visible throughout navigation. Individual card movement
// belongs to changes inside a view, never to entering or restoring one.
function enterView(id, previous) {
  if (!previous || RM.matches) return;
  const dy = order.indexOf(id) > order.indexOf(previous) ? 4 : -4;
  for (const node of [$("#" + id), $("#ptitle"), $("#count")]) {
    const a = animate(
      node,
      [{ translate: "0 " + dy + "px" }, { translate: "0 0" }],
      "--release-time",
    );
    if (a) pageMoves.push(a);
  }
}

function handleNavigation(t, a) {
  if (t.id === "menu" || t.id === "menu2") return openSettings();
  {
    const NAV = {
      "v-home": "home",
      "v-diary": "diary",
      "v-watched": "watched",
      "v-watch": "watch",
      "v-discover": "discover",
      "v-lists": "lists",
      "v-stats": "stats",
    };
    if (NAV[t.id]) {
      if (NAV[t.id] === ui.view) {
        if (ui.view === "lists" && viewState.smartDetail) return closeSmartDetail();
        return;
      }
      if (ui.view === "diary") diaryNav.scroll = pageScrollY();
      else if (ui.view === "watch") watchNav.scroll = pageScrollY();
      else if (ui.view === "watched") watchedNav.scroll = pageScrollY();
      ui.view = NAV[t.id];
      render();
      scrollPage(
        ui.view === "diary" ? diaryNav.scroll : ui.view === "watch" ? watchNav.scroll : ui.view === "watched" ? watchedNav.scroll : 0,
      );
      return;
    }
  }
  return false;
}

export { handleNavigation, render };
