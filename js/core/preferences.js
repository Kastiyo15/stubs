import { readPreference, writePreference, readPreferenceRaw, writePreferenceRaw } from "./preference-store.js";
import { toast } from "../components/toast.js";
import { $ } from "./dom.js";
import { ui } from "./state.js";
import { LEGACY_SORTS } from "./title-sort.js";
import { restoreFilters } from "./filter-memory.js";

// View preferences, filters and search
function remember(k) { writePreferenceRaw(k,ui[k]); }
function readPref(key, fallback) { return readPreference(key,fallback); }
function writePref(key, value) {
  if (writePreference(key,value)) return true;
  toast("Couldn’t save on this device. Check storage.");
  return false;
}

function initPreferences() {
  ui.wlayout = ui.layout === "calendar" ? "grid" : ui.layout;

  ui.extra = {};
  restoreFilters();

  for (const k of ["wlayout", "seenlayout", "sort", "wsort", "seensort", "lsort", "collectionSort", "franchiseSort"]) {
    try {
      const saved = readPreferenceRaw(k), v = LEGACY_SORTS[saved] || saved;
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
