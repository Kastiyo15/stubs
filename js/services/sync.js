import { toast } from "../components/toast.js";

import { merge, sig } from "../core/merge.js";

import { appState, syncState } from "../core/state.js";
import { canWriteStore, storeWriteStatus, persist } from "../core/storage.js";

import { snapshot } from "./backups.js";
import { ghPull, ghPush } from "./github.js";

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
  return !!(appState.config.token.trim() && appState.config.repo.trim());
}

function markDirty() {
  snapshot(appState.store);
  revision++;
  dirty = syncOn();
  paintFoot();
}

let revision = 0;

async function sync() {
  if (!syncOn() || !canWriteStore()) return;
  if (syncing) {
    again = true;
    return;
  }
  clearTimeout(syncTimer);
  const config = appState.config;
  syncing = true;
  syncState.failed = false;
  syncState.message = "Syncing…";
  paintFoot();
  try {
    for (let n = 0; n < 3; n++) {
      const pulled = await ghPull();
      if (config !== appState.config || !canWriteStore()) return;
      const merged = merge(appState.store, pulled.data),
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
        const result = await ghPush(merged, pulled.sha);
        if (config !== appState.config) return;
        if (result === "conflict") {
          if (n === 2) throw new Error("GitHub changed during sync. Try again.");
          continue;
        }
        syncState.remoteBytes = result;
      }
      if (version !== revision) {
        again = true;
        return;
      }
      syncState.message =
        "Synced at " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + ".";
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
  if (appState.config.token.trim() && appState.config.repo.trim())
    syncTimer = setTimeout(() => sync(), 1800);
}

function footText() {
  if(storeWriteStatus(false)) return storeWriteStatus(false);
  if (!syncOn()) return "Saved on this device only. Add a GitHub token in Settings to sync.";
  if (syncing) return "Syncing with GitHub…";
  if (syncState.failed) return syncState.message;
  return dirty ? "Saved locally · Waiting to sync" : syncState.message || "Ready to sync.";
}

function initSync() {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) sync();
  });
}

export { connectSync, dirty, syncing, footText, initSync, markDirty, schedule, sync, syncOn };
