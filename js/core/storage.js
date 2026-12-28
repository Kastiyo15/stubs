import { splitConfiguration, joinConfiguration } from "./preference-store.js";
import { toast } from "../components/toast.js";
import { BLANKCFG, CFG, LS } from "./constants.js";
import { appState } from "./state.js";

import { refreshMySpace, mySpaceAccountChanged } from "../myspace/stubs.js";

let baseline, invalid = false, changed = false, held = false, pending = false, release, onReady = () => {}, onStatus = () => {};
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
  if(invalid || changed || (locks() && !held)) return false;
  try { if(localStorage.getItem(LS) === baseline) return true; } catch {}
  changed = true; status(); return false;
}
function acquire() {
  if(!locks() || held || pending || invalid || changed) return;
  pending = true;
  locks().request("myspace.stubs.diary.v1",{ifAvailable:true},async lock=>{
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
  window.addEventListener("storage",e=>{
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
    localStorage.setItem(LS, next);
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
