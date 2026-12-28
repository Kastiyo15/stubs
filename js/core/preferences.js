import { toast } from "../components/toast.js";
import { $ } from "./dom.js";
import { ui } from "./state.js";
import { LEGACY_SORTS } from "./title-sort.js";
import { restoreFilters } from "./filter-memory.js";

// View preferences, filters and search
function remember(k) {
  try {
    localStorage.setItem("stubs:" + k, ui[k]);
  } catch {}
}

function readPref(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem("stubs:" + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writePref(key, value) {
  try {
    localStorage.setItem("stubs:" + key, JSON.stringify(value));
    return true;
  } catch {
    toast("Couldn’t save on this device. Check storage.");
    return false;
  }
}

function initPreferences() {
  ui.wlayout = ui.layout === "calendar" ? "grid" : ui.layout;

  ui.extra = {};
  restoreFilters();

  for (const k of ["wlayout", "seenlayout", "sort", "wsort", "seensort", "lsort", "collectionSort", "franchiseSort"]) {
    try {
      const saved = localStorage.getItem("stubs:" + k), v = LEGACY_SORTS[saved] || saved;
      if (
        ["wlayout","seenlayout"].includes(k)
          ? ["grid", "list", "poster"].includes(v)
          : [...$("#" + k).options].some((o) => o.value === v)
      )
        ui[k] = v;
    } catch {}
  }

  remember("wlayout");
}

export { initPreferences, readPref, remember, writePref };
