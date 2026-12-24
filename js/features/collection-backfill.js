import { $ } from "../core/dom.js";
import { raw } from "../core/library.js";
import { appState, ui } from "../core/state.js";
import { collectionSnapshot, scanCollectionMetadata } from "../services/collections.js";

let busy = false, stop = false;
export function collectionScanNote(rows = raw()) {
  const s = collectionSnapshot(rows);
  const count = s.checked + " of " + s.linked + " linked films checked · " + s.ready + " / " + s.found + " collections loaded.";
  const pending = s.pending || s.freshCollections < s.found;
  return count + (pending ? " Check or refresh missing metadata (up to 200 requests per run)." : " Up to date.")
    + (s.unlinked ? " " + s.unlinked + " unlinked film " + (s.unlinked === 1 ? "entry" : "entries") + " skipped." : "")
    + (!s.persistent ? " Browser storage unavailable; new results may only last this session." : "");
}

export async function checkCollections(button) {
  const note = $("#collection-note");
  if (!note) return;
  if (busy) {
    stop = true;
    button.disabled = true;
    note.textContent = "Stopping after the current request…";
    return;
  }
  if (!appState.config.tmdb.trim()) {
    note.textContent = "Save your TMDB key first.";
    return;
  }
  busy = true;
  stop = false;
  button.textContent = "Stop";
  try {
    const result = await scanCollectionMetadata(raw(), {
      shouldStop: () => stop || !note.isConnected || ui.view !== "settings",
      onProgress: ({ attempted, failed }) => {
        if (!stop) note.textContent = "Checking collection metadata · " + attempted + " requests" + (failed ? " · " + failed + " unavailable" : "") + "…";
      },
    });
    const summary = collectionScanNote();
    const message = result.errorLimit ? "Paused after repeated TMDB errors. Try again later. "
      : result.stopped ? "Stopped. " : result.capped ? "Run limit reached. Check again to continue. "
      : result.failed ? result.failed + " requests unavailable. Try again later. " : "";
    if (note.isConnected) note.textContent = message + summary;
  } finally {
    busy = false;
    button.disabled = false;
    button.textContent = "Check collections";
    // If the user returned to Settings during the last request, refresh
    // that distinct note instead of leaving it stuck on an old count.
    const current = $("#collection-note");
    if (current && current !== note) {
      current.textContent = collectionScanNote();
      const currentButton = $('[data-act="check-collections"]');
      if (currentButton) {
        currentButton.disabled = false;
        currentButton.textContent = "Check collections";
      }
    }
  }
}
