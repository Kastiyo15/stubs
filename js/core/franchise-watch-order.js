import { readPreference, writePreference } from "./preference-store.js";
import { catalogueKey } from "./franchise-catalogue.js";
import { franchiseTimelines } from "./franchise-timelines.js";

export const watchOrderLabels = { release: "Release", timeline: "Timeline", custom: "Custom" };
export const watchOrderDescription = { release: "release order", timeline: "timeline order", custom: "custom order" };
export const timelineFor = l => l.catalogue && Object.hasOwn(franchiseTimelines,l.id) ? franchiseTimelines[l.id] : null;
export const availableWatchOrders = l => timelineFor(l) ? ["release","timeline","custom"] : ["release","custom"];
const prefKey = l => "franchiseOrder:" + l.id;
function savedOrder(l) {
  try { return readPreference(prefKey(l),{}) || {}; } catch { return {}; }
}
function writeOrder(l,value) {
  try { return writePreference(prefKey(l),value); } catch { return false; }
}
const stamp = e => e.releaseDate || (e.year ? String(e.year).padStart(4,"0") + "-12-31" : "9999-12-31");
export const franchiseReleaseOrder = items => [...items].sort((a,b) => stamp(a).localeCompare(stamp(b)));

function keyedOrder(items, keys) {
  const release = franchiseReleaseOrder(items), ranks = new Map();
  for (const key of Array.isArray(keys) ? keys : []) {
    if (typeof key === "string" && !ranks.has(key)) ranks.set(key,ranks.size);
  }
  // New members appear after the established sequence; removed members and
  // duplicate/corrupt preference keys cannot hide or duplicate a title.
  return release.sort((a,b) => (ranks.get(catalogueKey(a)) ?? ranks.size) - (ranks.get(catalogueKey(b)) ?? ranks.size));
}

export function franchiseWatchOrder(l, pref = savedOrder(l)) {
  const mode = availableWatchOrders(l).includes(pref?.mode) ? pref.mode : l.catalogue ? "release" : "custom";
  const items = mode === "release" ? franchiseReleaseOrder(l.items) :
    mode === "timeline" ? keyedOrder(l.items,timelineFor(l).keys) :
    l.catalogue ? keyedOrder(l.items,pref?.custom) : [...l.items];
  return {mode, items};
}

export function setFranchiseWatchMode(l,mode) {
  if (!availableWatchOrders(l).includes(mode)) return false;
  const prior = savedOrder(l);
  return writeOrder(l,{mode,...(l.catalogue && Array.isArray(prior?.custom) ? {custom:prior.custom} : {})});
}
export function saveCatalogueWatchOrder(l,items) {
  if (!l.catalogue || !Array.isArray(items) || items.length !== l.items.length) return false;
  const expected = new Set(l.items.map(catalogueKey)), keys = items.map(catalogueKey);
  if (keys.some(k => !k || !expected.delete(k)) || expected.size) return false;
  return writeOrder(l,{mode:"custom",custom:keys});
}
