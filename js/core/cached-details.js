// Scores, artwork paths, air dates and similar details are looked up again when
// needed. When this browser's storage is full they make way for the diary.
const DISPOSABLE = /^stubs:(vote|face|prov|air|eps|collection:v1):|^stubs:franchise-artwork:v1$|^stubs:(@[^:]+:)?recs$/;

export function clearCachedDetails(storage = globalThis.localStorage) {
  const keys = [];
  for (let i = 0; i < storage.length; i++) if (DISPOSABLE.test(storage.key(i))) keys.push(storage.key(i));
  for (const key of keys) storage.removeItem(key);
  return keys.length;
}
// Saves something that matters. Throws only when there is still no room.
export function setImportant(key, text, storage = globalThis.localStorage) {
  try { storage.setItem(key, text); }
  catch (error) {
    if (!clearCachedDetails(storage)) throw error;
    storage.setItem(key, text);
  }
}
