import { toast } from "../components/toast.js";
import { BLANKCFG, CFG, LS } from "./constants.js";
import { appState } from "./state.js";

function loadStore() {
  try {
    const s = JSON.parse(localStorage.getItem(LS) || "{}");
    return {
      entries: Array.isArray(s.entries) ? s.entries : [],
      lists: Array.isArray(s.lists) ? s.lists.filter((l) => l && l.id) : [],
      tomb: s.tomb && typeof s.tomb === "object" ? s.tomb : {},
    };
  } catch (e) {
    return { entries: [], lists: [], tomb: {} };
  }
}

function persist() {
  try {
    localStorage.setItem(LS, JSON.stringify(appState.store));
    return true;
  } catch (e) {
    toast("Couldn’t save to this browser’s storage. Export a backup now.");
    return false;
  }
}

function loadCfg() {
  try {
    return Object.assign({}, BLANKCFG, JSON.parse(localStorage.getItem(CFG) || "{}"));
  } catch (e) {
    return Object.assign({}, BLANKCFG);
  }
}

function saveCfg() {
  try {
    localStorage.setItem(CFG, JSON.stringify(appState.config));
    return true;
  } catch {
    return false;
  }
}

export { loadCfg, loadStore, persist, saveCfg };
