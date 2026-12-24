import { catalogueParent } from "./franchise-catalogue.js";
import { collectionId } from "./collection-model.js";
import { filterCollections } from "./collection-overview.js";
import { candidateAllowed, discoveryPriority } from "./discover-preferences.js";
import { GM } from "./genre-ids.js";

// A continuation always means the first released, unwatched film. Never skip
// that film to recommend a later sequel; Discover additionally avoids titles
// already saved and honours recommendation feedback and hard preferences.
export function collectionContinuations(collections, { hidden = new Set(), excluded = new Set(), policy = null, discover = false, limit = 6, represented = new Set(), representedFranchises = new Set() } = {}) {
  const rows = filterCollections(collections, { filter: "in-progress", hidden })
    .filter(c => c.next && c.next.release === "released" && !c.next.watched && !represented.has("film"+c.next.id) && !representedFranchises.has(catalogueParent(c)?.id))
    .filter(c => {
      if (!discover) return true;
      const p = c.next;
      if (p.watchlisted || p.adult || excluded.has("film" + p.id)) return false;
      const gids = p.gids?.length ? p.gids : (p.genres || []).map(g => GM[g]).filter(Boolean);
      return !policy || candidateAllowed({ ...p, kind: "film", gids }, policy);
    });
  if (discover && policy) rows.sort((a,b) => discoveryPriority(b.next, policy) - discoveryPriority(a.next, policy));
  const shown = new Set();
  return rows.filter(c=>!shown.has(c.next.id) && shown.add(c.next.id)).slice(0, limit);
}

export function collectionStats(collections, hidden = new Set()) {
  const visible = filterCollections(collections, { hidden }), known = visible.filter(c => c.parts);
  return {
    tracked: visible.length,
    completed: known.filter(c => c.status === "completed").length,
    inProgress: known.filter(c => c.status === "in-progress").length,
    notStarted: known.filter(c => c.status === "not-started").length,
    pending: visible.length - known.length,
    best: known.filter(c => c.averageRating != null)
      .sort((a,b) => b.averageRating - a.averageRating || b.watched - a.watched || a.name.localeCompare(b.name)).slice(0,3),
  };
}

export function collectionRuleMatches(entry, rule, lookup) {
  if (!rule) return true;
  if (entry.kind !== "film" || !collectionId(entry.tmdb)) return false;
  const c = lookup.get(collectionId(entry.tmdb));
  if (!c) return false;
  if (rule === "any") return true;
  return !!c.parts && c.status === rule;
}
