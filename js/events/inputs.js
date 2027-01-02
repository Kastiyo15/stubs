import { renderFilters } from "../components/filters.js";
import { whenTypingStops } from "../components/typing.js";
import { writePreferenceRaw } from "../core/preference-store.js";
import { schedule } from "../services/sync.js";
import { updateCollectionFilmSort } from "../features/collection-panel.js";
import { updateCollectionOverview } from "../pages/collections.js";
import { goDiaryPage, pageSizes, watchLayout, watchSizes } from "../components/pagination.js";
import { $ } from "../core/dom.js";
import { cleanName } from "../core/format.js";
import { normList, handpickedLists } from "../core/lists.js";
import { remember } from "../core/preferences.js";
import { editor, ui, viewState } from "../core/state.js";
import { okRating } from "../core/validation.js";
import { changeEpisodeDate, epsCommit, epsT, paintEps } from "../features/episodes.js";
import { doImport } from "../features/import-export.js";
import { paintAddArea, paintListBody } from "../features/list-editor.js";
import { paintAddResults, tmdbAddSearch } from "../features/list-search.js";
import { commitInput } from "../features/review-editor.js";
import { sugRead } from "../features/suggestions.js";
import { doSearch } from "../features/title-search.js";
import { renderDiary } from "../pages/diary.js";
import { setListPageSize, smartPanel, updateSmartDetail } from "../pages/smart-list-detail.js";
import { renderLists } from "../pages/lists.js";
import { markSettingsDirty, saveHome, saveRegion } from "../pages/settings.js";
import { initWatched } from "../pages/watched.js";
import { renderWatch, renderWatchList, watchPanel } from "../pages/watchlist.js";
import { saveList } from "../services/writes.js";
import { canLookUp } from "../services/film-access.js";

function initInputs() {
  // View menus (columns, page size, library) close on an outside click or Escape.
  document.addEventListener("click", (ev) => {
    for (const menu of document.querySelectorAll("details.tb-more[open]"))
      if (!menu.contains(ev.target)) menu.open = false;
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    for (const menu of document.querySelectorAll("details.tb-more[open]")) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });

  watchPanel.init();
  initWatched();
  smartPanel.init();
  document.addEventListener("change", (ev) => {
    const dd = ev.target.dataset || {};
    if (ev.target.id === "collection-film-sort") return updateCollectionFilmSort(ev.target.value);
    if (dd.spoiler) {
      if (!writePreferenceRaw(dd.spoiler, ev.target.checked ? "1" : "0")) ev.target.checked = !ev.target.checked;
      return schedule();
    }
    if (ev.target.id === "c-home") {
      if (!saveHome(ev.target.checked)) ev.target.checked = !ev.target.checked;
      return;
    }
    if (ev.target.id === "c-region") return saveRegion(ev.target);
    if (ev.target.id === "l-sort" && viewState.list) {
      viewState.list.sort = ev.target.value;
      return paintListBody();
    }
    if (ev.target.id && ev.target.id.indexOf("sg-") === 0) {
      return sugRead();
    }
    if (dd.lf && viewState.list) {
      const l = handpickedLists().find((x) => x.id === viewState.list.id);
      if (!l) return;
      if (dd.lf === "name") l.name = ev.target.value;
      else l.desc = ev.target.value;
      const n = normList(l);
      if (saveList(n)) ev.target.value = dd.lf === "name" ? n.name : n.desc;
      return;
    }
    if (epsT && dd.epdate !== undefined) return changeEpisodeDate(+dd.epdate, ev.target.value);
    if (epsT && (dd.eprate || dd.sr || dd.srev !== undefined)) {
      if (dd.eprate) {
        const v = okRating(ev.target.value);
        if (v) epsT.epr[dd.eprate] = v;
        else delete epsT.epr[dd.eprate];
        epsCommit();
        return paintEps();
      }
      if (dd.sr) {
        const v = okRating(ev.target.value);
        if (v) epsT.sr[dd.sr] = v;
        else delete epsT.sr[dd.sr];
        return epsCommit();
      }
      const v = ev.target.value.trim().slice(0, 2000);
      if (v) epsT.srev[dd.srev] = v;
      else delete epsT.srev[dd.srev];
      return epsCommit();
    }
    if (ev.target.id === "imp") {
      doImport(ev.target.files && ev.target.files[0]);
      ev.target.value = "";
      return;
    }
    if (editor.draft && ev.target.dataset && ev.target.dataset.tin) commitInput(ev.target);
  });

  // The words apply at once, so leaving the page mid-word still keeps them.
  $("#q").addEventListener("input", (ev) => { ui.q = ev.target.value; });
  whenTypingStops($("#q"), () => { if (ui.view === "diary") renderDiary(); });

  for (const id of ["fy", "fm", "diaryLog"])
    $("#" + id).addEventListener("change", (ev) => {
      if (["month", "day"].includes(ui.facet?.f)) ui.facet = null;
      ui[id] = ev.target.value;
      if (id === "diaryLog") renderFilters();
      ui.cm = ui.cd = "";
      renderDiary();
    });

  $("#watch-quick").onclick = (ev) => {
    const b = ev.target.closest("[data-wkind]");
    if (!b) return;
    ui.wkind = b.dataset.wkind;
    renderWatchList();
  };

  $("#smart-genre").onchange = (ev) => updateSmartDetail({ genre: ev.target.value });
  $("#smart-size").onchange = (ev) => setListPageSize(+ev.target.value);
  $("#smart-pages").onchange = (ev) => {
    updateSmartDetail({ page: +ev.target.value });
    $("#smart-result-count").focus({ preventScroll: true });
    $("#smart-result-count").scrollIntoView({ block: "start" });
  };

  $("#watch-pages").onchange = (ev) => goDiaryPage(+ev.target.value);

  $("#diary-pages").addEventListener("change", (ev) => goDiaryPage(+ev.target.value));

  for (const id of ["watch-size", "diary-size"])
    $("#" + id).addEventListener("change", (ev) => {
      const size = +ev.target.value,
        layout = id === "watch-size" ? watchLayout() : ui.layout;
      const watch = id === "watch-size";
      (watch ? watchSizes : pageSizes)[layout] = size;
      try {
        writePreferenceRaw((watch ? "watchSize:" : "pageSize:") + layout,size);
      } catch {}
      if (id === "watch-size") renderWatchList();
      else renderDiary();
    });

  $("#fr").addEventListener("change", (ev) => {
    ui.fr = ev.target.value;
    renderDiary();
  });

  $("#sort").addEventListener("change", (ev) => {
    ui.sort = ev.target.value;
    remember("sort");
    renderDiary();
  });

  $("#wq").addEventListener("input", (ev) => { ui.wq = ev.target.value; });
  whenTypingStops($("#wq"), () => { if (ui.view === "watch") renderWatch(); });

  $("#wsort").addEventListener("change", (ev) => {
    ui.wsort = ev.target.value;
    remember("wsort");
    renderWatch();
  });

  $("#smart-q").addEventListener("input", (ev) => { if (viewState.smartDetail) viewState.smartDetail.query = ev.target.value; });
  whenTypingStops($("#smart-q"), (query) => { if (viewState.smartDetail) updateSmartDetail({ query }); });
  $("#smart-kind").addEventListener("change", (ev) => updateSmartDetail({ kind: ev.target.value }));
  $("#smart-sort").addEventListener("change", (ev) => updateSmartDetail({ sort: ev.target.value }));

  $("#collections-query").addEventListener("input", ev => updateCollectionOverview({ query: ev.target.value }));
  $("#collectionSort").addEventListener("change", ev => updateCollectionOverview({ sort: ev.target.value }));

  $("#lsq").addEventListener("input", (ev) => { ui.lq = ev.target.value; });
  whenTypingStops($("#lsq"), () => { if (ui.view === "lists" && !viewState.smartDetail) renderLists(); });

  $("#franchiseSort").addEventListener("change", (ev) => {
    ui.franchiseSort = ev.target.value;
    remember("franchiseSort");
    renderLists();
  });

  $("#lsort").addEventListener("change", (ev) => {
    ui.lsort = ev.target.value;
    remember("lsort");
    renderLists();
  });

  document.addEventListener("input", (ev) => {
    if (ev.target.matches?.("#c-repo,#c-path,#c-token,#c-tmdb,#c-omdb")) {
      markSettingsDirty();
      return;
    }
    if (ev.target.id === "l-q" && viewState.list) {
      clearTimeout(viewState.listTimer);
      viewState.listQuery = ev.target.value;
      if (viewState.list.src) {
        viewState.list.src = "";
        paintAddArea();
      }
      paintAddResults(viewState.listQuery);
      const q = viewState.listQuery;
      viewState.listTimer = setTimeout(() => tmdbAddSearch(q), 450);
      return;
    }
    if (ev.target.id !== "f-title" || !editor.draft || editor.sheetKind !== "entry") return;
    clearTimeout(editor.searchTimer);
    if (cleanName(ev.target.value).length < 2 || !canLookUp()) return;
    editor.searchTimer = setTimeout(doSearch, 500);
  });
}

export { initInputs };
