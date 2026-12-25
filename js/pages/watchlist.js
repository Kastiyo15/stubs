import { locationText } from "../core/title-location.js";
import { reflow } from "../core/reflow.js";
import { cardAttr, cardImage } from "../components/artwork.js";
import { cardPage, diaryArt, watchLayout } from "../components/pagination.js";
import { qaBtn } from "../components/quick-actions.js";
import { createFilterPanel, matchesExtra, titleScore } from "../components/filter-panel.js";
import { compareTitles } from "../core/title-sort.js";
import { TITLE_FILTERS } from "../core/title-filters.js";
import { $, esc } from "../core/dom.js";
import { wlAll } from "../core/library.js";
import { ui } from "../core/state.js";
import { makeSearch } from "../features/search.js";
import { paintSug } from "../features/suggestions.js";
import { observeScores, tileScore } from "../services/scores.js";
import { rememberFilters } from "../core/filter-memory.js";

/* ---------- watchlist ---------- */
function resetWatchFilters() {
  Object.assign(ui, { wkind: "all", wgenre: "", wextra: {} });
  renderWatchList();
}

const watchPanel = createFilterPanel({
  ids: { toggle: "#wf-toggle", panel: "#wf-panel", box: "#wextra-filters", chips: "#watch-active", clear: "#wf-clear", badge: "#wf-num" },
  keys: TITLE_FILTERS,
  rows: wlAll,
  values: () => ui.wextra,
  apply: (next) => {
    ui.wextra = next;
    renderWatchList();
  },
  reset: resetWatchFilters,
  extra: () => (ui.wgenre ? [["wgenre", ui.wgenre]] : []),
  clearExtra: () => {
    ui.wgenre = "";
    renderWatchList();
  },
});

function wlView() {
  let w = wlAll();
  const q = ui.wq.trim().toLowerCase();
  if (ui.wkind !== "all") w = w.filter((e) => e.kind === ui.wkind);
  if (ui.wgenre) w = w.filter(e => e.genres.includes(ui.wgenre));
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
    pool = wlAll(),
    total = pool.length;
  const genres = [...new Set(pool.flatMap(e => e.genres))].sort((a,b) => a.localeCompare(b));
  if (!genres.includes(ui.wgenre)) ui.wgenre = "";
  $("#wgenre").innerHTML = '<option value="">All genres</option>' + genres.map(g => '<option value="' + esc(g) + '">' + esc(g) + '</option>').join("");
  $("#wgenre").value = ui.wgenre;
  const w = wlView();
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
      return (
        '<div class="card wl"><button class="cmain" style="--card-fy:' +
        Number(e.focus ?? 25) +
        '%" data-id="' +
        esc(e.id) +
        '"><div class="cimg"' +
        (diaryArt ? ' data-art="' + esc(cardImage(e)) + '"' : cardAttr(e)) +
        ">" +
        added +
        tileScore(e) +
        '</div><div class="cbody"><div class="t"><span class="title">' +
        esc(e.title) +
        "</span></div>" +
        '<div class="wl-meta"><span class="kind ' +
        e.kind +
        '">' +
        (e.kind === "tv" ? "TV" : "Film") +
        "</span>" +
        (e.year ? " · " + e.year : "") +
        (locationText(e, true) ? '<span class="wl-location" title="' + esc(locationText(e)) + '"> · ' + esc(locationText(e, true)) + "</span>" : "") +
        "</div>" +
        (e.note ? '<p class="rev">' + esc(e.note) + "</p>" : "") +
        (e.genres.length
          ? '<div class="tags">' +
            e.genres
              .slice(0, 3)
              .map((g) => '<span class="tag">' + esc(g) + "</span>")
              .join("") +
            "</div>"
          : "") +
        '</div></button><button type="button" class="btn pri sm wl-act" data-act="login" data-id="' +
        esc(e.id) +
        '" aria-label="Log title · ' +
        esc(e.title) +
        '">Log title</button>' +
        qaBtn(e) +
        "</div>"
      );
    })
    .join("");
  observeScores();
  if (diaryArt)
    el.querySelectorAll(".cimg[data-art]").forEach((node) => {
      if (node.dataset.art) diaryArt.observe(node);
    });
}

export { renderWatch, renderWatchList, resetWatchFilters, watchPanel, wlView };
