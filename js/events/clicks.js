import { openEpisodeDay } from "../features/episode-log.js";
import { recentTitles } from "../core/episode-diary.js";
import { repairCompletedSeasons } from "../features/completed-season-repair-panel.js";
import { openLibrary, showAccount } from "../pages/cloud-account.js";
import { showPrivacy } from "../features/privacy.js";
import { showReport } from "../features/report.js";
import { skipWelcome } from "../features/welcome.js";
import { watchedNav } from "../pages/watched.js";
import { repairImported, reviewUnlinked } from "../features/import-repair.js";
import { handleFranchiseIntegration } from "../features/franchise-integrations.js";
import { newFranchise } from "../pages/franchises.js";
import { handleCollectionIntegration } from "../features/collection-integrations.js";
import { handleCollectionPanel } from "../features/collection-panel.js";
import { handleCollectionOverview, renderCollectionOverview } from "../pages/collections.js";
import { checkCollections, collectionScanBusy } from "../features/collection-backfill.js";
import { browseRows, tool } from "../components/dialog.js";
import { gotoFacet, renderFilters } from "../components/filters.js";
import { diaryNav, goDiaryPage, watchNav } from "../components/pagination.js";
import { closeQM, openQM, qAction, qm } from "../components/quick-actions.js";
import {
  clearNotice,
  closeSheet,
  closeEntryOrReturn,
  requestClose,
  saveTrail,
  showNotice,
  trailBack,
} from "../components/sheets.js";
import { toast } from "../components/toast.js";
import { $ } from "../core/dom.js";
import { today } from "../core/format.js";
import { handleSuggestions } from "../core/genres.js";
import { all, diaryEntries, entryById, libraryDomains, raw, uniq } from "../core/library.js";
import { handleNavigation, render } from "../core/navigation.js";
import { remember } from "../core/preferences.js";
import { editor, ui, viewState } from "../core/state.js";
import { artwork } from "../features/artwork-editor.js";
import { backupPanel } from "../features/backup-panel.js";
import { caughtUpShows, nextEpisode, openEpisodeLog, openCompletionChoice, resumeRows } from "../features/continue-watching.js";
import { showConflicts } from "../features/sync-conflicts.js";
import { draftPanel } from "../features/drafts.js";
import { handleEpisodes } from "../features/episodes.js";
import { doExport } from "../features/import-export.js";
import { library } from "../features/library-manager.js";
import { newList } from "../features/list-editor.js";
import { addWl, castBusy, enrichAll, fillCast } from "../features/metadata.js";
import { handlePerson, openPerson } from "../features/people.js";
import { manageFeedback, rememberChoice } from "../features/discovery-taste.js";
import { suggestionInfo } from "../features/suggestion-details.js";
import { loadRecs, paintRecsCached } from "../features/recommendations.js";
import { handleEditor, openSheet, paintTags, readForm } from "../features/review-editor.js";
import { smartEdit } from "../features/smart-lists.js";
import { doSearch } from "../features/title-search.js";
import { handleDetails, openDetail } from "../features/title-details.js";
import { tonight } from "../features/watch-tonight.js";
import { handleCalendar } from "../pages/calendar.js";
import { renderDiary } from "../pages/diary.js";
import { customHome, homeNames } from "../pages/home.js";
import { handleSmartDetail } from "../pages/smart-list-detail.js";
import { addQuickList, createList, renderLists, selectListKind, selectListTab, showQuickLists } from "../pages/lists.js";
import { openSettings, saveSettings, selectSettingsTab } from "../pages/settings.js";
import { openTimeline } from "../features/recent-activity.js";
import { openQuickLog } from "../features/quick-log.js";
import { openOrder } from "../features/up-next.js";
import { handleReleases } from "../pages/releases.js";
import { handleTags, openTags } from "../pages/tags.js";
import { handleGoals } from "../pages/goals.js";
import { handleStatistics, renderStats, showStatSection } from "../pages/stats.js";
import { resetWatchFilters, wlView } from "../pages/watchlist.js";
import { loadScores } from "../services/scores.js";
import { chooseServices } from "../services/streaming.js";
import { handleSummary } from "../stats/year-review.js";
import { canLookUp, lookupTab } from "../services/film-access.js";

// Feature handlers return false only when the next handler should try this button.

function newAction(b) {
  switch (b.dataset.new) {
    case "custom":
      return customHome();
    case "tonight":
      return tonight();
    case "backups":
      return backupPanel();
    case "signin":
      return showAccount("signin");
    case "conflicts":
      return showConflicts();
    case "drafts":
      return draftPanel();
    case "services":
      return chooseServices();
    case "tags":
      return openTags();
    case "manage":
      return library();
    case "scores":
      return loadScores();
    case "next":
      return nextEpisode(b);
    case "log-episode":
      return openEpisodeLog(b.dataset.entry);
    case "tv-finish":
      return openCompletionChoice(b.dataset.entry) || openEpisodeLog(b.dataset.entry);
    case "caught":
      return caughtUpShows();
    case "calendar":
      return handleNavigation($("#v-calendar"));
    case "art":
      return artwork(editor.detail);
    case "back":
      return trailBack();
  }
}

function initClicks() {
  /* ---------- events ---------- */
  document.addEventListener("click", (ev) => {
    if (ev.target.closest("#tools")) return;
    if (qm && !ev.target.closest("#qmenu") && !ev.target.closest(".qa")) closeQM(false);
    const t = ev.target.closest("button");
    if (!t) return;
    const a = t.dataset.act;
    if (t.dataset.settingsTab) return selectSettingsTab(t.dataset.settingsTab);
    if (a === "onboard-import") { openSettings("data"); return $("#imp")?.click(); }
    if (a === "onboard-connect") return openSettings("connections");
    if (a === "welcome-signup" || a === "welcome-signin") return showAccount(a.slice(8));
    if (a === "welcome-skip") return skipWelcome();
    if (a === "welcome-open") return openLibrary(true);
    if (a === "privacy") return showPrivacy();
    if (a === "report") return showReport();
    if (a === "recent-all") return openTimeline();

    if (t.dataset.episodeDay) return openEpisodeDay(t.dataset.episodeDay);
    if (t.dataset.episodeDate) return openEpisodeLog(t.dataset.id || t.dataset.detail, { season: +t.dataset.episodeSeason, episode: +t.dataset.episodeNumber, viewingDate: t.dataset.episodeDate });
    if (t.dataset.new) return newAction(t);
    if (t.dataset.qa !== undefined) return openQM(t);
    if (t.dataset.qact !== undefined) return qAction(t.dataset.qact, t);
    if (t.dataset.favf !== undefined) {
      ui.fav = !ui.fav;
      renderFilters();
      return renderDiary();
    }
    if (handleSuggestions(t, a) !== false) return;

    if (handleSmartDetail(t, a) !== false) return;
    if (handleFranchiseIntegration(t) !== false) return;
    if (handleCollectionIntegration(t) !== false) return;
    if (handleCollectionPanel(t, a) !== false) return;
    if (handleCollectionOverview(t, a) !== false) return;
    if (a === "collections-log") return openSheet();
    if (a === "franchise-add") return newFranchise();
    if (t.dataset.franchiseFilter) { ui.franchiseFilter = t.dataset.franchiseFilter; return renderLists(); }
    if (a === "franchise-clear") { ui.franchiseFilter = "all"; ui.lq = ""; $("#lsq").value = ""; return renderLists(); }
    if (t.dataset.listTab) return selectListTab(t.dataset.listTab);
    if (t.dataset.listKind) return selectListKind(t.dataset.listKind);
    if (t.dataset.quickList) return addQuickList(t.dataset.quickList);
    if (a === "quick-hide" || a === "quick-show") return showQuickLists(a === "quick-show");
    if (a === "list-create") return createList();
    if (a === "smart-add") return smartEdit();
    if (a === "lists-clear") {
      ui.lq = "";
      $("#lsq").value = "";
      $("#lsq").focus();
      return renderLists();
    }
    if (t.id === "fab" || t.id === "p-log") {
      if (ui.view === "lists" && t.id === "fab") return createList();
      return ui.view === "watch" ? openSheet(null, { wl: true }) : ui.view === "watched" ? openSheet(null, { watchedOnly: true }) : openSheet();
    }
    if (t.dataset.page) return goDiaryPage(+t.dataset.page);
    if (t.dataset.layout) {
      const watch = !!t.closest("#watch"), seen=!!t.closest("#watched"),
        k = watch ? "wlayout" : seen ? "seenlayout" : "layout";
      if (t.dataset.layout !== ui[k]) {
        (watch ? watchNav : seen ? watchedNav : diaryNav).scroll = 0;
        if (!watch && !seen) ui.cm = ui.cd = "";
      }
      ui[k] = t.dataset.layout;
      remember(k);
      return render();
    }
    if (a === "new-list") return newList();
    if (a === "recs-load") return loadRecs();
    if (a === "full-cast") {
      if (!castBusy) return fillCast(t);
      return;
    }
    if (a === "toggle-cast") {
      editor.draft.showCast = !editor.draft.showCast;
      return paintTags("cast");
    }
    if (a === "repair-completed-seasons") return repairCompletedSeasons();
    if (a === "enrich-all") return enrichAll();
    if (a === "repair-import") return repairImported();
    if (a === "review-import") return reviewUnlinked(id => {
      openSheet(id);
      void doSearch();
    });
    if (a === "check-collections") {
      if (t.id === "collections-check" && !collectionScanBusy() && !canLookUp()) return openSettings(lookupTab());
      return checkCollections(t, { refresh: renderCollectionOverview });
    }
    if (a === "rec-feedback") return manageFeedback(paintRecsCached);
    if (["rec-info", "rec-wl", "rec-hide"].includes(a)) {
      const c = viewState.recommendations[+t.dataset.i];
      if (!c) return;
      if (a === "rec-info") return suggestionInfo(c, { redraw: paintRecsCached });
      if (a === "rec-hide") {
        if (rememberChoice(c, "hide")) paintRecsCached();
        return;
      }
      if (addWl(c)) { render(); toast("Added to Watchlist."); }
      return;
    }
    if (handleDetails(t, a) !== false) return;

    if (t.dataset.cd) {
      ui.cd = t.dataset.cd;
      return renderDiary();
    }
    if (t.dataset.detail) {
      if (editor.sheetKind === "person") saveTrail();
      return openDetail(t.dataset.detail, {source:t});
    }
    if (t.dataset.fx) {
      const f = t.dataset.fx,
        v = t.dataset.fv;
      if (f.slice(0, 2) === "p:") {
        if (editor.sheetKind === "detail") saveTrail();
        return openPerson(v, f.slice(2));
      }
      const fromStats = ui.view === "stats" && !editor.sheetKind;
      if (editor.sheetKind) {
        editor.lastFocus = null;
        closeSheet();
      }
      return gotoFacet(f, v, fromStats);
    }
    if (a === "facet-clear") {
      ui.facet = null;
      return render();
    }
    if (handleCalendar(t, a) !== false) return;

    if (handleSummary(t)) return;
    if (handlePerson(t, a) !== false) return;

    if (t.dataset.upnext) return t.dataset.upnext === "log" ? openQuickLog(t.dataset.id) : openOrder();
    if (handleReleases(t) || handleTags(t) || handleGoals(t, renderStats)) return;
    if (handleNavigation(t, a) !== false) return;

    if (t.dataset.kind !== undefined && t.closest(".filters")) {
      ui.kind = t.dataset.kind;
      renderFilters();
      return renderDiary();
    }
    if (t.dataset.watching !== undefined) {
      ui.watching = !ui.watching;
      renderFilters();
      return renderDiary();
    }
    if (t.dataset.liked !== undefined) {
      ui.liked = !ui.liked;
      renderFilters();
      return renderDiary();
    }
    if (handleStatistics(t, a) !== false) return;

    if (a === "new") return ui.view === "watch" ? openSheet(null, { wl: true }) : ui.view === "watched" ? openSheet(null, { watchedOnly: true }) : openSheet();
    if (a === "login") {
      const it = entryById(t.dataset.id, true);
      return it && openQuickLog(it.id);
    }
    if (t.classList.contains("cmain")) return openDetail(t.dataset.id, {source:t});
    if (a === "save-cfg") return saveSettings();
    if (a === "goto-settings" || a === "goto-lookups") {
      if (editor.sheetKind) {
        if (editor.draft && JSON.stringify(readForm()) !== editor.draft._snap)
          return showNotice("<p>Save or discard your changes first, then open Settings.</p>");
        editor.lastFocus = null;
        closeSheet();
      }
      return openSettings(a === "goto-lookups" ? lookupTab() : "connections");
    }
    if (handleEpisodes(t, a) !== false) return;

    if (a === "close") return requestClose();
    if (a === "keep") return clearNotice();
    if (a === "export") return doExport();
    if (a === "pick") {
      const i = $("#imp");
      return i && i.click();
    }

    if (a === "watch-clear") {
      ui.wq = "";
      $("#wq").value = "";
      return resetWatchFilters();
    }
    if (a === "wl-random") {
      const w = wlView();
      if (!w.length) return toast("Nothing to pick from.");
      return openDetail(w[Math.floor(Math.random() * w.length)].id);
    }

    if (handleEditor(t, a) !== false) return;
  });

  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.openEntry) {
      if (tool.open) tool.close();
      openDetail(d.openEntry);
    }
    if (d.tagSearch) {
      const rows = raw().filter((e) => e.tags.includes(d.tagSearch));
      if (editor.sheetKind) closeSheet();
      browseRows(d.tagSearch, rows, ui.view === "tags" ? "" : '<button type="button" class="plink" data-all="tags">Manage tags</button>');
    }
    if (d.all) {
      if (d.all === "tags") return openTags();
      if (d.all === "recs") return $("#v-discover").click();
      if (d.all === "goals") return showStatSection("Goals"), $("#v-stats").click();
      const a = all().sort((x, y) => y.watched.localeCompare(x.watched));
      const k = d.all;
      let rows = k === "timeline" ? diaryEntries(a) : k === "recent" ? recentTitles() : uniq(a, "rated").sort((x, y) => y.last.localeCompare(x.last));
      if (k === "favourites") rows = rows.filter((x) => x.fav);
      // Dated by the last episode, so the dates shown match the order.
      if (k === "resume") rows = resumeRows().map(({ row, last }) => ({ ...row, watched: last }));
      if (k === "memories")
        rows = a.filter((e) => e.watched < today() && e.watched.slice(5) === today().slice(5));
      browseRows(k === "resume" ? "Continue watching" : homeNames[k] || "Viewing timeline", rows);
    }
  });
}

export { initClicks };
