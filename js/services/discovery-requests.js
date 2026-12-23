import { appState } from "../core/state.js";
import { tmdb } from "./tmdb.js";

// Share short-lived requests across tabs and rerenders. Filter against the live diary afterwards.
const requests = new Map();
let key;
// Session storage is separate from diary storage. Only public result lists are retained.
const prefix = "stubs:discover:v1:";
async function cachedResults(path, params, id) {
  const cacheable =
    path.startsWith("/discover/") || path.startsWith("/trending/") || path.endsWith("/recommendations");
  if (!cacheable) return tmdb(path, params);
  const name = prefix + id;
  try {
    const entry = JSON.parse(sessionStorage.getItem(name));
    if (entry?.expires > Date.now() && Array.isArray(entry.data?.results)) return entry.data;
  } catch {}
  const data = await tmdb(path, params);
  try {
    const names = Object.keys(sessionStorage).filter((k) => k.startsWith(prefix));
    for (const k of names.slice(0, Math.max(0, names.length - 23))) sessionStorage.removeItem(k);
    const json = JSON.stringify({ expires: Date.now() + 900000, data });
    if (json.length < 60000) sessionStorage.setItem(name, json);
  } catch {}
  return data;
}
export function request(path, params = {}) {
  if (key !== appState.config.tmdb) {
    requests.clear();
    key = appState.config.tmdb;
  }
  const id = JSON.stringify([path, params]);
  const hit = requests.get(id);
  if (hit && hit.until > Date.now()) return hit.promise;
  const promise = cachedResults(path, params, id).catch((error) => {
    if (requests.get(id)?.promise === promise) requests.delete(id);
    throw error;
  });
  requests.set(id, { promise, until: Date.now() + 900000 });
  if (requests.size > 100) requests.delete(requests.keys().next().value);
  return promise;
}

