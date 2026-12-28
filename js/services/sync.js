import { toast } from "../components/toast.js";

import { sig } from "../core/merge.js";
import { mergeForSync } from "../core/sync-conflicts.js";
import { getSyncBaseline, putSyncBaseline } from "./sync-baseline.js";

import { appState, syncState } from "../core/state.js";
import { canWriteStore, storeWriteStatus, persist } from "../core/storage.js";

import { snapshot } from "./backups.js";
import { activeLibrary } from "../core/library-scope.js";
import { activeProvider } from "./storage-providers.js";

// Bind UI callbacks once at startup. Network and merge code know nothing about pages.
let render, paintFoot;
function connectSync(onMerge, onStatus) {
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
  dirty = syncOn();
  paintFoot();
}

let revision = 0;

async function sync() {
  const provider = activeProvider();
  if (!provider || !canWriteStore()) return;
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

function schedule() {
  clearTimeout(syncTimer);
  if (syncOn())
    syncTimer = setTimeout(() => sync(), 1800);
}

function footText() {
  if(storeWriteStatus(false)) return storeWriteStatus(false);
  if (activeLibrary) return "Account library. Saved on this device only until cloud sync arrives.";
  if (!syncOn()) return "Saved on this device only. Add a GitHub token in Settings to sync.";
  if (syncing) return "Syncing with " + activeProvider().label + "…";
  if (syncState.failed) return syncState.message;
  return dirty ? "Saved locally · Waiting to sync" : syncState.message || "Ready to sync.";
}

function initSync() {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) sync();
  });
}

export { connectSync, dirty, syncing, footText, initSync, markDirty, schedule, sync, syncOn };
