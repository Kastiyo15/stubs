import { cleanName } from "./format.js";
import { appState } from "./state.js";
import { okYear, safeImg } from "./validation.js";

/* ---------- lists ---------- */
function normItem(x) {
  return {
    title: cleanName(x.title),
    kind: x.kind === "tv" ? "tv" : "film",
    year: okYear(x.year),
    tmdb: Number(x.tmdb) || 0,
    po: safeImg(x.po),
  };
}

function normList(l) {
  return {
    ...(l.rule && typeof l.rule === "object"
      ? { rule: l.rule }
      : {}),
    ...(l.pinned ? { pinned: true } : {}),
    id: String(l.id),
    name: cleanName(l.name).slice(0, 80) || "Untitled list",
    desc: String(l.desc || "")
      .trim()
      .slice(0, 500),
    ranked: !!l.ranked,
    items: (Array.isArray(l.items) ? l.items : [])
      .filter((x) => x && x.title)
      .slice(0, 500)
      .map(normItem),
    u: Number(l.u) || 0,
  };
}

function rawLists() {
  return appState.store.lists.filter((l) => !l.rule).map(normList);
}

export { normItem, normList, rawLists };
