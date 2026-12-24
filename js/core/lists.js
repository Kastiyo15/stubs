import { knownLocation } from "./title-location.js";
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
    ...knownLocation(x),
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

function withoutListItem(list, index, expected) {
  if (!list || list.rule || !Number.isInteger(index) || index < 0 ||
      !list.items[index] || JSON.stringify(list.items[index]) !== JSON.stringify(expected)) return null;
  return { ...list, items: list.items.filter((_, i) => i !== index) };
}

export { normItem, normList, rawLists, withoutListItem };
