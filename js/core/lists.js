import { knownLocation } from "./title-location.js";
import { cleanName } from "./format.js";
import { appState } from "./state.js";
import { keyer } from "./library.js";
import { okDate, okYear, safeImg } from "./validation.js";

/* ---------- lists ---------- */
function normItem(x) {
  const releaseDate = okDate(x.releaseDate || x.date || x.release_date || x.first_air_date);
  const gids = Array.isArray(x.gids) ? x.gids : Array.isArray(x.genre_ids) ? x.genre_ids : null;
  return {
    title: cleanName(x.title),
    kind: x.kind === "tv" ? "tv" : "film",
    year: okYear(x.year) || okYear(releaseDate.slice(0,4)),
    tmdb: Number(x.tmdb) || 0,
    po: safeImg(x.po),
    ...(releaseDate ? { releaseDate } : {}),
    ...(gids ? {gids:[...new Set(gids.map(Number).filter(n=>Number.isSafeInteger(n) && n>0))].slice(0,40)} : {}),
    ...(typeof x.adult === "boolean" ? {adult:x.adult} : {}),
    ...knownLocation(x),
  };
}

function normList(l) {
  const franchise = !l.rule && l.franchise === true;
  let items = (Array.isArray(l.items) ? l.items : []).filter(x => x && x.title).slice(0, 500).map(normItem);
  if (franchise) {
    const key = keyer(items), seen = new Set();
    items = items.filter(e => !seen.has(key(e)) && seen.add(key(e)));
  }
  return {
    ...(franchise ? { franchise: true } : {}),
    ...(l.rule && typeof l.rule === "object"
      ? { rule: l.rule }
      : {}),
    ...(l.pinned ? { pinned: true } : {}),
    id: String(l.id),
    name: cleanName(l.name).slice(0, 80) || "Untitled list",
    desc: String(l.desc || "")
      .trim()
      .slice(0, 500),
    ranked: franchise || !!l.ranked,
    items,
    u: Number(l.u) || 0,
  };
}

function rawLists() {
  return handpickedLists().filter(l => !l.franchise);
}

function handpickedLists() {
  return (appState.store?.lists || []).filter(l => !l.rule).map(normList);
}

function rawFranchises() {
  return (appState.store?.lists || []).filter(l => !l.rule && l.franchise === true).map(normList);
}

function withoutListItem(list, index, expected) {
  if (!list || list.rule || !Number.isInteger(index) || index < 0 ||
      !list.items[index] || JSON.stringify(list.items[index]) !== JSON.stringify(expected)) return null;
  return { ...list, items: list.items.filter((_, i) => i !== index) };
}

export { normItem, normList, rawLists, rawFranchises, handpickedLists, withoutListItem };
