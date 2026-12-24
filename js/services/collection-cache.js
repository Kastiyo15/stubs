// Rebuildable TMDB metadata, not diary data. Keep it on this device; never
// write to the diary, import/export payloads, backups or GitHub sync.
import { collectionId, normalizeCollection, normalizeCollectionRef } from "../core/collection-model.js";

const DAY = 86400000;
export const MEMBERSHIP_TTL = 30 * DAY;
export const COLLECTION_TTL = 7 * DAY;

export function createCollectionCache({ storage = () => globalThis.localStorage, now = () => Date.now() } = {}) {
  // Hold only writes that could not reach storage. Successful reads come
  // from storage so sibling tabs can observe each other's updates.
  const fallback = new Map();
  let persistent = true;
  const key = (type, id) => "stubs:collection:v1:" + type + ":" + id;
  function decode(type, raw, id) {
    if (!raw || !Number.isFinite(raw.time) || raw.time < 0) return undefined;
    const value = type === "movie"
      ? (raw.value === null ? null : normalizeCollectionRef(raw.value))
      : normalizeCollection(raw.value);
    if (!value && !(type === "movie" && raw.value === null)) return undefined;
    if (type === "detail" && value.id !== id) return undefined;
    const age = now() - raw.time;
    return { value, time: raw.time, fresh: age >= 0 && age < (type === "movie" ? MEMBERSHIP_TTL : COLLECTION_TTL) };
  }
  function read(type, id) {
    id = collectionId(id);
    if (!id) return undefined;
    const k = key(type, id);
    if (fallback.has(k)) return decode(type, fallback.get(k), id);
    try {
      const s = storage();
      if (!s) throw new Error("Storage unavailable");
      return decode(type, JSON.parse(s.getItem(k)), id);
    } catch { return undefined; }
  }
  function write(type, id, value) {
    const k = key(type, id), record = { time: now(), value };
    try {
      storage().setItem(k, JSON.stringify(record));
      fallback.delete(k);
    } catch {
      persistent = false;
      fallback.set(k, record);
    }
  }
  function observe(path, data) {
    // Only trust successful complete detail responses, never search rows or
    // a missing field. A null membership means explicitly no collection.
    const match = /^\/(movie|collection)\/(\d+)$/.exec(path);
    const id = collectionId(match?.[2]);
    if (!id || collectionId(data?.id) !== id) return false;
    if (match[1] === "movie") {
      if (!Object.hasOwn(data, "belongs_to_collection")) return false;
      const value = data.belongs_to_collection === null ? null : normalizeCollectionRef(data.belongs_to_collection);
      if (!value && data.belongs_to_collection !== null) return false;
      write("movie", id, value);
      return true;
    }
    const value = normalizeCollection(data);
    if (!value) return false;
    write("detail", id, value);
    // A freshly retrieved collection's parts also establish membership.
    // Do not replace a fresh movie-detail check with inferred metadata.
    const ref = normalizeCollectionRef(value);
    for (const part of value.parts) {
      if (!read("movie", part.id)?.fresh) write("movie", part.id, ref);
    }
    return true;
  }
  return {
    membership: id => read("movie", id),
    collection: id => read("detail", id),
    observe,
    get persistent() { return persistent; },
  };
}
export const collectionCache = createCollectionCache();
