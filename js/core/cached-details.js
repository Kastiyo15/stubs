// Scores, artwork paths, air dates and similar details are looked up again when
// needed. When this browser's storage is full they make way for the diary.
const DISPOSABLE = /^stubs:(vote|face|prov|air|eps|collection:v1):|^stubs:franchise-artwork:v1$|^stubs:(@[^:]+:)?(recs|renewed)$/;

export function clearCachedDetails(storage = globalThis.localStorage) {
  const keys = [];
  for (let i = 0; i < storage.length; i++) if (DISPOSABLE.test(storage.key(i))) keys.push(storage.key(i));
  for (const key of keys) storage.removeItem(key);
  return keys.length;
}
// TMDB lets its information be kept for six months. Anything older than five goes
// when Stubs opens, along with anything that doesn't say how old it is.
export const KEEP_DETAILS = 150 * 864e5;
export function dropOldDetails(now = Date.now(), storage = globalThis.localStorage) {
  const recent = (v) => { const t = Number(v?.time ?? v?.t ?? v?.at); return t > now - KEEP_DETAILS && t < now + 864e5; };
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k) => DISPOSABLE.test(k) && !k.endsWith("renewed"));
  let dropped = 0;
  for (const key of keys) {
    let value = null;
    try { value = JSON.parse(storage.getItem(key)); } catch {}
    if (key === "stubs:franchise-artwork:v1") {
      // One record holds every picture, each with its own date.
      const all = Object.entries(value || {}), kept = all.filter(([, v]) => recent(v));
      if (all.length && kept.length === all.length) continue;
      dropped++;
      if (kept.length) { try { storage.setItem(key, JSON.stringify(Object.fromEntries(kept))); continue; } catch {} }
    } else if (recent(value)) continue;
    else dropped++;
    storage.removeItem(key);
  }
  return dropped;
}
// Saves something that matters. Throws only when there is still no room.
export function setImportant(key, text, storage = globalThis.localStorage) {
  try { storage.setItem(key, text); }
  catch (error) {
    if (!clearCachedDetails(storage)) throw error;
    storage.setItem(key, text);
  }
}
