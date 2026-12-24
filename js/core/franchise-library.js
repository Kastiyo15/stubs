// Catalogue views are derived, not stored as editable lists. Following is a
// device preference, like hidden collections; no synthetic library entries.
import { raw } from "./library.js";
import { rawFranchises } from "./lists.js";
import { readPref, writePref } from "./preferences.js";
import { catalogueState, franchiseCatalogue } from "./franchise-catalogue.js";

const FOLLOW_KEY = "followedFranchises";
export function franchiseLibrary(rows = raw()) {
  return catalogueState(rawFranchises(), rows, readPref(FOLLOW_KEY, []));
}
export const availableFranchises = (rows = raw()) => franchiseLibrary(rows).all;
export function setFranchiseFollow(id, on) {
  if (!franchiseCatalogue.some(l=>l.id===id)) return false;
  const saved = readPref(FOLLOW_KEY, []), followed = new Set(Array.isArray(saved) ? saved : []);
  if (on) followed.add(id);
  else followed.delete(id);
  return writePref(FOLLOW_KEY, [...followed]);
}
