import { initCloudPanel } from "./pages/cloud-account.js";
import { initRecovery } from "./myspace/recovery.js";
import { initFinishing } from "./components/finishing.js";
import { initMotion } from "./events/motion.js";
import { initDialog } from "./components/dialog.js";
import { initFilters } from "./components/filters.js";
import { initPagination } from "./components/pagination.js";
import { initMobileToolbar } from "./components/mobile-toolbar.js";
import { initMobileViewport } from "./components/mobile-viewport.js";
import { toast } from "./components/toast.js";
import { dropOldDetails } from "./core/cached-details.js";
import { $ } from "./core/dom.js";
import { handleNavigation, initNavigation, render } from "./core/navigation.js";
import { initMobileNavigation, pageTitle } from "./components/mobile-navigation.js";
import { initPreferences } from "./core/preferences.js";
import { appState, ui, viewState } from "./core/state.js";
import { removeLeftovers } from "./core/library-store.js";
import { activeLibrary } from "./core/library-scope.js";
import { connectStore, initStoreCoordination, loadCfg, openStore, savedEntries, storeInfo } from "./core/storage.js";
import { initClicks } from "./events/clicks.js";
import { initGestures } from "./events/gestures.js";
import { initInputs } from "./events/inputs.js";
import { initKeyboard } from "./events/keyboard.js";
import { initDrafts, pendingDrafts } from "./features/drafts.js";
import { badgesAfter, initBadges } from "./features/badges.js";
import { shareBadges } from "./features/shared-badges.js";
import { initReport } from "./features/report.js";
import { initSearch } from "./features/search.js";
import { keepCopy, snapshot } from "./services/backups.js";
import { dropSyncBaselines, splitSyncBaseline } from "./services/sync-baseline.js";
import { askToKeep, storeNotice } from "./features/store-notice.js";
import { offerUndo } from "./features/undo.js";
import { initFriends } from "./pages/friends.js";
import { hasBadgePage, initProfile, openBadges, openLevel } from "./pages/profile.js";
import { paintFoot } from "./pages/settings.js";
import { accountAccess, cloudState, filmSession } from "./services/cloud-account.js";
import { connectAccount } from "./services/storage-providers.js";
import { connectFilmAccess } from "./services/film-access.js";
import { startRenewal } from "./services/renewal.js";
import { initWrites } from "./services/writes.js";
import { connectSync, initSync, startSync, sync, syncOn } from "./services/sync.js";

import { initMySpace } from "./myspace/stubs.js";

initReport();
try { dropOldDetails(); } catch {} // Storage can be blocked; the app says so itself.

const POSTERS = ":is(.profile-posters, .profile-log, .sum-poster, .wait-main, .release-row, .covers) img:not(.avatar img)";
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
document.addEventListener(
  "error",
  (ev) => {
    const t = ev.target;
    if (t?.tagName !== "IMG") return;
    // Posters on these pages keep their space, so show the usual placeholder in it.
    if (t.matches(POSTERS) && t.src !== BLANK) t.src = BLANK;
    else t.classList.add("broken");
  },
  true,
);

connectStore({ keep: keepCopy, splitBase: splitSyncBaseline, dropBase: dropSyncBaselines, notice: storeNotice });
// The library opens from the browser's larger storage, which can't be read at once.
openStore().then(start);

function start(library) {
  appState.store = library;
  initMySpace(savedEntries);
  initRecovery();

  appState.config = loadCfg();

  if (appState.config.home || (!appState.store.entries.length && !appState.store.lists.length)) ui.view = "home";

  window.addEventListener("offline", () => toast("You’re offline. Changes are saved on this device."));

  window.addEventListener("online", () => {
    if (syncOn()) sync();
  });

  // Wire dependencies before registering UI events or running the initial sync.
  connectSync(render, paintFoot, () => void shareBadges());
  connectAccount(accountAccess, cloudState);
  connectFilmAccess(cloudState, filmSession);
  initWrites(offerUndo, badgesAfter);
  initBadges({ badges: openBadges, level: openLevel }, hasBadgePage);
  initPagination();
  initFilters();
  initMotion();
  initFinishing();
  initClicks();
  initMobileNavigation(() => { if (!viewState.smartDetail) $("#ptitle").textContent = pageTitle(ui.view); });
  initGestures();
  initKeyboard();
  initInputs();
  initProfile();
  initFriends((id) => handleNavigation($("#" + id)));
  initCloudPanel();
  initMobileToolbar();
  initMobileViewport();
  initPreferences();
  initDialog();
  initSearch();
  initDrafts();
  $("#draft-alert").hidden = !pendingDrafts().length;

  if (!storeInfo().locked) snapshot(appState.store);

  if ("serviceWorker" in navigator && location.protocol !== "file:")
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then(() => navigator.serviceWorker.ready)
      .then(() => {
        const node = $("#offline-status");
        if (node) node.textContent = "Offline app ready on this device.";
      })
      .catch(() => {
        const node = $("#offline-status");
        if (node) node.textContent = "Offline setup unavailable. Use HTTPS and upload all app files.";
      });

  // Enable the initial controls only once their event handlers are registered.
  $("#app").inert = false;
  initNavigation();

  initStoreCoordination(startSync, message => {
    const node = $("#store-guard");
    node.hidden = !message;
    node.textContent = message;
    paintFoot();
  });
  initSync();
  startRenewal();
  void removeLeftovers(activeLibrary);
  if (appState.store.entries.length) void askToKeep();
}
