import { all, keyer } from "../core/library.js";
import { appState } from "../core/state.js";
import { persist } from "../core/storage.js";
import { markDirty, schedule } from "../services/sync.js";

/* ---------- favourites ---------- */
const FAVI =
  '<svg class="i fi" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18h16M5 18L3.5 8l5 4L12 5l3.5 7 5-4L19 18"/></svg>';

function favInfo() {
  const l = all(),
    kf = keyer(l);
  return { kf: kf, set: new Set(l.filter((e) => e.fav).map(kf)) };
}

function isFav(e) {
  const f = favInfo();
  return f.set.has(f.kf(e));
}

/* Favourite is per title: it applies to every viewing of the same film or show. */
function setFav(e, on) {
  const l = all(),
    kf = keyer(l.concat([e])),
    k = kf(e),
    ids = new Set(l.filter((x) => kf(x) === k).map((x) => x.id));
  ids.add(e.id);
  const snap = appState.store.entries.slice(),
    now = Date.now();
  appState.store.entries = appState.store.entries.map((x) =>
    ids.has(String(x.id)) ? Object.assign({}, x, { fav: !!on, u: Math.max(now,(Number(x.u)||0)+1) }) : x,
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
