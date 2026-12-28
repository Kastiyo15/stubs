import { popup, tool } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { importMatches, importedTitle, missingImportPatch } from "../core/import-match.js";
import { appState, editor, syncState } from "../core/state.js";
import { render } from "../core/navigation.js";
import { toast } from "../components/toast.js";
import { detailsFrom, tmdb } from "../services/tmdb.js";
import { transaction, saveRepair } from "../services/writes.js";
import { canWriteStore } from "../core/storage.js";
import { snapshot } from "../services/backups.js";
import { sync, syncOn, syncing } from "../services/sync.js";
import { canLookUp, lookupHelp, lookupPause } from "../services/film-access.js";

let busy = false;
const eligible = e => !e.wl && !e.tmdb && e.title && e.year;
const status = msg => { const n = $("#import-repair-note"); if (n) n.textContent = msg; };
const pause = ms => new Promise(r => setTimeout(r, ms));

async function lookup(entry) {
  const tv = entry.kind === "tv", kind = tv ? "tv" : "movie";
  const query = importedTitle(entry);
  const path = "/search/" + kind;
  const params = { query, include_adult: "false" };
  const yearParams = { ...params, [tv ? "first_air_date_year" : "year"]: entry.year };
  // Scan small result sets in full; never auto-link from a truncated set.
  async function find(p) {
    const first = await tmdb(path, p);
    const pages = Math.max(1, Number(first.total_pages) || 1);
    if (pages > 4) return null;
    const rows = [...(first.results || [])];
    for (let page = 2; page <= pages; page++) {
      rows.push(...((await tmdb(path, { ...p, page })).results || []));
    }
    return importMatches(entry, rows);
  }
  const queries = [yearParams, params];
  if (query === "8½") queries.push({ ...yearParams, query: "8 1/2" }, { ...params, query: "8 1/2" });
  let match;
  for (const p of queries) {
    const matches = await find(p);
    if (matches && matches.length > 1) return null;
    if (matches?.length === 1) { match = matches[0]; break; }
  }
  if (!match) return null;
  const d = await tmdb("/" + kind + "/" + match.id, {
    append_to_response: tv ? "credits,aggregate_credits,external_ids" : "credits,external_ids",
  });
  if (Number(d.id) !== match.id) return null;
  return detailsFrom(d, tv);
}

// The manual repair only touches unlinked diary entries. The automatic run
// is restricted to newly imported IDs. Stage all matches before committing.
export async function repairImported(ids = null) {
  if (busy) { toast("A metadata repair is already running. Retry remaining entries in Settings."); return; }
  if (!canLookUp()) { status(lookupHelp("repair entries")); toast(lookupHelp("repair entries")); return; }
  if (!canWriteStore()) { status("This tab cannot safely write to the diary. Reload the active tab."); return; }
  busy = true;
  const config = appState.config;
  let updated = 0, checked = 0;
  try {
    if (!ids && syncOn()) {
      if (syncing) { status("Sync in progress. Try again when it finishes."); return; }
      await sync();
      if (appState.config !== config || !appState.store) return;
      if (syncState.failed) { status("Sync failed. Resolve sync before repairing."); return; }
    }
    const selected = ids && new Set(ids);
    const jobs = appState.store.entries.filter(e => eligible(e) && (!selected || selected.has(e.id))).map(e => structuredClone(e));
    if (!jobs.length) { status("No unlinked entries with a release year to repair."); toast("No unlinked entries with a release year to repair."); return; }
    const cache = new Map(), staged = [];
    let errors = 0;
    for (const e of jobs) {
      if (appState.config !== config) return;
      status("Checking " + (++checked) + " of " + jobs.length + " · " + e.title);
      try {
        const k = JSON.stringify([e.kind, importedTitle(e), e.year]);
        if (!cache.has(k)) { cache.set(k, await lookup(e)); await lookupPause(180); }
        const metadata = cache.get(k);
        if (metadata) staged.push({ before: e, metadata });
        errors = 0;
      } catch {
        if (++errors >= 3) break;
        await pause(800);
      }
    }
    if (appState.config !== config) return;
    // Pull the latest existing records again before applying any repairs.
    if (syncOn()) {
      while (syncing && appState.config === config) await pause(200);
      if (appState.config !== config) return;
      await sync();
      if (syncState.failed || appState.config !== config) { status("Sync failed. No repairs saved."); return; }
    }
    if (!canWriteStore()) { status("Diary changed in another tab. No repairs saved."); return; }
    const current = new Map(appState.store.entries.map(e => [e.id, e]));
    const changes = staged.map(({ before, metadata }) =>
      missingImportPatch(before, current.get(before.id), metadata, editor.draft?.id)).filter(Boolean);
    if (changes.length) {
      snapshot(appState.store, "Before missing metadata repair");
      if (!transaction(() => changes.forEach(e => saveRepair(e, Number(e.u) || 0)))) {
        status("Could not save repairs. No entries changed."); return;
      }
      updated = changes.length;
      render();
    }
    const left = appState.store.entries.filter(e => eligible(e) && (!selected || selected.has(e.id))).length;
    const message = "Linked " + updated + " entries · " + left + " unlinked with a release year remaining.";
    status(message);
    toast(message);
  } catch {
    status("Repair stopped. Check your connection and try again.");
    toast("Repair stopped. Try again in Settings.");
  } finally { busy = false; }
}

// Manual review stays in the existing editor; the user confirms the title and
// saves explicitly, including cases where search results have a different year.
export function reviewUnlinked(openEntry) {
  const rows = appState.store.entries.filter(eligible);
  if (!rows.length) return toast("No unlinked entries with a release year to review.");
  popup("Review unlinked films", '<p class="note">Choose an entry to search TMDB. Confirm the correct title and save it. Existing linked entries are excluded.</p>' +
    '<div class="preview-rows">' + rows.map(e =>
      '<button type="button" class="tool-row" data-repair-id="' + esc(e.id) +
      '"><span>' + esc(e.title) + '<small>' + esc(String(e.year)) +
      '</small></span><span>Review</span></button>').join("") + '</div>');
  tool.querySelectorAll("[data-repair-id]").forEach(b => b.onclick = () => {
    const id = b.dataset.repairId;
    tool.close();
    if (!appState.store.entries.some(e => e.id === id && eligible(e))) return toast("This entry is no longer unlinked.");
    openEntry(id);
  });
}
