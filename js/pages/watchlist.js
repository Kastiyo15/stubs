import { reflow } from "../core/reflow.js";
import { libraryCard } from "../components/title-card.js";
import { cardPage, diaryArt, watchLayout } from "../components/pagination.js";
import { createFilterPanel, matchesExtra, titleScore } from "../components/filter-panel.js";
import { compareTitles } from "../core/title-sort.js";
import { TITLE_FILTERS } from "../core/title-filters.js";
import { $, esc } from "../core/dom.js";
import { savedRows } from "../core/library.js";
import { ui } from "../core/state.js";
import { makeSearch } from "../features/search.js";
import { paintSug } from "../features/suggestions.js";
import { paintUpNext } from "../features/up-next.js";
import { observeScores } from "../services/scores.js";
import { rememberFilters } from "../core/filter-memory.js";

/* ---------- watchlist ---------- */
function resetWatchFilters() {
  Object.assign(ui, { wkind: "all", wgenre: "", wextra: {} });
  renderWatchList();
}

const watchPanel = createFilterPanel({
  ids: { toggle: "#wf-toggle", panel: "#wf-panel", box: "#wextra-filters", chips: "#watch-active", clear: "#wf-clear", badge: "#wf-num" },
  keys: ["genres","cast","directors","tags","prio", ...TITLE_FILTERS],
  searchableKeys:["cast","directors"],
  rows: savedRows,
  values: () => ui.wextra,
  apply: (next) => {
    ui.wextra = next;
    renderWatchList();
  },
  reset: resetWatchFilters,
});

function wlView() {
  let w = savedRows();
  const q = ui.wq.trim().toLowerCase();
  if (ui.wkind !== "all") w = w.filter((e) => e.kind === ui.wkind);
  if (q) w = w.filter(makeSearch(q));
  if (Object.keys(ui.wextra).length) w = w.filter((e) => matchesExtra(e, ui.wextra));
  const order = compareTitles(ui.wsort, titleScore);
  w.sort((a, b) => order(a, b) || a.title.localeCompare(b.title));
  return w;
}

function renderWatch(switching = false) {
  renderWatchList(switching);
  paintSug();
}

function renderWatchList(switching = false) {
  if (switching === true) return drawBody();
  return reflow("wlist", drawBody);
}

function drawBody() {
  const el = $("#wlist"),
    pool = savedRows(),
    total = pool.length;
  // Genre now lives with the other title filters; carry over a genre saved by an earlier version.
  if (ui.wgenre) {
    ui.wextra = { ...ui.wextra, genres: ui.wgenre };
    ui.wgenre = "";
  }
  // Queued titles have their own row above, but searching still finds them.
  const queued = new Set(paintUpNext(pool).map((e) => e.id));
  const plain = !ui.wq.trim() && ui.wkind === "all" && !Object.keys(ui.wextra).length;
  const found = wlView(), w = plain ? found.filter((e) => !queued.has(e.id)) : found;
  watchPanel.draw();
  rememberFilters();
  $("#watch-quick").querySelectorAll("[data-wkind]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.wkind === ui.wkind)));
  $("#watch-cols").hidden = watchLayout() !== "grid" || !w.length;
  $("#watch-size").hidden = !w.length;
  const visible = cardPage(w, true);
  $("#watch-range").hidden = false;
  if (diaryArt) diaryArt.disconnect();
  $("#wsort").value = ui.wsort;
  if (!total) {
    el.innerHTML =
      '<div class="empty"><h2>Nothing on your watchlist</h2><p>Add films and shows you want to see. Tap “Log title” when you’ve watched one.</p><button class="btn pri" data-act="new">Add a title</button></div>';
    return;
  }
  if (!w.length && plain) {
    el.innerHTML = '<p class="hint">Everything on your watchlist is in Up next.</p>';
    return;
  }
  if (!w.length) {
    el.innerHTML =
      '<div class="empty"><h2>No matches</h2><p>Try a different search or filter.</p><button class="btn" data-act="watch-clear">Clear filters</button></div>';
    return;
  }
  el.innerHTML = visible
    .map((e) => {
      const date = new Date(e.added);
      const added =
        e.added && Number.isFinite(date.getTime())
          ? '<span class="cdate" title="Date added"><span class="sr">Added </span>' +
            esc(date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })) +
            "</span>"
          : "";
      return libraryCard(e,{mode:"watch",layout:watchLayout(),lazyBackground:!!diaryArt,dateBadge:added});
    })
    .join("");
  observeScores();
  if (diaryArt)
    el.querySelectorAll(".cimg[data-art]").forEach((node) => {
      if (node.dataset.art) diaryArt.observe(node);
    });
}

export { renderWatch, renderWatchList, resetWatchFilters, watchPanel, wlView };
