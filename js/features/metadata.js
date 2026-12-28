import { fillLocation } from "../core/title-location.js";
import { countdown } from "../components/finishing.js";
import { toast } from "../components/toast.js";
import { TAGS } from "../core/constants.js";
import { castKey, creditsFor, needsCast, updateCast } from "../core/credits.js";
import { $ } from "../core/dom.js";
import { uid } from "../core/format.js";
import { candidateTitle, libraryMatch } from "../core/title-candidates.js";
import { norm, raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { seasonInfo } from "../core/season-data.js";
import { appState, editor, ui, viewState } from "../core/state.js";
import { missing } from "./library-manager.js";
import { paintGenres, paintKind, paintTags, readForm } from "./review-editor.js";
import { paintSeasons, refreshSeasons } from "./seasons.js";
import { openDetail } from "./title-details.js";
import { scorePath } from "../services/scores.js";
import { detailsFrom, tmdb } from "../services/tmdb.js";
import { saveEntry, transaction } from "../services/writes.js";

const enriching = new Set();

async function enrichEntry(id, quiet, watchlistAddition = false) {
  if (!appState.config.tmdb.trim() || enriching.has(id)) return false;
  const e0 = raw().find((x) => x.id === id);
  if (!e0 || !e0.tmdb) return false;
  enriching.add(id);
  try {
    const tv = e0.kind === "tv",
      d = await tmdb("/" + (tv ? "tv" : "movie") + "/" + e0.tmdb, {
        append_to_response: tv ? "credits,aggregate_credits,external_ids" : "credits,external_ids",
      });
    const cur = raw().find((x) => x.id === id);
    if (!cur || cur.tmdb !== e0.tmdb || cur.kind !== e0.kind) return false;
    const o = detailsFrom(d, tv),
      m = Object.assign({}, cur);
    let ch = fillLocation(m, o);
    if (updateCast(m, creditsFor(d, tv))) ch = true;
    for (const k of ["genres", "directors"])
      if (!cur[k].length && o[k].length) {
        m[k] = o[k];
        ch = true;
      }
    for (const k of ["imdb", "bd", "po"])
      if (!cur[k] && o[k]) {
        m[k] = o[k];
        ch = true;
      }
    for (const k of ["ns", "runtime", "year"])
      if (!cur[k] && o[k]) {
        m[k] = o[k];
        ch = true;
      }
    if (!ch || !saveEntry(m)) return false;
    if (!quiet) {
      // Watchlist enrichment does not affect the Discover taste profile. The
      // newly added title has already been removed from the live feed.
      if (!watchlistAddition || ui.view !== "discover") render();
      if (editor.sheetKind === "detail" && editor.detail && editor.detail.id === id) openDetail(id);
    }
    return true;
  } catch (err) {
    return false;
  } finally {
    enriching.delete(id);
  }
}

function addWl(c, { undo = !editor.sheetKind } = {}) {
  if (libraryMatch(c, raw())) { toast("Already in your library."); return false; }
  const e = {
    ...candidateTitle(c),
    id: uid(),
    wl: true,
    added: Date.now(),
  };
  if (!saveEntry(e)) return false;
  const saved = appState.store.entries.find((x) => x.id === e.id);
  if (undo) {
    const msg = $("#change-undo");
    viewState.undoTime = Date.now();
    msg.hidden = false;
    msg.querySelector("span").textContent = "Added to Watchlist";
    countdown(msg, 12000);
    clearTimeout(viewState.undoTimer);
    viewState.undoTimer = setTimeout(() => (msg.hidden = true), 12000);
    let expected = saved.u;
    msg.querySelector("button").onclick = () => {
      msg.hidden = true;
      if (appState.store.entries.find((x) => x.id === e.id)?.u !== expected)
        return toast("This item changed. Undo cancelled.");
      if (
        transaction(() => {
          appState.store.entries = appState.store.entries.filter((x) => x.id !== e.id);
          appState.store.tomb[e.id] = Date.now();
        })
      ) {
        render();
        toast("Addition undone.");
      }
    };
    enrichEntry(e.id, false, true).then((ok) => {
      if (ok) {
        const cur = appState.store.entries.find((x) => x.id === e.id);
        if (cur?.wl && cur.title === saved.title && !cur.note && !cur.tags?.length)
          expected = cur.u;
      }
    });
  } else enrichEntry(e.id, false, true);
  return true;
}

async function autoFill() {
  const d0 = editor.draft;
  if (!d0) return;
  if (!d0.tmdb || !appState.config.tmdb.trim()) return refreshSeasons(d0);
  const originalId = d0.tmdb,
    originalKind = d0.kind;
  if ((d0.genres.length || d0.cast.length || d0.directors.length) && d0.countries.length && d0.originalLanguage) return refreshSeasons(d0);
  try {
    const tv = d0.kind === "tv",
      d = await tmdb("/" + (tv ? "tv" : "movie") + "/" + d0.tmdb, {
        append_to_response: tv ? "credits,aggregate_credits,external_ids" : "credits,external_ids",
      });
    if (editor.draft !== d0 || d0.tmdb !== originalId || d0.kind !== originalKind) return;
    const o = detailsFrom(d, tv),
      clean = JSON.stringify(readForm()) === d0._snap;
    updateCast(d0, creditsFor(d, tv));
    fillLocation(d0, o);
    for (const k of ["genres", "directors"])
      if (!d0[k].length) d0[k] = o[k];
    for (const k of ["imdb", "bd", "po", "ns"]) if (!d0[k] && o[k]) d0[k] = o[k];
    const fy = $("#f-year"),
      fr = $("#f-run");
    if (fy && !fy.value && o.year) fy.value = o.year;
    if (fr && !fr.value && o.runtime) fr.value = o.runtime;
    if (tv && !seasonInfo(d0, d)) refreshSeasons(d0, true);
    paintKind();
    paintGenres();
    for (const k in TAGS) paintTags(k);
    paintSeasons();
    if (clean) d0._snap = JSON.stringify(readForm());
  } catch (e) {
    if (editor.draft === d0 && d0.tmdb === originalId) refreshSeasons(d0, true);
  }
}

let enrichBusy = false;

async function enrichAll() {
  const n = $("#enrich-note");
  if (enrichBusy || !n) return;
  if (!appState.config.tmdb.trim()) {
    n.textContent = "Add a TMDB API key first.";
    return;
  }
  const todo = raw()
    .filter((e) => e.tmdb && missing(e).length)
    .sort((a, b) => Number(!b.countries.length || !b.originalLanguage) - Number(!a.countries.length || !a.originalLanguage))
    .slice(0, 200);
  if (!todo.length) {
    n.textContent = "Nothing to fill in.";
    return;
  }
  enrichBusy = true;
  let done = 0,
    i = 0;
  for (const e of todo) {
    i++;
    const x = $("#enrich-note");
    if (x) x.textContent = "Filling in " + i + " of " + todo.length + "…";
    if (await enrichEntry(e.id, true)) done++;
    await new Promise((r) => setTimeout(r, 200));
  }
  enrichBusy = false;
  render();
  const x = $("#enrich-note");
  if (x) x.textContent = "Updated " + done + " of " + todo.length + " titles.";
}

function castQueue() {
  const jobs = new Map();
  for (const e of raw()) if (needsCast(e)) jobs.set(castKey(e), e);
  return [...jobs.values()];
}

let castBusy = false;

async function fillCast(button) {
  const note = $("#cast-note");
  if (castBusy || !note) return;
  if (!appState.config.tmdb.trim()) {
    note.textContent = "Save your TMDB key first.";
    return;
  }
  const jobs = castQueue();
  if (!jobs.length) {
    note.textContent = "All linked titles have been checked.";
    return;
  }
  castBusy = true;
  let stop = false,
    done = 0,
    failed = 0,
    errors = 0;
  button.textContent = "Stop";
  button.onclick = () => {
    stop = true;
    button.disabled = true;
  };
  try {
    for (const job of jobs) {
      if (stop || !note.isConnected || ui.view !== "settings") break;
      note.textContent =
        "Checking " + (done + failed + 1) + " of " + jobs.length + " · " + job.title;
      let credits;
      try {
        const tv = job.kind === "tv",
          d = await tmdb(scorePath(job), {
            append_to_response: tv ? "credits,aggregate_credits" : "credits",
          });
        credits = creditsFor(d, tv);
        errors = 0;
      } catch {
        failed++;
        if (++errors >= 3) break;
        continue;
      }
      const edits = appState.store.entries
        .filter((x) => castKey(x) === castKey(job))
        .map(norm)
        .filter((e) => updateCast(e, credits));
      if (edits.length && !transaction(() => edits.forEach((e) => saveEntry(e, true)))) {
        note.textContent =
          "Storage full. Earlier changes were saved. Export a backup before retrying.";
        return;
      }
      if (credits.complete) done++;
      else failed++;
      await new Promise((r) => setTimeout(r, 200));
    }
    note.textContent =
      done +
      " updated · " +
      castQueue().length +
      " left to check. " +
      (failed ? failed + " unavailable. Retry later." : "");
  } finally {
    button.onclick = null;
    button.disabled = false;
    button.textContent = "Update cast";
    castBusy = false;
    if (ui.view !== "settings") render();
  }
}

export { addWl, autoFill, castBusy, castQueue, enrichAll, enrichEntry, fillCast };
