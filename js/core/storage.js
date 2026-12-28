import { splitConfiguration, joinConfiguration } from "./preference-store.js";
import { toast } from "../components/toast.js";
import { setImportant } from "./cached-details.js";
import { BLANKCFG, CFG, LS } from "./constants.js";
import { LIBRARY_KEY, libraryChanged } from "./library-scope.js";
import { appState } from "./state.js";

import { refreshMySpace, mySpaceAccountChanged } from "../myspace/stubs.js";

let baseline, invalid = false, changed = false, held = false, pending = false, release, onReady = () => {}, onStatus = () => {};
const LOCK = "myspace.stubs.diary.v1";
const locks = () => globalThis.location?.protocol === "file:" ? null : globalThis.navigator?.locks;
export function storeWriteStatus(includeFallback = true) {
  if(invalid) return "Diary storage is unreadable. Export a backup or recover it before editing.";
  if(changed) return "This diary changed in another tab. Keep any unfinished drafts, then reload this tab before editing.";
  if(locks() && !held) return "Another Stubs tab may be editing. Close it to enable saving here.";
  if(includeFallback && !locks()) return "This browser lacks cross-tab locking. Edit in one Stubs tab at a time.";
  return "";
}
function status() { onStatus(storeWriteStatus()); }
export function canWriteStore() {
  if(invalid || changed || libraryChanged() || (locks() && !held)) return false;
  try { if(localStorage.getItem(LS) === baseline) return true; } catch {}
  changed = true; status(); return false;
}
function acquire() {
  if(!locks() || held || pending || invalid || changed || libraryChanged()) return;
  pending = true;
  locks().request(LOCK,{ifAvailable:true},async lock=>{
    pending = false;
    if(!lock) { status(); return; }
    held = true;
    status();
    if(canWriteStore()) onReady();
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
    if((e.key===LS || e.key===null) && e.storageArea===localStorage) {
      try { if(localStorage.getItem(LS)!==baseline) changed=true; } catch { changed=true; }
      status();
    }
  });
  window.addEventListener("focus",acquire);
  window.addEventListener("pageshow",acquire);
  window.addEventListener("pagehide",()=>{ if(release) {held=false; release();} });
  document.addEventListener("visibilitychange",()=>{if(!document.hidden) acquire();});
  if(locks()) { status(); acquire(); }
  else { status(); if(canWriteStore()) onReady(); }
}

function loadStore() {
  try {
    baseline = localStorage.getItem(LS);
    const s = JSON.parse(baseline === null ? "{}" : baseline);
    if(!s || typeof s !== "object" || Array.isArray(s) || (baseline !== null && (!Array.isArray(s.entries) || (s.lists !== undefined && !Array.isArray(s.lists)) || (s.tomb !== undefined && (!s.tomb || typeof s.tomb !== "object" || Array.isArray(s.tomb)))))) throw Error("Invalid diary");
    return {
      entries: Array.isArray(s.entries) ? s.entries : [],
      lists: Array.isArray(s.lists) ? s.lists.filter((l) => l && l.id) : [],
      tomb: s.tomb && typeof s.tomb === "object" ? s.tomb : {},
    };
  } catch (e) {
    invalid = true;
    return { entries: [], lists: [], tomb: {} };
  }
}

function persist() {
  try {
    if (!canWriteStore()) { toast(storeWriteStatus() || "This diary cannot be saved safely."); return false; }
    const next = JSON.stringify(appState.store);
    setImportant(LS, next);
    baseline = next;
    refreshMySpace();
    return true;
  } catch (e) {
    toast("Couldn’t save to this browser’s storage. Export a backup now.");
    return false;
  }
}

function loadCfg() {
  try {
    return joinConfiguration(splitConfiguration({...BLANKCFG,...JSON.parse(localStorage.getItem(CFG)||"{}")}));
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

export { loadCfg, loadStore, persist, saveCfg };
