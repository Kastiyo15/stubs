import { diaryRows } from "./episode-diary.js";
import { plural } from "./format.js";
import { friendHash, parseRoute, profileHash, routeHash, summaryHash } from "./routes.js";
import { pageTitle, updateSections } from "../components/mobile-navigation.js";
import { pressSection, reopen, sectionOf } from "./sections.js";
import { toast } from "../components/toast.js";
import { pageScrollY, scrollPage } from "./page-scroll.js";
import { reflow } from "./reflow.js";
import { doLater, dropLater } from "./later.js";
import { animate } from "./motion.js";
import { renderFilters } from "../components/filters.js";
import { diaryNav, watchLayout, watchNav } from "../components/pagination.js";
import { $, RM } from "./dom.js";
import { diaryEntries, savedRows, uniq, watchedRows, watchedTitles } from "./library.js";
import { appState, editor, ui, viewState } from "./state.js";
import { showHero } from "../components/page-hero.js";
import { closeSheet, requestClose, trailBack } from "../components/sheets.js";
import { ask, asking, stopAsking } from "../components/confirm-panel.js";
import { trail } from "../components/dialog.js";
import { closeEps } from "../features/episodes.js";
import { renderDiary } from "../pages/diary.js";
import { closeDiscoverAutocomplete, renderDiscover } from "../pages/discover.js";
import { renderHome } from "../pages/home.js";
import { rememberHomeRows } from "../components/home-scroll.js";
import { closeSmartDetail, openSmartDetail, openCustomDetail, openFranchiseDetail } from "../pages/smart-list-detail.js";
import { renderLists } from "../pages/lists.js";
import { refreshTitleFranchises } from "../features/franchise-integrations.js";
import { refreshTitleCollection } from "../features/collection-integrations.js";
import { refreshCollectionPanel } from "../features/collection-panel.js";
import { openSettings, settingsHtml, paintFoot } from "../pages/settings.js";
import { friendsSummary, keepFriendLink, leaveFriendLink, renderFriends } from "../pages/friends.js";
import { renderProfile } from "../pages/profile.js";
import { renderReleases } from "../pages/releases.js";
import { renderTags } from "../pages/tags.js";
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
// Redraws the page a moment after a small change, once the button itself has
// answered. Several quick taps share one redraw, and any other redraw replaces it.
function renderSoon(after, wait = 300) {
  doLater(() => { render(); after?.(); }, wait);
}
function render() {
  dropLater();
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
  if (ui.view !== "friends") { viewState.friendPage = null; $("#friends-find").hidden = true; }
  if (ui.view !== "profile") viewState.profilePage = "";
  if (ui.view !== "stats") viewState.summary = null;
  if (ui.view !== "friends" && ui.view !== "profile" && !viewState.summary) showHero(false);
  const switching = previous !== ui.view;
  if (switching && previous === "discover") closeDiscoverAutocomplete();
  if (switching && previous === "home") rememberHomeRows($("#home"));
  if (switching) document.documentElement.classList.remove("tb-sheet");
  if (switching) {
    pageMoves.forEach((a) => a.cancel());
    pageMoves.length = 0;
  }
  const library = watchedRows(), diary = diaryEntries(library), displayDiary = ui.view === "diary" ? diaryRows() : diary, n = uniq(displayDiary, "rated", library).length;
  applyLayout();
  const wn = savedRows().length,
    ln = appState.store.lists.length,
    v = ui.view;
  $("#ptitle").textContent = pageTitle(v);
  $("#count").textContent =
    v === "settings"
      ? "Preferences, connections and your data"
      : v === "friends" ? friendsSummary()
      : v === "profile" ? "Your name, top picks and who can see what"
      : v === "discover"
        ? "Films and TV tailored to your diary"
        : v === "watched"
          ? watchedTitles(library).length + " titles watched"
          : v === "watch"
          ? plural(wn, "title to watch", "titles to watch")
          : v === "lists"
            ? plural(ln, "list")
            : v === "home"
              ? ""
              : plural(n, "title logged", "titles logged") +
                " · " + plural(displayDiary.length, "viewing");
  if (v === "stats") $("#count").textContent = watchedTitles(library).length + " titles watched · " + diary.length + " logs";
  for (const k of ["home", "diary", "watched", "watch", "discover", "calendar", "lists", "stats", "friends", "profile"]) {
    $("#v-" + k).setAttribute("aria-pressed", String(v === k));
  }
  for (const k of ["home", "diary", "watched", "watch", "discover", "calendar", "lists", "stats", "friends", "profile", "tags", "settings"])
    $("#" + k).hidden = v !== k;
  $("#menu").setAttribute("aria-pressed", String(v === "settings"));
  for (const b of document.querySelectorAll(".nav [aria-pressed]")) {
    if (b.getAttribute("aria-pressed") === "true") b.setAttribute("aria-current","page");
    else b.removeAttribute("aria-current");
  }
  updateSections(v);
  // Where the library is saved says nothing about these pages.
  $("#foot").hidden = v === "friends" || v === "profile";
  $("#menu2").setAttribute("aria-pressed", String(v === "settings"));
  $("#fab").hidden = v === "settings" || v === "friends" || v === "profile" || v === "calendar" || v === "tags";
  $("#fab").textContent =
    v === "watched" ? "+ Add watched title" : v === "watch" ? "+ Add a title" : v === "lists" ? "+ New list" : "+ Log a title";
  // On phones the + at the bottom does this, except for making a list.
  $("#fab").toggleAttribute("data-add", v !== "lists");
  document.documentElement.dataset.view = v;

  if (v === "settings") {
    if (!viewState.settingsBuilt) {
      $("#settings").innerHTML = settingsHtml();
      viewState.settingsBuilt = true;
    }
  } else {
    // Login and key boxes left in a hidden page can be filled in by the browser.
    viewState.settingsBuilt = false;
    $("#settings").replaceChildren();
  }
  if (v === "diary") {
    renderFilters();
    renderDiary(switching);
  } else if (v === "watched") renderWatched(switching);
  else if (v === "watch") renderWatch(switching);
  else if (v === "discover") renderDiscover(switching);
  else if (v === "home") renderHome(switching);
  else if (v === "calendar") renderReleases(switching);
  else if (v === "lists") renderLists(switching);
  else if (v === "stats") renderStats(switching);
  else if (v === "friends") renderFriends(switching);
  else if (v === "profile") renderProfile(switching);
  else if (v === "tags") renderTags(switching);
  paintFoot();
  refreshCollectionPanel();
  refreshTitleCollection();
  refreshTitleFranchises();
  if (originCollection && !editor.lastFocus?.isConnected) editor.lastFocus = $("#" + v + ' [data-open-collection="' + originCollection + '"]') || [$("#v-" + v), $("#p-" + sectionOf(v).id)].find((b) => b?.getClientRects().length) || $("#menu");
  if (v !== lastView) {
    lastView = v;
    enterView(v, previous);
  }
  recordRoute();
}

let lastView = null, routing = false, committedHash = "";
const currentHash = () => ui.view === "friends" ? friendHash(viewState.friendPage) : ui.view === "profile" ? profileHash(viewState.profilePage) : ui.view === "stats" ? summaryHash(viewState.summary) : routeHash(ui.view,viewState.smartDetail);
// Where each page inside Friends was scrolled to, for going back to it.
const friendScroll = new Map();
function recordRoute() {
  const hash = currentHash();
  if (routing) return;
  if (committedHash !== hash) leaveFriendLink(committedHash);
  if (location.hash !== hash) {
    try { history[committedHash ? "pushState" : "replaceState"](null,"",hash); } catch {}
  }
  committedHash = hash;
}
function rememberScroll() {
  if (ui.view === "diary") diaryNav.scroll = pageScrollY();
  else if (ui.view === "watch") watchNav.scroll = pageScrollY();
  else if (ui.view === "watched") watchedNav.scroll = pageScrollY();
  else if (ui.view === "friends") friendScroll.set(currentHash(), pageScrollY());
}
function restoreScroll() {
  scrollPage(ui.view === "diary" ? diaryNav.scroll : ui.view === "watch" ? watchNav.scroll : ui.view === "watched" ? watchedNav.scroll : ui.view === "friends" ? friendScroll.get(currentHash()) || 0 : 0);
}
function closeTop() {
  if (asking()) return stopAsking();
  const tools = $("#tools"), panel = document.querySelector(".tb-panel:modal");
  // The same as its Close button, which some windows use to save first.
  if (tools.open) return tools.querySelector("[data-exit]").click();
  if (panel) return panel.querySelector("[data-close-panel]").click();
  if (editor.epsOpen) return closeEps();
  if (trail.length) return trailBack();
  requestClose();
}
function leaveSettings(go) {
  void ask("Leave without saving?", "Your changes to keys and connections haven’t been saved.", "Leave", { cancel: "Stay" }).then((yes) => {
    if (!yes) return;
    viewState.settingsDirty = false;
    go();
  });
}
function applyLocation(initial = false) {
  if (!initial && location.hash === committedHash) return;
  // Going back closes what is open over the page first. Unsaved entries still ask.
  if (!initial && (asking() || editor.sheetKind || editor.epsOpen || $("#tools").open || document.querySelector(".tb-panel:modal"))) {
    try { history.pushState(null,"",committedHash); } catch {}
    return closeTop();
  }
  if (!initial && ui.view==="settings" && viewState.settingsDirty) {
    const to = location.hash;
    try { history.pushState(null,"",committedHash); } catch {}
    return leaveSettings(() => { location.hash = to; });
  }
  const route = parseRoute(location.hash);
  const missing = !!location.hash && !route;
  if (!initial) { rememberScroll(); leaveFriendLink(committedHash); }
  routing = true;
  try {
    if (route) ui.view = route.view;
    else if (!initial) ui.view = appState.config.home ? "home" : "diary";
    if (viewState.smartDetail) viewState.smartDetail = null;
    viewState.summary = route?.summary || null;
    viewState.profilePage = route?.profile || "";
    viewState.friendPage = route?.page || (route?.person ? {kind:route.list ? "list" : "person", id:route.person, list:route.list} : null);
    if (route?.id) {
      const open = ({smart:openSmartDetail,custom:openCustomDetail,franchise:openFranchiseDetail})[route.type];
      if (!open(route.id)) { render(); if (!initial || appState.store.lists.length) toast("That list isn't available on this device."); }
    } else render();
    if (!initial && !route?.id) restoreScroll();
    if (missing) toast("Page not found. Opened your default page.");
  } finally { routing = false; }
  committedHash = currentHash();
  if (location.hash !== committedHash) {
    try { history.replaceState(null,"",committedHash); } catch {}
  }
  keepFriendLink();
}
// Opens a page inside Friends from anywhere, closing whatever is over the page.
function goFriends(page = null) {
  if (editor.sheetKind) closeSheet();
  if ($("#tools").open) $("#tools").close();
  rememberScroll();
  ui.view = "friends";
  viewState.friendPage = page;
  render();
  scrollPage(0);
}
// The same for a tab or page inside your own profile.
function goProfile(page = "") {
  if (editor.sheetKind) closeSheet();
  if ($("#tools").open) $("#tools").close();
  rememberScroll();
  ui.view = "profile";
  viewState.profilePage = page;
  render();
  scrollPage(0);
}
function initNavigation() {
  try { history.scrollRestoration = "manual"; } catch {}
  window.addEventListener("popstate",()=>applyLocation());
  window.addEventListener("hashchange",()=>applyLocation());
  applyLocation(true);
}


const order = ["home", "diary", "watched", "watch", "discover", "calendar", "lists", "stats", "friends", "profile", "settings", "tags"];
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

// Opens a page from the menu, the phone's buttons or its tabs. Pressing the page you
// are on leaves whatever is open inside it.
function goView(view) {
  if (ui.view === "settings" && viewState.settingsDirty) return leaveSettings(() => goView(view));
  if (view === ui.view) {
    if (view === "lists" && viewState.smartDetail) return closeSmartDetail();
    if (view === "friends" && viewState.friendPage) return goFriends();
    if (view === "profile" && viewState.profilePage) return goProfile();
    if (view === "stats" && viewState.summary) location.hash = summaryHash(null);
    return;
  }
  rememberScroll();
  ui.view = view;
  render();
  restoreScroll();
}
function handleNavigation(t, a) {
  const { phoneSection, phonePage } = t.dataset;
  if (phoneSection) {
    const inside = !!(viewState.smartDetail || viewState.friendPage || viewState.profilePage || viewState.summary);
    const to = pressSection(phoneSection, ui.view, { inside, scrolled: pageScrollY() > 40 });
    return to === "top" ? scrollPage(0, !RM.matches) : goView(to);
  }
  if (phonePage) return goView(phonePage);
  if (t.id === "settings-back") return goView(reopen("profile"));
  if (t.id === "menu" || t.id === "menu2") return openSettings();
  {
    const NAV = {
      "v-home": "home",
      "v-diary": "diary",
      "v-watched": "watched",
      "v-watch": "watch",
      "v-discover": "discover",
      "v-calendar": "calendar",
      "v-lists": "lists",
      "v-stats": "stats",
      "v-friends": "friends",
      "v-profile": "profile",
    };
    if (NAV[t.id]) return goView(NAV[t.id]);
  }
  return false;
}

export { goFriends, goProfile, handleNavigation, initNavigation, render, renderSoon };
