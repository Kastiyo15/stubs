import { plural } from "../core/format.js";
import { toast } from "../components/toast.js";
import { ask } from "../components/confirm-panel.js";
import { paintConflicts } from "../features/sync-conflicts.js";
import { cloudAccountHtml, paintAccountSync } from "./cloud-account.js";
import { publishRecovery, recoverySettingsHtml } from "../myspace/recovery.js";
import { widgetSettingsHtml } from "../myspace/stubs.js";
import { pageScrollY, scrollPage } from "../core/page-scroll.js";
import { collectionScanBusy, collectionScanNote } from "../features/collection-backfill.js";
import { hideEpisodes, hideStories } from "../core/spoilers.js";
import { hideLevels } from "../core/levels.js";
import { pageTabs, showTab } from "../components/page-hero.js";
import { motionField } from "../core/motion.js";
import { diaryNav, watchNav } from "../components/pagination.js";
import { diaryJSON } from "../core/diary-file.js";
import { $, esc } from "../core/dom.js";
import { diaryEntries, libraryRows, watchedTitles } from "../core/library.js";
import { watchedNav } from "./watched.js";
import { render } from "../core/navigation.js";
import { appState, syncState, ui, viewState } from "../core/state.js";
import { activeLibrary } from "../core/library-scope.js";
import { isTmdbKey, saveCfg, storeInfo } from "../core/storage.js";
import { tmdbCredit } from "../components/tmdb-credit.js";
import { cloudState } from "../services/cloud-account.js";
import { castQueue } from "../features/metadata.js";
import { footText, dirty, syncing, schedule, sync, syncOn, libraryStatus } from "../services/sync.js";

function paintFoot() {
  publishRecovery();
  const f = $("#foot");
  if (f) f.textContent = footText();
  const b = $("#syncbadge");
  if (!b) return;
  showStorage();
  if (ui.view === "settings" && $("#cfg-note") && !viewState.settingsDirty && !$("#settings [aria-invalid]"))
    setNote(syncState.failed ? "err" : syncing || dirty ? "" : "ok", footText());
  const library = activeLibrary && libraryStatus();
  const msg = library ? (library.show ? library.text : "") : syncOn() && (syncState.failed || dirty || syncing) ? footText() : "";
  b.classList.toggle("is-syncing", syncing);
  if (b.textContent !== msg) b.textContent = msg;
  b.hidden = !msg;
  b.classList.toggle("err", library ? !!library.alert : syncState.failed);
  const save = $("[data-act=save-cfg]");
  if (save && save.textContent !== saveLabel()) save.textContent = saveLabel();
  paintConflicts();
  paintAccountSync();
}

function showStorage() {
  const el = $("#storage-info");
  if (!el || ui.view !== "settings") return;
  const fmt = (n) =>
    n >= 1048576 ? (n / 1048576).toFixed(2) + " MiB" : Math.ceil(n / 1024) + " KiB";
  let total = 0,
    local = "Unavailable";
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("stubs:")) total += k.length + (localStorage.getItem(k) || "").length;
    }
    local = fmt(2 * total);
  } catch {}
  const line = (label, value) =>
    '<div class="hl"><span>' + label + "</span><b>" + value + "</b></div>";
  el.innerHTML =
    line("Diary · compact JSON", fmt(new Blob([diaryJSON(appState.store)]).size)) +
    (activeLibrary ? "" : line(
      "GitHub file · last checked",
      syncOn()
        ? syncState.remoteBytes == null
          ? "Unknown"
          : fmt(syncState.remoteBytes)
        : "Sync off",
    )) +
    libraryPlace(line) +
    line("Small storage used by Stubs", local) +
    '<p class="hint">Small storage holds about 5 MB for all MySpace apps together. It keeps settings, cached details and the older copy of your library.</p>';
  void showRoom(line);
}
function libraryPlace(line) {
  const { place, old, since, unmoved, failing } = storeInfo();
  if (place === "small")
    return line("Library saved in", "Small storage") +
      (unmoved ? '<p class="hint">' + (unmoved === "mismatch" ? "The copy in the larger storage didn’t match, so it isn’t used." : "This browser couldn’t copy the library to its larger storage.") + " Nothing was changed. Stubs tries again each time it opens.</p>" : "");
  return line("Library saved in", "Larger storage") +
    line("Older copy, for going back", old === "current" ? "Up to date" : "Stopped " + new Date(since || Date.now()).toLocaleDateString("en-GB")) +
    '<div id="store-room"></div>' +
    (failing ? '<p class="hint">The larger storage isn’t answering. Your changes are ' + (old === "current" ? "safe in the older copy" : "not stored yet, so keep Stubs open") + ".</p>" : "");
}
async function showRoom(line) {
  const { quota, usage } = (await navigator.storage?.estimate?.().catch(() => null)) || {};
  const box = $("#store-room"), left = (quota - usage) / 1073741824;
  if (box && left >= 0) box.innerHTML = line("Room left in this browser", left >= 1 ? "About " + Math.floor(left).toLocaleString("en") + " GB" : Math.floor(left * 1024) + " MB");
}

// A "key" is hidden like a password but isn't one, so browsers don't offer or fill in logins there.
function setField(id, label, val, type, ph, note, extra) {
  const key = type === "key";
  return (
    '<div class="f"><label for="' +
    id +
    '">' +
    label +
    '</label><input type="' +
    (key ? 'text" class="secret" data-1p-ignore data-lpignore="true" data-bwignore="true' : type) +
    '" id="' +
    id +
    '" value="' +
    esc(val) +
    '" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' +
    ph +
    '"' +
    (note ? ' aria-describedby="' + id + '-n"' : "") +
    (extra || "") +
    ">" +
    (note ? '<p class="note" id="' + id + '-n">' + note + "</p>" : "") +
    "</div>"
  );
}

const settingsTabs = [["account","Account"],["general","General"],["connections","Connections"],["data","Library"],["integrations","Integrations"],["about","About"]];
let settingsTab = "general";
const panel = (key,html) => '<div data-settings-panel="'+key+'"'+(settingsTab===key?"":" hidden")+'>'+html+'</div>';
function selectSettingsTab(tab) {
  if (!settingsTabs.some(([key])=>key===tab)) return;
  settingsTab = tab;
  for (const node of document.querySelectorAll("[data-settings-panel]")) node.hidden = node.dataset.settingsPanel!==tab;
  for (const button of document.querySelectorAll("[data-settings-tab]")) button.setAttribute("aria-pressed",String(button.dataset.settingsTab===tab));
  showTab($("#settings"));
  updateSavebar();
}
function updateSavebar() {
  const bar = $("#settings .savebar");
  if (bar) bar.hidden = !viewState.settingsDirty && !settingsTab !== "connections";
}
const REGION_NOTE = "Two-letter country code for “where to watch”.";
// Only a connected GitHub library syncs as part of saving.
const saveLabel = () => (!activeLibrary && syncOn() ? "Save and sync" : "Save");
// Everything saves as it changes, except keys and the GitHub connection.
function savePart(part) {
  const before = appState.config;
  appState.config = { ...before, ...part };
  if (saveCfg()) {
    if (activeLibrary) schedule();
    return true;
  }
  appState.config = before;
  toast("That couldn’t be saved. Check browser storage.");
  return false;
}
const saveHome = (on) => savePart({ home: on });
function saveRegion(box) {
  const typed = box.value.trim(), region = typed ? typed.toUpperCase() : "GB", ok = /^[A-Z]{2}$/.test(region);
  if (ok) box.removeAttribute("aria-invalid"); else box.setAttribute("aria-invalid", "true");
  $("#c-region-n").textContent = ok ? REGION_NOTE : "Use two letters, such as GB or US. Your region is still " + appState.config.region + ".";
  if (!ok) return;
  if (region !== appState.config.region && savePart({ region })) toast("Streaming region saved.");
  box.value = appState.config.region;
}
function markSettingsDirty() {
  viewState.settingsDirty = true;
  setNote("warn","Unsaved settings.");
  updateSavebar();
}
const keysHtml = () =>
    '<section class="panel setsec" aria-labelledby="s-keys"><h2 id="s-keys">API keys</h2><p class="hint">Free keys that unlock title lookups and episode ratings. Select Save after changing one.</p>' +
    setField(
      "c-tmdb",
      "TMDB API key",
      appState.config.tmdb,
      "key",
      "",
      cloudState().signedIn ? "Optional. Titles, cast and artwork already work while you’re signed in." :
        "Titles, cast and artwork. Free at themoviedb.org." + (cloudState().config ? " Not needed once you sign in to an account." : ""),
    ) +
    setField(
      "c-omdb",
      "OMDb API key",
      appState.config.omdb,
      "key",
      "",
      "IMDb episode ratings. Free at omdbapi.com.",
    ) +
    "</section>";
const spoilerSwitch = (key, label, note, on) => '<label class="switch"><span>' + label + '<small class="note">' + note + '</small></span><input type="checkbox" data-spoiler="' + key + '"' + (on ? " checked" : "") + "></label>";
function settingsHtml() {
  const rows = libraryRows(),
    logged = diaryEntries(rows).length,
    watched = watchedTitles(rows).length,
    wl = rows.filter(e=>e.wl).length;
  viewState.settingsDirty = false;
  return (
    '<div class="setpage">'+pageTabs(settingsTabs, settingsTab, "settings-tab", "Settings categories")+'<div id="set-notice"></div>' +
    panel("account", cloudAccountHtml()) +
    '<div data-settings-panel="connections"'+(settingsTab==="connections"?"":" hidden")+'>' +
    keysHtml() + '<section class="panel setsec"><details class="cloud-advanced" id="github-sync"><summary>Advanced: GitHub sync' + (!activeLibrary && syncOn() ? " · on" : "") + "</summary>" +
    (activeLibrary ? '<p class="hint">GitHub sync belongs to this device\u2019s own library and is not used here. Return to that library to change it.</p>' :
    '<p class="hint">For people who keep their diary in their own GitHub repo. Most people should use an account instead. These settings are saved on this device only.</p>' +
    setField(
      "c-repo",
      "Data repo (owner/name)",
      appState.config.repo,
      "text",
      "you/stubs-data",
      "Use a private repo for your diary.",
    ) +
    setField("c-path", "File in the repo", appState.config.path, "text", "diary.json", "") +
    setField(
      "c-token",
      "GitHub token",
      appState.config.token,
      "key",
      "github_pat_…",
      "Fine-grained token with Contents read and write, for that repo only.",
    )) +
    "</details></section></div>" +
    '<div data-settings-panel="general"'+(settingsTab==="general"?"":" hidden")+'>' +
    '<section class="panel setsec" aria-labelledby="s-pref"><h2 id="s-pref">Preferences</h2>' +
    motionField() +
    '<label class="switch"><span>Open Home when no page is specified</span><input type="checkbox" id="c-home"' +
    (appState.config.home ? " checked" : "") +
    "></label>" +
    '<div class="f" style="margin-top:12px">' +
    setField(
      "c-region",
      "Streaming region",
      appState.config.region,
      "text",
      "GB",
      REGION_NOTE,
      ' maxlength="2" autocapitalize="characters"',
    ).replace('<div class="f">', "<div>") +
    "</div>" +
    '</section><section class="panel setsec" aria-labelledby="s-spoil"><h2 id="s-spoil">Spoilers</h2><p class="hint">These apply on every device you’re signed in on.</p>' +
    spoilerSwitch("spoil", "Hide episodes I haven’t watched", "Covers their names and ratings everywhere, including the calendar.", hideEpisodes()) +
    spoilerSwitch("spoilstory", "Cover descriptions of titles I haven’t finished", "Descriptions open when you ask for them.", hideStories()) +
    '<p class="note">Friends’ reviews of titles you haven’t seen are always covered.</p></section><section class="panel setsec" aria-labelledby="s-levels"><h2 id="s-levels">Levels and XP</h2>' +
    spoilerSwitch("hidelevels", "Hide levels and XP", "Takes levels off profiles and the Friends page and stops the messages, on every device you’re signed in on. Badges stay. Who can see your own level is a separate choice on your profile.", hideLevels()) +
    '</section><section class="panel setsec"><h2>Streaming preferences</h2><div class="setrow"><div><b>Services</b><p class="note">For Discover and Watch Tonight. Uses your saved streaming region.</p></div><button class="btn sm" data-new="services">Choose services</button></div></section></div>' +
    panel("integrations",widgetSettingsHtml()+recoverySettingsHtml()) +
    '<div data-settings-panel="data"'+(settingsTab==="data"?"":" hidden")+'>' +
    '<section class="panel setsec" aria-labelledby="s-data"><h2 id="s-data">Import, export and recovery</h2>' +
    '<div class="setrow"><div><b>Recovery</b><p class="note" id="offline-status">' +
    (navigator.serviceWorker?.controller
      ? "Offline app ready on this device."
      : "Offline access requires an HTTPS installation and an initial online visit.") +
    '</p></div><button class="btn sm" data-new="backups">Backups</button><button class="btn sm" data-new="drafts">Drafts</button></div>' +
    '<div class="setrow"><div><b>Export diary</b><p class="note">Download a backup of your diary and lists (JSON).</p></div><button class="btn" data-act="export" type="button">Export</button></div>' +
    '<div class="setrow"><div><b>Import from file</b><p class="note">Preview a Stubs backup, a Letterboxd export ZIP or one of its files, or Netflix viewing history before importing.</p></div><button class="btn" data-act="pick" type="button">Import</button><input type="file" id="imp" accept=".json,.csv,.zip,application/json,text/csv,application/zip" hidden></div>' +
    '</section><section class="panel setsec" aria-labelledby="s-maintenance"><h2 id="s-maintenance">Library maintenance</h2><div class="setrow"><div><b>Library manager</b><p class="note">Bulk edit, review duplicates and check missing details.</p></div><button class="btn" data-new="manage">Manage</button></div>' +
    '<div class="setrow"><div><b>Complete existing TV seasons</b><p class="note">Review and tick missing seasons for TV shows already marked Completed.</p></div><button class="btn" data-act="repair-completed-seasons" type="button">Review</button></div>' +
    '<div class="setrow"><div><b>Tags</b><p class="note">See every tag, and rename, merge, recolour or delete them everywhere.</p></div><button class="btn" data-new="tags">Manage tags</button></div>' +
    '<div class="setrow"><div><b>Full cast for People stats</b><p class="note" id="cast-note" role="status">Check ' +
    castQueue().length +
    ' linked titles for additional credits. Includes all TV seasons. Stay here while it runs. You can stop and resume.</p></div><button type="button" class="btn" data-act="full-cast">Update cast</button></div>' +
    '<div class="setrow"><div><b>Collection metadata</b><p class="note" id="collection-note" role="status">' +
    esc(collectionScanNote(rows)) +
    '</p></div><button class="btn" data-act="check-collections" type="button">' + (collectionScanBusy() ? "Stop" : "Check collections") + '</button></div>' +
    '<div class="setrow"><div><b>Link imported titles</b><p class="note" id="import-repair-note" role="status">Finds imported diary, watchlist and list titles on TMDB by title and release year. Already linked, edited or ambiguous entries are skipped.</p></div><button class="btn" data-act="repair-import" type="button">Repair</button><button class="btn" data-act="review-import" type="button">Review</button></div>' +
    '<div class="setrow"><div><b>Fill in missing details</b><p class="note" id="enrich-note" role="status">Looks up missing countries, original language, genres, cast, IMDb links and artwork for linked titles (up to 200 per run).</p></div><button class="btn" data-act="enrich-all" type="button">Fill in</button></div>' +
    "</section></div>" +
    '<div data-settings-panel="about"'+(settingsTab==="about"?"":" hidden")+'>' +
    '<section class="panel setsec" aria-labelledby="s-about"><h2 id="s-about">About</h2><p class="hint">Stubs is a private film and TV diary. Your entries live in this browser, and in your account if you use one. <button type="button" class="textbtn" data-act="privacy">Privacy</button> · <button type="button" class="textbtn" data-act="report">Report a problem</button></p>' +
    '<div class="hl"><span>Logged</span><b>' +
    plural(logged, "viewing") +
    '</b></div><div class="hl"><span>Watched</span><b>' + plural(watched, "title") +
    '</b></div><div class="hl"><span>Watchlist</span><b>' +
    plural(wl, "title") +
    '</b></div><div class="hl"><span>Lists</span><b>' +
    appState.store.lists.length +
    '</b></div><div id="storage-info"></div>' +
    '<p class="hint">Episode ratings come from OMDb.</p>' + tmdbCredit() + "</section></div>" +
    '<div class="savebar"'+(settingsTab!=="connections"?" hidden":"")+'><p class="note" id="cfg-note" role="status" aria-live="polite">' +
    esc(syncOn() ? footText() : "Saved on this device only.") +
    '</p><button class="btn pri" data-act="save-cfg" type="button">' + saveLabel() + '</button></div></div>'
  );
}

function openSettings(tab) {
  if (settingsTabs.some(([key])=>key===tab)) settingsTab = tab;
  if (ui.view === "diary") diaryNav.scroll = pageScrollY();
  else if (ui.view === "watch") watchNav.scroll = pageScrollY();
  else if (ui.view === "watched") watchedNav.scroll = pageScrollY();
  ui.view = "settings";
  scrollPage(0);
  render();
  selectSettingsTab(settingsTab);
  const h = $("#ptitle");
  if (h) {
    h.setAttribute("tabindex", "-1");
    h.focus({ preventScroll: true });
  }
}

function setNote(cls, txt) {
  const n = $("#cfg-note");
  if (n) {
    n.className = "note" + (cls ? " " + cls : "");
    n.textContent = txt;
  }
}

async function saveSettings() {
  // Account libraries have no GitHub fields.
  const v = (id) => $(id)?.value.trim() ?? "";
  document
    .querySelectorAll("#settings [aria-invalid]")
    .forEach((i) => i.removeAttribute("aria-invalid"));
  const repo = v("#c-repo")
    .replace(/^https?:\/\/github\.com\//, "")
    .replace(/\.git$/, "")
    .replace(/\/+$/, "");
  if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    selectSettingsTab("connections");
    $("#github-sync").open = true;
    const r = $("#c-repo");
    r.setAttribute("aria-invalid", "true");
    r.focus();
    setNote("err", "The repo should look like owner/name.");
    return;
  }
  if (v("#c-tmdb") && !isTmdbKey(v("#c-tmdb"))) {
    selectSettingsTab("connections");
    $("#c-tmdb").setAttribute("aria-invalid", "true");
    $("#c-tmdb").focus();
    setNote("err", "That isn’t a TMDB key, so nothing was saved. Clear the box, or paste the key from themoviedb.org.");
    return;
  }
  const previous = appState.config;
  const path = v("#c-path").replace(/^\/+/, "") || "diary.json", token = v("#c-token");
  const targetChanged = repo.toLowerCase() !== previous.repo.trim().toLowerCase() || path !== previous.path.trim();
  const hasData = appState.store.entries.length || appState.store.lists.length || Object.keys(appState.store.tomb).length;
  if (repo && token && hasData && (targetChanged || !previous.token.trim()) &&
      !(await ask("Connect this diary to " + repo + "/" + path + "?", "This will merge the current local library (including deletions) with that file. Only continue if it belongs to you. To use another person's diary, use a separate browser profile. Export a backup first if unsure.", "Connect", { tone: "pri" }))) {
    setNote("", "Connection cancelled. No settings or diary changes were made.");
    return;
  }
  appState.config = {
    ...appState.config,
    repo,
    path,
    token,
    tmdb: v("#c-tmdb"),
    omdb: v("#c-omdb"),
  };
  if (!saveCfg()) {
    appState.config = previous;
    setNote("err", "Settings could not be saved. Check browser storage.");
    return;
  }
  viewState.settingsDirty = false;
  updateSavebar();
  if (appState.config.repo !== previous.repo || appState.config.path !== previous.path)
    syncState.remoteBytes = null;
  syncState.message = "";
  syncState.failed = false;
  if (!activeLibrary) {
    $("#c-repo").value = appState.config.repo;
    $("#c-path").value = appState.config.path;
  }
  if (appState.config.token && appState.config.repo) {
    setNote("", "Saved. Syncing…");
    sync();
  } else {
    setNote("ok", "Saved on this device.");
    paintFoot();
  }
}

export { openSettings, saveHome, saveRegion, saveSettings, selectSettingsTab, markSettingsDirty, setNote, settingsHtml, showStorage };

export { paintFoot };
