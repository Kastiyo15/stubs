import { splitConfiguration, joinConfiguration } from "./preference-store.js";
import { toast } from "../components/toast.js";
import { setImportant } from "./cached-details.js";
import { BLANKCFG, CFG, LS } from "./constants.js";
import { activeLibrary, LIBRARY_KEY, libraryChanged } from "./library-scope.js";
import { changesBetween, choose, connect, emptyDiary, fingerprint, newId, NOTE_ROOM, noteKey, noteText, parseDiary, readDiary, readNote,
  readSaved, readStamp, stamped, writeChecked, writeSaved } from "./library-store.js";
import { appState } from "./state.js";

import { refreshMySpace, mySpaceAccountChanged } from "../myspace/stubs.js";

let baseline, invalid = false, changed = false, held = false, pending = false, release, onReady = () => {}, onStatus = () => {};
// The larger storage. `db` stays null while this browser can't use it, and then
// everything works as it did before FIX-5A.
let db = null, headNow = null, rev = 0, id = "", plain, stopped = false, noteNow = null;
let plan = null, locked = false, preparing = false, unmoved = "", failing = false, unnoted = false;
let confirmed = null, wanted = null, writing = null, retryTimer = 0, stoppedNow = Promise.resolve();
// Set by the app: keep(data, label) puts a copy in Backups, splitBase and dropBase
// look after the record of what was last synced, and notice(kind) tells the person.
let hooks = { keep: async () => {}, splitBase: async () => {}, dropBase: async () => {}, notice() {} };
export const connectStore = (given) => { hooks = { ...hooks, ...given }; };
const NOTE = noteKey(activeLibrary);
const LOCK = "myspace.stubs.diary.v1";
const locks = () => globalThis.location?.protocol === "file:" ? null : globalThis.navigator?.locks;
export function storeWriteStatus(includeFallback = true) {
  if(invalid) return "Diary storage is unreadable. Export a backup or recover it before editing.";
  if(locked) return "Stubs can’t reach its storage, so this is an older copy and can’t be edited. Close Stubs completely, then open it again.";
  if(changed) return "This diary changed in another tab. Keep any unfinished drafts, then reload this tab before editing.";
  if(failing && stopped) return "Your latest changes aren’t stored yet. Keep Stubs open, or export a backup from Settings.";
  if(locks() && !held) return "Another Stubs tab may be editing. Close it to enable saving here.";
  if(includeFallback && !locks()) return "This browser lacks cross-tab locking. Edit in one Stubs tab at a time.";
  return "";
}
function status() { onStatus(storeWriteStatus()); }
const untouched = () => localStorage.getItem(LS) === baseline && localStorage.getItem(NOTE) === noteNow;
export function canWriteStore() {
  if(invalid || locked || preparing || changed || libraryChanged() || (locks() && !held)) return false;
  try { if(untouched()) return true; } catch {}
  changed = true; status(); return false;
}
// The lock is held. Put right anything found while opening, then allow edits.
async function ready() {
  if(plan) {
    const now = plan;
    plan = null;
    if(now.keep || now.dropBase) {
      preparing = true;
      try {
        for(const [data, label] of now.keep || []) await hooks.keep(data, label);
        if(now.dropBase) await hooks.dropBase();
      } catch {}
      preparing = false;
    }
    if(!canWriteStore()) return;
    if(stopped) stoppedNow = hooks.splitBase().catch(() => {});
    if(stopped && !readNote(noteNow)?.stopped) mark({ stopped: true, since: Date.now(), rev, id });
    if(now.resave === "both") persist();
    else if(now.resave === "main") commit(appState.store);
    if(now.move) void move(now.move);
    if(now.notice) hooks.notice(now.notice);
  }
  if(canWriteStore()) onReady();
}
function acquire() {
  if(!locks() || held || pending || invalid || changed || libraryChanged()) return;
  pending = true;
  locks().request(LOCK,{ifAvailable:true},async lock=>{
    pending = false;
    if(!lock) { status(); return; }
    held = true;
    status();
    void ready();
    await new Promise(resolve => {release=resolve;});
    held=false; release=undefined; status();
  }).catch(()=>{pending=false; status();});
}
export function initStoreCoordination(ready, update) {
  onReady=ready; onStatus=update;
  // Another tab opened or closed an account library. Reload rather than keep
  // showing (or saving into) a library that is no longer the open one.
  // Hide it at once and give up the editing lock, but reload only when visible
  // and after the tab that switched has reopened with the lock, so that tab can
  // keep editing.
  const holder=async()=>(await locks()?.query())?.held.find(l=>l.name===LOCK)?.clientId;
  let leaving=false;
  const leaveOldLibrary=async()=>{
    if(leaving || !libraryChanged()) return;
    leaving=true;
    document.documentElement.style.visibility="hidden";
    if(release) {held=false; release();}
    try {
      const before=await holder(), until=Date.now()+8000;
      for(let now=before; (!now || now===before) && Date.now()<until; now=await holder()) await new Promise(done=>setTimeout(done,150));
    } catch {}
    const reload=()=>{ if(!document.hidden) location.reload(); };
    document.addEventListener("visibilitychange",reload);
    reload();
  };
  window.addEventListener("pageshow",leaveOldLibrary);
  window.addEventListener("storage",e=>{
    if(e.key===LIBRARY_KEY || e.key===null) leaveOldLibrary();
    if((e.key===LS || e.key===NOTE || e.key===null) && e.storageArea===localStorage) {
      try { if(!untouched()) changed=true; } catch { changed=true; }
      status();
    }
  });
  window.addEventListener("beforeunload",e=>{ if(stopped && unnoted && writing) e.preventDefault(); });
  window.addEventListener("focus",acquire);
  window.addEventListener("pageshow",acquire);
  window.addEventListener("pagehide",()=>{ if(release) {held=false; release();} });
  document.addEventListener("visibilitychange",()=>{if(!document.hidden) acquire();});
  if(locks()) { status(); acquire(); }
  else { status(); void ready(); }
}

// Without the larger storage: exactly as before FIX-5A.
function loadStore() {
  try {
    baseline = localStorage.getItem(LS);
    noteNow = localStorage.getItem(NOTE);
    return take(choose({ stored: null, text: baseline, note: readNote(noteNow) }));
  } catch (e) {
    invalid = true;
    return emptyDiary();
  }
}
function take(found) {
  rev = found.rev;
  id = found.id || "";
  plain = found.plain;
  stopped = !found.mirrored;
  locked = !!found.locked;
  invalid = !found.data;
  return found.data || emptyDiary();
}
// Reads only. Whatever needs writing waits in `plan` until this tab may edit.
async function openStore() {
  let stored = null;
  try {
    db = await connect(activeLibrary);
    stored = await readSaved(db);
    headNow = stored.head;
  } catch { db = null; stored = null; }
  if (!stored) return loadStore();
  try {
    baseline = localStorage.getItem(LS);
    noteNow = localStorage.getItem(NOTE);
  } catch { invalid = true; return emptyDiary(); }
  const found = choose({ stored, text: baseline, note: readNote(noteNow) }), data = take(found);
  confirmed = copyOf(stored.saved ? readDiary(stored.saved.data) : emptyDiary());
  if (invalid) return data;
  if (found.move) { found.move = { db, text: baseline }; db = null; }
  if (found.resave === "both") rev = Math.max(rev, headNow?.rev || 0);
  plan = found;
  return data;
}
async function move({ db: target, text }) {
  const source = parseDiary(text), first = { rev: rev + 1, id: newId() };
  rev = first.rev;
  try {
    headNow = await writeChecked(target, { ...first, mirrored: true, plain: readStamp(text) ? undefined : fingerprint(text), unstamped: !readStamp(text), data: source }, headNow);
  } catch (e) {
    unmoved = e?.code === "mismatch" ? "mismatch" : "failed";
    target.close();
    return status();
  }
  if (!canWriteStore()) return target.close();
  db = target;
  confirmed = copyOf(source);
  if (!readStamp(text)) plain = fingerprint(text);
  if (localStorage.getItem(LS) === text) id = first.id;
  else commit(appState.store); // edited while it was moving
  mark({ rev });
  status();
}

const copyOf = ({ entries, lists, tomb }) => ({ entries: [...entries], lists: [...lists], tomb: { ...tomb } });
function mark(note) {
  const text = noteText(note);
  try { setImportant(NOTE, text); noteNow = text; return true; } catch { return false; }
}
// The old copy is full. Saves carry on without it, so an older version must no
// longer compare it with what was last synced: it would send old details back.
function stopOld() {
  stopped = true;
  stoppedNow = hooks.splitBase().catch(() => {});
  hooks.notice("stopped");
}
function noteChanges() {
  const changes = changesBetween(confirmed, appState.store), about = { stopped: true, since: readNote(noteNow)?.since || Date.now(), rev, id };
  const text = changes && noteText({ ...about, changes });
  unnoted = !text || text.length > NOTE_ROOM || !mark({ ...about, changes });
  if (unnoted) mark({ ...about, tooBig: true });
}

function persist() {
  try {
    if (!canWriteStore()) { toast(storeWriteStatus() || "This diary cannot be saved safely."); return false; }
    const { store } = appState, next = { rev: rev + 1, id: newId() };
    if (!stopped) {
      // Libraries that never moved keep the exact format older versions wrote.
      const text = rev || db ? stamped(next, store) : JSON.stringify(store);
      try {
        setImportant(LS, text);
        baseline = text;
        if (rev || db) ({ rev, id } = next);
        if (readNote(noteNow)?.stopped) mark({ rev });
      } catch (e) {
        if (!db) throw e;
        if (baseline !== null && !readStamp(baseline)) plain = fingerprint(baseline);
        stopOld();
      }
    }
    if (stopped) {
      if (!db) throw Error("No storage");
      ({ rev, id } = next);
      noteChanges();
    }
    if (db) commit(store);
    refreshMySpace();
    return true;
  } catch (e) {
    toast("Couldn’t save to this browser’s storage. Export a backup now.");
    return false;
  }
}
// Only the newest save matters, so ones that arrive while writing replace each other.
function commit(store) {
  wanted = { rev, id: (id ||= newId()), mirrored: !stopped, plain, data: copyOf(store) };
  clearTimeout(retryTimer);
  writing ??= drain().finally(() => { writing = null; });
}
async function drain() {
  while (wanted) {
    const now = wanted;
    wanted = null;
    try {
      // Safari can drop the connection while Stubs is in the background.
      try { headNow = await writeSaved(db, now, headNow); }
      catch (e) {
        if (e?.code === "changed") throw e;
        const fresh = await connect(activeLibrary);
        try { db.close(); } catch {}
        db = fresh;
        headNow = await writeSaved(db, now, headNow);
      }
      const again = failing;
      failing = false;
      confirmed = now.data;
      if (stopped && !wanted) { unnoted = false; if (!changed && untouched()) mark({ stopped: true, since: readNote(noteNow)?.since || Date.now(), rev: now.rev, id: now.id }); }
      if (again) status();
    } catch (e) {
      if (e?.code === "changed") { changed = true; return status(); }
      wanted ||= now;
      failing = true;
      status();
      retryTimer = setTimeout(() => { if (wanted && !writing && !changed) writing = drain().finally(() => { writing = null; }); }, 5000);
      return;
    }
  }
}
// Resolves true once the diary would survive the browser closing. Anything that
// records what has been synced must wait for this.
async function stored() {
  if (!db) return true;
  await stoppedNow;
  await writing;
  return !changed && !(failing && stopped);
}
// For Settings and problem reports.
const storeInfo = () => ({
  place: db ? "large" : "small", old: stopped ? "stopped" : "current", since: readNote(noteNow)?.since, unmoved, failing, locked,
});
// Counts for MySpace: undefined when this tab can't be sure it has the latest.
function savedEntries() {
  if (canWriteStore()) return baseline === null && !stopped ? null : appState.store.entries;
  if (stopped || locked) return undefined;
  const text = localStorage.getItem(LS);
  return text === null ? null : parseDiary(text)?.entries ?? null;
}

// TMDB gives out 32-character keys and long tokens. Browsers used to fill a login
// password into this box, so anything else is never kept or sent.
const isTmdbKey = (key) => /^[0-9a-f]{32}$/i.test(key) || /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(key);

function loadCfg() {
  try {
    const saved = JSON.parse(localStorage.getItem(CFG) || "{}");
    if (saved.tmdb && !isTmdbKey(String(saved.tmdb).trim())) {
      saved.tmdb = "";
      try { localStorage.setItem(CFG, JSON.stringify(saved)); } catch {}
    }
    return joinConfiguration(splitConfiguration({ ...BLANKCFG, ...saved }));
  } catch (e) {
    return Object.assign({}, BLANKCFG);
  }
}

function saveCfg() {
  try {
    localStorage.setItem(CFG, JSON.stringify(joinConfiguration(splitConfiguration(appState.config))));
    mySpaceAccountChanged();
    return true;
  } catch {
    return false;
  }
}

export { isTmdbKey, loadCfg, loadStore, openStore, persist, saveCfg, savedEntries, stored, storeInfo };
