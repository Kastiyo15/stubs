import { readPreference, writePreference } from "./preference-store.js";
// Catalogue views are derived, not stored as editable lists. Following is a
// device preference, like hidden collections; no synthetic library entries.
import { libraryRows } from "./library.js";
import { rawFranchises } from "./lists.js";
import { catalogueState, franchiseCatalogue } from "./franchise-catalogue.js";

const FOLLOW_KEY = "followedFranchises";
function followedFranchises() {
  try {
    const saved = readPreference(FOLLOW_KEY,[]);
    return Array.isArray(saved) ? saved : [];
  } catch { return []; }
}
export function franchiseLibrary(rows = libraryRows()) {
  return catalogueState(rawFranchises(), rows, followedFranchises());
}
export const availableFranchises = (rows = libraryRows()) => franchiseLibrary(rows).all;
export const trackedFranchises = (rows = libraryRows()) => franchiseLibrary(rows).tracked;
export function setFranchiseFollow(id, on) {
  if (!franchiseCatalogue.some(l=>l.id===id)) return false;
  const followed = new Set(followedFranchises());
  if (on) followed.add(id);
  else followed.delete(id);
  try { return writePreference(FOLLOW_KEY,[...followed]); } catch { return false; }
}
