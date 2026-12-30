import { collectionId, collectionIndex, collectionProgress, linkedMovieIds } from "../core/collection-model.js";
import { libraryRows, raw } from "../core/library.js";
import { collectionCache } from "./collection-cache.js";
import { lookupPause } from "./film-access.js";
import { request as discoveryRequest } from "./discovery-requests.js";

// A new snapshot always derives progress from today's diary/watchlist,
// including imports, deleted entries, rewatches and sync changes.
export function collectionSnapshot(rows = libraryRows(), cache = collectionCache) {
  const ids = linkedMovieIds(rows);
  const refs = new Map(), index = collectionIndex(rows);
  let checked = 0, known = 0;
  for (const id of ids) {
    const membership = cache.membership(id);
    if (!membership) continue;
    known++;
    if (membership.fresh) checked++;
    if (membership.value) {
      const ref = membership.value, local = index.get(id);
      const watchlistedSeed = !!refs.get(ref.id)?.watchlistedSeed || (!!local?.watchlisted && !local?.watched);
      refs.set(ref.id, { ...ref, watchlistedSeed });
    }
  }
  let freshCollections = 0, excluded = 0, staleExcluded = 0;
  const collections = [...refs.values()].map(ref => {
    const detail = cache.collection(ref.id);
    if (detail && detail.value.parts.length < 2) {
      excluded++;
      if (!detail.fresh) staleExcluded++;
      return null;
    }
    if (detail?.fresh) freshCollections++;
    return detail ? { ...collectionProgress(detail.value, index), fresh: detail.fresh }
      : { ...ref, parts: null, fresh: false };
  }).filter(Boolean);
  return {
    linked: ids.length, checked, known,
    unlinked: rows.filter(e => e.kind === "film" && !collectionId(e.tmdb)).length,
    found: collections.length, excluded, staleExcluded, ready: collections.filter(c => c.parts !== null).length,
    freshCollections, collections,
    pending: ids.length - checked,
    persistent: cache.persistent,
  };
}

// Open a known collection even if its last member was just removed from
// the local library. The overview still only tracks library-linked collections.
export function collectionDetail(id, rows = raw(), cache = collectionCache, fallback) {
  id = collectionId(id);
  if (!id) return null;
  const stored = cache.collection(id);
  if (stored) return { ...collectionProgress(stored.value, rows), fresh: stored.fresh };
  if (collectionId(fallback?.id) === id) return { ...fallback, parts: null, fresh: false };
  return collectionSnapshot(rows, cache).collections.find(c => c.id === id) || null;
}

// Use the exact movie namespace for both cached and ordinary detail lookups.
export function collectionForMovie(id, rows = raw(), cache = collectionCache) {
  id = collectionId(id);
  const ref = id && cache.membership(id)?.value;
  const detail = ref ? collectionDetail(ref.id, rows, cache, ref) : null;
  return detail?.parts && detail.parts.length < 2 ? null : detail;
}

// Build once, lazily, when a Smart List actually uses the collection rule.
export function collectionRuleIndex(rows, cache = collectionCache) {
  const seed = collectionSnapshot(rows, cache), byCollection = new Map(seed.collections.map(c => [c.id, c]));
  const index = new Map();
  for (const id of linkedMovieIds(rows)) {
    const ref = cache.membership(id)?.value;
    if (ref && byCollection.has(ref.id)) index.set(id, byCollection.get(ref.id));
  }
  return index;
}

export async function loadCollectionDetails(id, { cache = collectionCache, request = discoveryRequest } = {}) {
  id = collectionId(id);
  if (!id) throw new Error("Invalid collection");
  if (cache.collection(id)?.fresh) return cache.collection(id).value;
  const path = "/collection/" + id, data = await request(path, {});
  if (!cache.collection(id)?.fresh && !cache.observe(path, data)) throw new Error("Collection unavailable");
  const record = cache.collection(id);
  if (!record) throw new Error("Collection unavailable");
  return record.value;
}

// Explicit, resumable backfill. One request at a time, at most 200 per run.
// Prioritise missing collection details; these can satisfy further movie
// checks through the parts returned by TMDB. Keep stale cached facts on failure.
export async function scanCollectionMetadata(rows, {
  cache = collectionCache, request = discoveryRequest, limit = 200,
  shouldStop = () => false, onProgress = () => {},
  pause = () => lookupPause(150),
} = {}) {
  const ids = linkedMovieIds(rows), collectionQueue = new Set(), seen = new Set();
  let attempted = 0, succeeded = 0, failed = 0, consecutiveFailures = 0;
  const enqueue = id => {
    const ref = cache.membership(id)?.value;
    if (ref && !cache.collection(ref.id)?.fresh) collectionQueue.add(ref.id);
  };
  ids.forEach(enqueue);
  let index = 0;
  while (!shouldStop() && attempted < limit && consecutiveFailures < 3) {
    let path = "", id = 0, type = "";
    if (collectionQueue.size) {
      id = collectionQueue.values().next().value;
      collectionQueue.delete(id);
      type = "collection";
      if (cache.collection(id)?.fresh) continue;
    } else if (index < ids.length) {
      id = ids[index++];
      type = "movie";
      if (cache.membership(id)?.fresh) continue;
    } else break;
    path = "/" + type + "/" + id;
    if (seen.has(path)) continue;
    seen.add(path);
    attempted++;
    onProgress({ attempted, succeeded, failed, type, id });
    try {
      const data = await request(path, {});
      // The normal TMDB client observes responses automatically. An injected
      // request (e.g. tests) can provide the same raw response directly.
      const populated = type === "movie" ? cache.membership(id)?.fresh : cache.collection(id)?.fresh;
      if (!populated && !cache.observe(path, data)) throw new Error("Incomplete collection metadata");
      if (type === "movie") enqueue(id);
      succeeded++;
      consecutiveFailures = 0;
    } catch {
      failed++;
      consecutiveFailures++;
    }
    if (attempted < limit && consecutiveFailures < 3 && !shouldStop()) await pause();
  }
  return { attempted, succeeded, failed, stopped: shouldStop(), errorLimit: consecutiveFailures >= 3, capped: attempted >= limit };
}
