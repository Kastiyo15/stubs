import { reflow } from "./reflow.js";
import { animate } from "./motion.js";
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
  const id = { diary: "list", watch: "wlist", lists: "llist" }[ui.view];
  if (id && ui.view === lastView) return reflow(id, paint);
  return paint();
}

function paint() {
  const previous = lastView;
  if (previous !== ui.view) leaveView(previous);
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
    enterView(v, previous);
  }
}

let lastView = null;

const order = ["home", "diary", "watch", "discover", "lists", "stats", "settings"];
let pageMoves = [];
let clearPrevious;
function leaveView(id) {
  pageMoves.forEach((a) => a.cancel());
  pageMoves = [];
  clearPrevious?.();
  if (!id || RM.matches) return;
  const section = $("#" + id);
  const r = section.getBoundingClientRect();
  section.inert = true;
  section.classList.add("leaving-page");
  section.style.setProperty("--old-top", r.top + "px");
  section.style.setProperty("--old-left", r.left + "px");
  section.style.setProperty("--old-width", r.width + "px");
  const clean = () => {
    if (clearPrevious !== clean) return;
    section.classList.remove("leaving-page");
    section.inert = false;
    clearPrevious = null;
  };
  clearPrevious = clean;
  const a = animate(section, [{ opacity: 1 }, { opacity: 0 }], "--release-time");
  if (a) a.finished.then(clean, clean);
  else clean();
}

function enterView(id, previous) {
  if (RM.matches) return;
  const section = $("#" + id);
  const dy = order.indexOf(id) > order.indexOf(previous) ? 8 : -8;
  function enter(node, distance, delay = 0) {
    const a = animate(
      node,
      [
        { opacity: 0, translate: "0 " + distance + "px" },
        { opacity: 1, translate: "0 0" },
      ],
      "--page-time",
    );
    if (!a) return;
    a.effect.updateTiming({ delay, fill: "backwards" });
    pageMoves.push(a);
  }
  enter(section, dy);
  enter($("#ptitle"), dy);
  enter($("#count"), dy, 40);
  // Navigation restores scroll synchronously after render.
  requestAnimationFrame(() => {
    if (ui.view !== id || RM.matches) return;
    let i = 0;
    for (const node of section.querySelectorAll(".card,.disc-card,.nums,.panel:not(:has(.card))")) {
      const r = node.getBoundingClientRect();
      if (r.width && r.bottom > 0 && r.top < innerHeight && r.left < innerWidth && r.right > 0)
        enter(node, Math.sign(dy) * 6, Math.min(150, 20 * i++));
      if (i >= 32) break;
    }
  });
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
