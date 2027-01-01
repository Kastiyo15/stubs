import { plural } from "../core/format.js";
import { toast } from "../components/toast.js";

import { sig } from "../core/merge.js";
import { mergeForSync } from "../core/sync-conflicts.js";
import { getSyncBaseline, putSyncBaseline } from "./sync-baseline.js";

import { appState, editor, syncState, ui, viewState } from "../core/state.js";
import { canWriteStore, storeWriteStatus, persist, stored } from "../core/storage.js";

import { snapshot } from "./backups.js";
import { activeLibrary } from "../core/library-scope.js";
import { accountStatus, activeProvider } from "./storage-providers.js";
import { accountBaselineKey, forgetBase, loadBase, readConflicts, syncAccount, waiting } from "./account-sync.js";

// Bind UI callbacks once at startup. Network and merge code know nothing about pages.
let render, paintFoot, onSynced = () => {};
// `synced` runs when an account has everything this device has.
function connectSync(onMerge, onStatus, synced = () => {}) {
  onSynced = synced;
  render = onMerge;
  paintFoot = onStatus;
}

let syncing = false,
  again = false,
  syncTimer = 0,
  dirty = false;

function syncOn() {
  return !!activeProvider();
}

function markDirty() {
  snapshot(appState.store);
  revision++;
  dirty = activeLibrary ? true : syncOn();
  paintFoot();
}

let revision = 0;

async function sync() {
  const provider = activeProvider();
  if (!provider || !canWriteStore()) return;
  if (activeLibrary) return syncLibrary(provider);
  if (syncing) {
    again = true;
    return;
  }
  clearTimeout(syncTimer);
  const config = appState.config, destination = provider.baselineKey();
  syncing = true;
  syncState.failed = false;
  syncState.message = "Syncing…";
  paintFoot();
  try {
    let baseline = await getSyncBaseline(destination);
    if (config !== appState.config || !canWriteStore()) return;
    for (let n = 0; n < 3; n++) {
      const pulled = await provider.pull();
      if (config !== appState.config || !canWriteStore()) return;
      if (baseline && !pulled.version && (baseline.entries.length || baseline.lists.length))
        throw new Error("The previously synced diary file is missing. Check your repo and path before syncing.");
      const merged = mergeForSync(appState.store, pulled.data, baseline),
        mergedSig = sig(merged),
        same = mergedSig === sig(pulled.data);
      const old = appState.store;
      snapshot(old);
      appState.store = merged;
      if (!persist()) {
        appState.store = old;
        throw new Error(
          "Can’t save the merged diary locally. Export a backup and check browser storage.",
        );
      }
      const version = revision;
      // Returning to a browser tab still syncs. Leave the current DOM and focus
      // intact when the merge brings in no changed records or deletions.
      if (sig(old) !== mergedSig) render();
      if (!same) {
        if(!canWriteStore()) return;
        const result = await provider.push(merged, pulled);
        if (config !== appState.config) return;
        if (result.conflict) {
          if (n === 2) throw new Error(provider.label + " changed during sync. Try again.");
          baseline = pulled.data;
          continue;
        }
        syncState.remoteBytes = result.bytes;
      }
      if (!(await stored())) throw new Error("This browser hasn’t stored your latest changes yet.");
      const savedBase = await putSyncBaseline(destination, merged);
      if (config !== appState.config) return;
      if (version !== revision) {
        again = true;
        return;
      }
      syncState.message =
        "Synced at " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + ".";
      if (!savedBase) syncState.message += " Conflict history could not be stored on this device.";
      dirty = false;
      break;
    }
  } catch (e) {
    if (config !== appState.config) return;
    syncState.message = "⚠ " + (e?.message || "Sync failed.") + " Local changes kept on this device.";
    syncState.failed = true;
    toast("Sync failed. Check Settings before switching devices.");
  } finally {
    syncing = false;
    if (config !== appState.config) {
      syncState.remoteBytes = null;
      syncState.message = "";
      syncState.failed = false;
    }
    paintFoot();
    if (again) {
      again = false;
      sync();
    }
  }
}

function schedule(delay = 1800) {
  clearTimeout(syncTimer);
  if (syncOn())
    syncTimer = setTimeout(() => {
      // Out of sight with nothing to send: reopening the page syncs instead.
      if (!activeLibrary || !document.hidden || waiting()) sync();
    }, delay);
}

// Account libraries: errors retry by themselves, waiting longer each time.
const RETRY = 15000, RETRY_MAX = 300000, POLL = 60000;
let retry = 0;
const clock = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
// Saving these forms replaces a whole entry or list, so nothing may change underneath.
const editing = () => !!editor.draft || !!editor.episodeDraft || !!document.querySelector("#tools")?.open || (ui.view === "settings" && !!viewState.settingsDirty);
async function syncLibrary(provider) {
  if (syncing) { again = true; return; }
  clearTimeout(syncTimer);
  if (editing()) return schedule(3000);
  syncing = true;
  again = false;
  paintFoot();
  let next = POLL;
  try {
    const result = await syncAccount(provider, { busy: editing, render, valid: () => activeProvider()?.baselineKey() === provider.baselineKey() });
    dirty = result !== "done" || waiting() !== 0;
    if (result === "done") {
      syncState.message = "Synced at " + clock() + ".";
      syncState.failed = false;
      retry = 0;
    }
    if (dirty) next = result === "done" ? 1800 : 3000;
    else onSynced();
  } catch (e) {
    dirty = waiting() !== 0;
    syncState.message = e?.message || "Sync failed.";
    if (!syncState.failed && navigator.onLine !== false) toast("Couldn’t sync. Your changes are saved here and will be retried.");
    syncState.failed = true;
    next = retry = Math.min(retry * 2 || RETRY, RETRY_MAX);
  } finally {
    syncing = false;
    paintFoot();
  }
  if (again && !syncState.failed) next = Math.min(next, 1800);
  schedule(next);
}
// This tab can now edit. Another one may have synced since it was opened.
function startSync() {
  if (activeLibrary) forgetBase();
  return sync();
}
// Used before signing out. True only when the account has everything.
async function syncNow() {
  for (let i = 0; i < 100 && syncing; i++) await new Promise((done) => setTimeout(done, 100));
  await sync();
  return syncOn() && !syncing && !syncState.failed && waiting() === 0 && !readConflicts().length;
}
// What an account library should say, and whether that needs attention.
function libraryStatus() {
  const n = waiting(), left = n ? " " + plural(n, "change", "changes") + " waiting." : "";
  const { live, signedIn } = accountStatus();
  if (syncing) return { text: "Syncing with your account…", show: true };
  if (!signedIn) return { text: "Sign in again to sync." + left, show: true, alert: true };
  if (!live && navigator.onLine !== false) return { text: "Connecting to your account…" + left, show: !!left };
  if (navigator.onLine === false) return { text: "Offline." + (left || " Changes will sync when you reconnect."), show: !!left };
  if (syncState.failed) return { text: "⚠ " + syncState.message + left + " Trying again automatically.", show: true, alert: true };
  return { text: left.trim() || syncState.message || "Connecting to your account…", show: !!left };
}

function footText() {
  if(storeWriteStatus(false)) return storeWriteStatus(false);
  if (activeLibrary) {
    const n = readConflicts().length;
    return libraryStatus().text + (n ? " " + plural(n, "title needs", "titles need") + " your choice." : "");
  }
  if (!syncOn()) return "Saved on this device only.";
  if (syncing) return "Syncing with " + activeProvider().label + "…";
  if (syncState.failed) return syncState.message;
  return dirty ? "Saved locally · Waiting to sync" : syncState.message || "Ready to sync.";
}

function initSync() {
  document.addEventListener("visibilitychange", () => {
    // An account also gets anything unsent before the page is put away.
    if (!document.hidden || (activeLibrary && waiting())) sync();
  });
  if (activeLibrary) loadBase(accountBaselineKey(activeLibrary.id)).then(() => { dirty = waiting() !== 0; paintFoot(); });
}

export { connectSync, dirty, syncing, footText, initSync, markDirty, schedule, startSync, sync, syncNow, syncOn, libraryStatus };
