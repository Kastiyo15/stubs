import { norm } from "./library.js";
import { cleanName } from "./format.js";
import { okYear } from "./validation.js";

const validId = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(id) && !["__proto__", "constructor", "prototype"].includes(id);
const validBefore = e => e && validId(e.id) && typeof e.title === "string" && e.title && Number.isFinite(e.u);
const noPersonalData = e => !e.wl && !e.rating && !e.review && !e.note && !e.liked && !e.fav &&
  !e.rewatch && !e.place && !e.company?.length && !e.tags?.length && !Object.keys(e.scores || {}).length &&
  !e.seasons && !Object.keys(e.gp || {}).length && !Object.keys(e.eps || {}).length &&
  !Object.keys(e.eprev || {}).length && !Object.keys(e.epr || {}).length && !Object.keys(e.epd || {}).length && !Object.keys(e.sr || {}).length && !Object.keys(e.srev || {}).length;
const same = (a,b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));

export function validateCleanup(plan) {
  if (plan?.app !== "stubs-import-cleanup" || plan.version !== 1 ||
      !Array.isArray(plan.remove) || !Array.isArray(plan.update) ||
      plan.remove.length + plan.update.length > 3000) throw Error("Invalid checklist");
  const ids = new Set();
  for (const action of [...plan.remove, ...plan.update]) {
    if (!validBefore(action?.before) || ids.has(action.before.id)) throw Error("Invalid entry");
    ids.add(action.before.id);
  }
  for (const action of plan.remove) {
    if (!Array.isArray(action.keep) || !action.keep.length ||
        action.keep.some(k => !validId(k.id) || k.id === action.before.id ||
          !Number.isSafeInteger(k.tmdb) || k.tmdb <= 0 || !["film","tv"].includes(k.kind)) ||
        !noPersonalData(action.before)) throw Error("Unsafe removal");
  }
  const deletions = new Set(plan.remove.map(x => x.before.id));
  if (plan.remove.some(x => x.keep.some(k => deletions.has(k.id)))) throw Error("Conflicting removal");
  for (const action of plan.update) {
    if (typeof action.sourceTitle !== "string" || !cleanName(action.sourceTitle) ||
        !okYear(action.sourceYear) || typeof action.undate !== "boolean" ||
        (action.undate && !noPersonalData(action.before))) throw Error("Unsafe update");
  }
}

export function stageCleanup(plan, store, activeId) {
  validateCleanup(plan);
  const current = new Map(store.entries.map(e => [e.id,e]));
  const remove = [], update = [], skipped = [];
  for (const action of plan.remove) {
    const e = current.get(action.before.id);
    const hasOriginal = action.keep.some(k => {
      const original = current.get(k.id);
      return original && !original.wl && original.kind === k.kind && Number(original.tmdb) === k.tmdb;
    });
    if (!e || e.id === activeId || !same(e,action.before) || !hasOriginal || !noPersonalData(e)) {
      skipped.push(action.before.title); continue;
    }
    remove.push(e);
  }
  for (const action of plan.update) {
    const e = current.get(action.before.id);
    if (!e || e.id === activeId || !same(e,action.before)) {
      skipped.push(action.before.title); continue;
    }
    const next = { ...e, lbTitle: cleanName(action.sourceTitle), lbYear: okYear(action.sourceYear) };
    if (action.undate) next.watched = "";
    if (!same(e,next)) update.push({before:e,next,undate:action.undate});
  }
  return { remove, update, skipped };
}
