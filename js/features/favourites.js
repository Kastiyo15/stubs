import { patchEntryDomain } from "../core/entry-domains.js";
import { libraryDomains } from "../core/library.js";
import { appState } from "../core/state.js";
import { persist } from "../core/storage.js";
import { markDirty, schedule } from "../services/sync.js";

/* ---------- favourites ---------- */
const FAVI =
  '<svg class="i fi" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18h16M5 18L3.5 8l5 4L12 5l3.5 7 5-4L19 18"/></svg>';

function favInfo() {
  const domain = libraryDomains();
  return { kf: domain.key, set: new Set([...domain.titles].filter(([,state])=>state.favourite).map(([key])=>key)) };
}

function isFav(e) {
  const f = favInfo();
  return f.set.has(f.kf(e));
}

/* Favourite is per title: it applies to every viewing of the same film or show. */
function setFav(e, on) {
  const domain=libraryDomains(), k=domain.key(e),
    ids=new Set(domain.titles.get(k)?.recordIds.filter(id=>!domain.byId.get(String(id))?.wl)||[]);
  ids.add(e.id);
  const snap = appState.store.entries.slice(),
    now = Date.now();
  appState.store.entries = appState.store.entries.map((x) =>
    ids.has(String(x.id)) ? {...patchEntryDomain(x,"titleState",{fav:!!on}),u:Math.max(now,(Number(x.u)||0)+1)} : x,
  );
  if (persist()) {
    markDirty();
    schedule();
    return true;
  }
  appState.store.entries = snap;
  return false;
}

export { FAVI, favInfo, isFav, setFav };
