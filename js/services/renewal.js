// TMDB lets its information be kept for six months. Titles in a library stay for
// years, so while Stubs is open each one is looked up again about every four
// months: what TMDB alone supplies is brought up to date, and artwork TMDB has
// removed is replaced. Nothing a person can type or choose is changed.
import { tool } from "../components/dialog.js";
import { IMG } from "../core/constants.js";
import { scopedKey } from "../core/library-scope.js";
import { PER_DAY, dayOf, dueTitles, linked, lookupName, renewed } from "../core/renewal.js";
import { appState, editor } from "../core/state.js";
import { canWriteStore } from "../core/storage.js";
import { safeImg } from "../core/validation.js";
import { canLookUp } from "./film-access.js";
import { tmdb } from "./tmdb.js";
import { saveEntry, saveList, transaction } from "./writes.js";

const KEY = scopedKey("renewed");

function readDates() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    if (v && v.at && typeof v.at === "object") return { day: Number(v.day) || 0, used: Number(v.used) || 0, at: v.at };
  } catch {}
  return { day: 0, used: 0, at: {} };
}
const loads = (path, size) => new Promise((done) => {
  const img = new Image();
  img.onload = () => done(true);
  img.onerror = () => done(false);
  img.src = IMG + size + path;
});
// Artwork saved for this title that TMDB has taken down. Only believed when the
// title's current picture does load, so a blocked or failing connection changes nothing.
async function missingArtwork(store, key, data) {
  const gone = new Set(), rows = [...store.entries, ...store.lists.flatMap((l) => l.items || [])].filter((x) => linked(x) && lookupName(x) === key);
  for (const [field, current, size] of [["po", safeImg(data.poster_path), "w92"], ["bd", safeImg(data.backdrop_path), "w300"]]) {
    if (!current) continue;
    for (const path of new Set(rows.map((x) => safeImg(x[field])).filter((p) => p && p !== current)))
      if (!(await loads(path, size)) && await loads(current, size)) gone.add(path);
  }
  return gone;
}
// Not while someone is editing, on another tab, offline or saving data.
const quiet = () => canLookUp() && !document.hidden && navigator.onLine !== false && !navigator.connection?.saveData &&
  !editor.sheetKind && !document.querySelector("dialog[open]") && canWriteStore();

// Renews one title. Resolves to how long to wait before the next, in milliseconds.
export async function renewNext(now = Date.now()) {
  if (!quiet()) return 30000;
  const dates = readDates();
  if (dates.day !== dayOf(now)) Object.assign(dates, { day: dayOf(now), used: 0 });
  const key = dates.used < PER_DAY && dueTitles(appState.store, dates.at, now)[0];
  if (!key) return 3600000;
  let data;
  try { data = await tmdb("/" + key, {}); }
  catch (e) { if (e.status !== 404) return 600000; } // 404: TMDB dropped the title, so there is nothing to renew.
  if (data && data.id !== Number(key.split("/")[1])) return 600000;
  const gone = data && await missingArtwork(appState.store, key, data);
  if (!quiet()) return 30000;
  const { entries, lists } = data ? renewed(appState.store, key, data, gone) : { entries: [], lists: [] };
  if ((entries.length || lists.length) && !transaction(() => {
    for (const e of entries) saveEntry(e, true);
    for (const l of lists) saveList(l, true);
  })) return 3600000;
  const known = new Set([...appState.store.entries, ...appState.store.lists.flatMap((l) => l.items || [])].filter(linked).map(lookupName));
  dates.at = Object.fromEntries(Object.entries({ ...dates.at, [key]: dayOf(now) }).filter(([k]) => known.has(k)));
  dates.used++;
  try { localStorage.setItem(KEY, JSON.stringify(dates)); } catch { return 3600000; }
  return 3000;
}
export function startRenewal(delay = 60000) {
  setTimeout(async () => startRenewal(await renewNext().catch(() => 600000)), delay);
}
