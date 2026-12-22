import { renderFilters } from "../components/filters.js";
import { diaryNav, watchLayout, watchNav } from "../components/pagination.js";
import { $, RM } from "./dom.js";
import { all, uniq, wlAll } from "./library.js";
import { appState, ui, viewState } from "./state.js";
import { renderDiary } from "../pages/diary.js";
import { renderDiscover } from "../pages/discover.js";
import { renderHome } from "../pages/home.js";
import { renderLists } from "../pages/lists.js";
import { openSettings, settingsHtml, paintFoot } from "../pages/settings.js";
import { renderStats } from "../pages/stats.js";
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
        String(b.dataset.layout === (b.closest("#watch") ? watchLayout() : ui.layout)),
      ),
    );
}

/* ---------- render ---------- */
function render() {
  const n = uniq(all()).length;
  applyLayout();
  const wn = wlAll().length,
    ln = appState.store.lists.length,
    v = ui.view;
  $("#ptitle").textContent = {
    home: "Home",
    diary: "Your diary",
    watch: "Watchlist",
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
        : v === "watch"
          ? wn + (wn === 1 ? " title to watch" : " titles to watch")
          : v === "lists"
            ? ln + (ln === 1 ? " list" : " lists")
            : v === "home"
              ? ""
              : n + (n === 1 ? " title logged" : " titles logged");
  for (const k of ["home", "diary", "watch", "discover", "lists", "stats"]) {
    $("#v-" + k).setAttribute("aria-pressed", String(v === k));
  }
  for (const k of ["home", "diary", "watch", "discover", "lists", "stats", "settings"])
    $("#" + k).hidden = v !== k;
  $("#menu").setAttribute("aria-pressed", String(v === "settings"));
  $("#menu2").setAttribute("aria-pressed", String(v === "settings"));
  $("#fab").hidden = v === "settings";
  $("#fab").textContent =
    v === "watch" ? "+ Add a title" : v === "lists" ? "+ New list" : "+ Log a title";

  if (v === "settings") {
    if (!viewState.settingsBuilt) {
      $("#settings").innerHTML = settingsHtml();
      viewState.settingsBuilt = true;
    }
  } else viewState.settingsBuilt = false;
  if (v === "diary") {
    renderFilters();
    renderDiary();
  } else if (v === "watch") renderWatch();
  else if (v === "discover") renderDiscover();
  else if (v === "home") renderHome();
  else if (v === "lists") renderLists();
  else if (v === "stats") renderStats();
  paintFoot();
  if (v !== lastView) {
    lastView = v;
    enterView($("#" + v));
  }
}

let lastView = null;

function enterView(sec) {
  if (!sec || RM.matches) return;
  let i = 0;
  sec.querySelectorAll(".card,.panel,.nums,.empty,.fbar").forEach((el) => {
    if (i < 12) el.style.setProperty("--i", i++);
  });
  sec.classList.remove("vin");
  void sec.offsetWidth;
  sec.classList.add("vin");
  clearTimeout(enterView.t);
  enterView.t = setTimeout(() => sec.classList.remove("vin"), 700);
}

function handleNavigation(t, a) {
  if (t.id === "menu" || t.id === "menu2") return openSettings();
  {
    const NAV = {
      "v-home": "home",
      "v-diary": "diary",
      "v-watch": "watch",
      "v-discover": "discover",
      "v-lists": "lists",
      "v-stats": "stats",
    };
    if (NAV[t.id]) {
      if (ui.view === "diary") diaryNav.scroll = window.scrollY;
      else if (ui.view === "watch") watchNav.scroll = window.scrollY;
      ui.view = NAV[t.id];
      render();
      window.scrollTo(
        0,
        ui.view === "diary" ? diaryNav.scroll : ui.view === "watch" ? watchNav.scroll : 0,
      );
      return;
    }
  }
  return false;
}

export { handleNavigation, render };
