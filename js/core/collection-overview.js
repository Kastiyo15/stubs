import { catalogueParent } from "./franchise-catalogue.js";
import { collectionId } from "./collection-model.js";

export const collectionFilters = ["all", "in-progress", "completed", "not-started", "watchlisted", "hidden"];
export const collectionSorts = ["priority", "name", "name-desc", "progress", "rating", "remaining", "size"];

export function hiddenCollectionIds(values) {
  return new Set((Array.isArray(values) ? values : []).map(collectionId).filter(Boolean));
}

function searchText(value) {
  return String(value || "").normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("en-GB").trim();
}

export function hasCollectionWatchlist(c) {
  return c.parts ? c.parts.some(p => p.watchlisted && !p.watched) : !!c.watchlistedSeed;
}

export function collectionDisplayStatus(c) {
  if (!c.parts) return "pending";
  if (!c.total) return "not-started";
  return c.status;
}

export function filterCollections(collections, { query = "", filter = "all", sort = "priority", hidden = new Set() } = {}) {
  const q = searchText(query);
  const rows = collections.filter(c => {
    const isHidden = hidden.has(c.id);
    if (filter === "hidden" ? !isHidden : isHidden) return false;
    if (filter === "watchlisted" && !hasCollectionWatchlist(c)) return false;
    if (["in-progress", "completed", "not-started"].includes(filter) && collectionDisplayStatus(c) !== filter) return false;
    if (q && ![c.name, catalogueParent(c)?.name, ...(c.parts || []).map(p => p.title)].some(v => searchText(v).includes(q))) return false;
    return true;
  });
  const compareName = (a, b) => (a.name || "").localeCompare(b.name || "", "en-GB", { sensitivity: "base", numeric: true }) || a.id - b.id;
  const priority = c => ({ "in-progress": 0, "not-started": 1, completed: 2, pending: 3 })[collectionDisplayStatus(c)] ?? 4;
  const progress = c => c.parts && c.total ? c.watched / c.total : -1;
  const rating = c => c.averageRating ?? -1;
  const remaining = c => c.parts && c.total ? c.remaining : Number.MAX_SAFE_INTEGER;
  const size = c => c.parts ? c.parts.length : -1;
  return rows.sort((a, b) => {
    const diff = sort === "name" ? 0
      : sort === "name-desc" ? compareName(b, a)
      : sort === "progress" ? progress(b) - progress(a)
      : sort === "rating" ? rating(b) - rating(a)
      : sort === "remaining" ? remaining(a) - remaining(b)
      : sort === "size" ? size(b) - size(a)
      : priority(a) - priority(b) || (collectionDisplayStatus(a) === "in-progress" && collectionDisplayStatus(b) === "in-progress" ? progress(b) - progress(a) : 0);
    return diff || compareName(a, b);
  });
}
