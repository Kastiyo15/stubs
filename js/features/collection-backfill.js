import { $ } from "../core/dom.js";
import { raw } from "../core/library.js";
import { ui, viewState } from "../core/state.js";
import { collectionSnapshot, scanCollectionMetadata } from "../services/collections.js";
import { canLookUp, lookupHelp } from "../services/film-access.js";

let active = null, lastMessage = "";

function scanSummary(s) {
  const count = s.checked + " of " + s.linked + " linked films checked · " + s.ready + " / " + s.found + " collections loaded.";
  const pending = s.pending || s.freshCollections < s.found || s.staleExcluded;
  return count + (pending ? " Check or refresh missing metadata (up to 200 requests per run)." : " Up to date.")
    + (s.unlinked ? " " + s.unlinked + " unlinked film " + (s.unlinked === 1 ? "entry" : "entries") + " skipped." : "")
    + (!s.persistent ? " Browser storage unavailable; new results may only last this session." : "");
}

function overviewSummary(s) {
  const parts = s.linked ? [
    s.checked + " of " + s.linked + " films checked",
    s.ready + " of " + s.found + " collections loaded",
  ] : ["No linked films to check"];
  if (s.unlinked) parts.push(s.unlinked + " unlinked skipped");
  if (s.linked && !s.pending && s.freshCollections === s.found && !s.staleExcluded) parts.push("Up to date");
  if (!s.persistent) parts.push("Session cache only");
  return parts.join(" · ");
}

export function collectionScanNote(rows = raw()) {
  return active?.message || lastMessage + scanSummary(collectionSnapshot(rows));
}

export function collectionScanBusy() { return !!active; }

function overviewActive() {
  return ui.view === "lists" && ui.ltab === "collections" && !viewState.smartDetail;
}

export function paintCollectionScanControls(snapshot) {
  const settingsNote = $("#collection-note"), overviewNote = $("#collections-note");
  const settingsButton = $('#settings [data-act="check-collections"]'), overviewButton = $("#collections-check");
  if (!settingsNote && !overviewNote) return;
  const s = active ? null : (snapshot || collectionSnapshot());
  if (settingsNote) settingsNote.textContent = active?.message || lastMessage + scanSummary(s);
  if (overviewNote) overviewNote.textContent = active?.message || lastMessage + overviewSummary(s);
  for (const button of [settingsButton, overviewButton]) {
    if (!button) continue;
    button.disabled = !!active?.stop;
    button.textContent = active ? "Stop" : button === overviewButton && !canLookUp() ? "Set up TMDB" : "Check collections";
  }
}

export async function checkCollections(button, { refresh = () => {} } = {}) {
  const overview = button.id === "collections-check";
  const note = overview ? $("#collections-note") : $("#collection-note");
  if (!note) return;
  if (active) {
    active.stop = true;
    active.message = "Stopping after the current request…";
    paintCollectionScanControls();
    return;
  }
  if (!canLookUp()) {
    note.textContent = lookupHelp("check collections");
    return;
  }
  const job = { stop: false, message: "Checking collection metadata…" };
  active = job;
  lastMessage = "";
  paintCollectionScanControls();
  if (overviewActive()) refresh();
  try {
    const result = await scanCollectionMetadata(raw(), {
      shouldStop: () => job.stop || !note.isConnected || (overview ? !overviewActive() : ui.view !== "settings"),
      onProgress: ({ attempted, failed }) => {
        if (!job.stop) {
          job.message = "Checking collection metadata · " + attempted + (attempted === 1 ? " request" : " requests") + (failed ? " · " + failed + " unavailable" : "") + "…";
          paintCollectionScanControls();
          // Reveal cached results progressively without repainting on every API response.
          if (overviewActive() && attempted % 8 === 0) refresh();
        }
      },
    });
    lastMessage = result.errorLimit ? "Paused after repeated TMDB errors. Try again later. "
      : result.stopped ? "Stopped. " : result.capped ? "Run limit reached. Check again to continue. "
      : result.failed ? result.failed + (result.failed === 1 ? " request unavailable. " : " requests unavailable. ") + "Try again later. " : "";
  } catch {
    lastMessage = "Collection check interrupted. Try again. ";
  } finally {
    active = null;
    if (overviewActive()) refresh();
    paintCollectionScanControls();
  }
}
