import { popup, tool } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { importMatches, importTitleKey, importedTitle, missingImportPatch } from "../core/import-match.js";
import { appState, editor, syncState } from "../core/state.js";
import { render } from "../core/navigation.js";
import { toast } from "../components/toast.js";
import { detailsFrom, tmdb } from "../services/tmdb.js";
import { safeImg } from "../core/validation.js";
import { transaction, saveList, saveRepair } from "../services/writes.js";
import { canWriteStore } from "../core/storage.js";
import { undoClosed } from "./undo.js";
import { snapshot } from "../services/backups.js";
import { sync, syncOn, syncing } from "../services/sync.js";
import { canLookUp, lookupHelp, lookupPause } from "../services/film-access.js";

let busy = false;
// Watchlist titles only when they came from Letterboxd; others were chosen by hand.
const eligible = e => (!e.wl || e.lbTitle) && !e.tmdb && e.title && e.year;
const AT_ONCE = 40;
const status = msg => { const n = $("#import-repair-note"); if (n) n.textContent = msg; };
const pause = ms => new Promise(r => setTimeout(r, ms));

async function findMatch(entry) {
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
  return match || null;
}
async function lookup(entry) {
  const tv = entry.kind === "tv", kind = tv ? "tv" : "movie", match = await findMatch(entry);
  if (!match) return null;
  const d = await tmdb("/" + kind + "/" + match.id, {
    append_to_response: tv ? "credits,aggregate_credits,external_ids" : "credits,external_ids",
  });
  if (Number(d.id) !== match.id) return null;
  return detailsFrom(d, tv);
}

// The manual repair only touches unlinked diary entries. The automatic run
// is restricted to newly imported IDs. Stage all matches before committing.
export async function repairImported(ids = null, listIds = null) {
  if (busy) { toast("A metadata repair is already running. Retry remaining entries in Settings."); return; }
  if (!canLookUp()) { status(lookupHelp("repair entries")); toast(lookupHelp("repair entries")); return; }
  if (!canWriteStore()) { status("This tab cannot safely write to the diary. Reload the active tab."); return; }
  busy = true;
  const config = appState.config;
  let updated = 0, checked = 0, kept = false;
  try {
    if (ids) {
      await undoClosed();
      if (appState.config !== config || !appState.store) return;
      // Nothing left means the import was undone.
      if (![...appState.store.entries.filter(e => ids.includes(e.id)), ...appState.store.lists.filter(l => listIds?.includes(l.id))].length) return;
    }
    if (!ids && syncOn()) {
      if (syncing) { status("Sync in progress. Try again when it finishes."); return; }
      await sync();
      if (appState.config !== config || !appState.store) return;
      if (syncState.failed) { status("Sync failed. Resolve sync before repairing."); return; }
    }
    const selected = ids && new Set(ids);
    const jobs = appState.store.entries.filter(e => eligible(e) && (!selected || selected.has(e.id))).map(e => structuredClone(e));
    const listWork = () => appState.store.lists.filter(l => !l.rule && (!listIds || listIds.includes(l.id)) && l.items?.some(x => !x.tmdb && x.title && x.year));
    if (!jobs.length && !(ids ? listIds?.length : listWork().length)) { status("No unlinked entries with a release year to repair."); toast("No unlinked entries with a release year to repair."); return; }
    const cache = new Map(), staged = [];
    let errors = 0;
    // Saved a few at a time, so closing the app part-way through a large import keeps what was found.
    async function save() {
      if (syncOn()) {
        while (syncing && appState.config === config) await pause(200);
        if (appState.config !== config) return false;
        await sync();
        if (syncState.failed || appState.config !== config) { status("Sync failed. Titles found so far are saved."); return false; }
      }
      if (!canWriteStore()) { status("Diary changed in another tab. Titles found so far are saved."); return false; }
      const current = new Map(appState.store.entries.map(e => [e.id, e]));
      const changes = staged.splice(0).map(({ before, metadata }) =>
        missingImportPatch(before, current.get(before.id), metadata, editor.draft?.id)).filter(Boolean);
      if (!changes.length) return true;
      if (!kept) snapshot(appState.store, "Before missing metadata repair");
      kept = true;
      if (!transaction(() => changes.forEach(e => saveRepair(e, Number(e.u) || 0)))) {
        status("Could not save repairs. This device may be out of storage."); return false;
      }
      updated += changes.length;
      render();
      return true;
    }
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
      if (staged.length >= AT_ONCE && !(await save())) return;
    }
    if (appState.config !== config) return;
    if (staged.length && !(await save())) return;
    if (errors < 3) await linkLists(listWork(), config);
    if (appState.config !== config) return;
    const left = appState.store.entries.filter(e => eligible(e) && (!selected || selected.has(e.id))).length;
    const message = "Linked " + updated + " entries · " + left + " unlinked with a release year remaining.";
    status(message);
    toast(message);
  } catch {
    status("Repair stopped. Check your connection and try again.");
    toast("Repair stopped. Try again in Settings.");
  } finally { busy = false; }
}

// Films on imported lists, from the library where it has them and from TMDB otherwise.
async function linkLists(lists, config) {
  const key = x => x.kind + "|" + importTitleKey(x.title) + "|" + x.year, found = new Map(), wanted = new Map();
  const open = x => !x.tmdb && x.title && x.year;
  for (const e of appState.store.entries) if (e.tmdb && e.title && e.year) for (const x of [e, ...(e.lbTitle ? [{ kind: "film", title: e.lbTitle, year: e.lbYear }] : [])]) found.set(key(x), { tmdb: e.tmdb, po: e.po });
  for (const l of lists) for (const x of l.items) if (open(x) && !found.has(key(x))) wanted.set(key(x), x);
  const save = () => {
    if (!canWriteStore()) return false;
    const changed = appState.store.lists.filter(l => lists.some(x => x.id === l.id) && l.items?.some(x => open(x) && found.get(key(x))));
    return !changed.length || transaction(() => changed.forEach(l => saveList({ ...l, items: l.items.map(x => {
      const hit = open(x) && found.get(key(x));
      return hit ? { ...x, tmdb: hit.tmdb, po: x.po || hit.po || "" } : x;
    }) }, true)));
  };
  let n = 0, errors = 0;
  for (const [k, x] of wanted) {
    if (appState.config !== config) return;
    status("Checking list films, " + (++n) + " of " + wanted.size + " · " + x.title);
    try {
      const m = await findMatch(x);
      if (m) found.set(k, { tmdb: m.id, po: safeImg(m.poster_path) });
      errors = 0;
      await lookupPause(180);
    } catch { if (++errors >= 3) break; await pause(800); }
    if (n % AT_ONCE === 0 && !save()) return;
  }
  if (save()) render();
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
