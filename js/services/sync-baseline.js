// Last successfully synchronised snapshot, per destination, separate from the
// diary and credentials. IndexedDB avoids duplicating the diary in localStorage.
import { databaseFor, activeLibrary, scopedDatabase } from "../core/library-scope.js";
import { noteKey, readNote } from "../core/library-store.js";
let connection;
function db() {
  return connection ??= new Promise((resolve,reject)=>{
    const req = indexedDB.open(scopedDatabase("stubs-sync-baseline"),1);
    req.onupgradeneeded = ()=>req.result.createObjectStore("bases");
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = ()=>reject(req.error);
  }).catch(e=>{connection=undefined;throw e;});
}
// Once the old copy of a library has stopped updating, a version before FIX-5A
// would compare it with this snapshot and send old details back. So from then on
// the snapshot is kept under a name those versions don't look for.
const SPLIT = "@5a";
const nameFor = (key, library = activeLibrary) => {
  let text = null;
  try { text = localStorage.getItem(noteKey(library)); } catch {}
  return readNote(text)?.stopped ? key + SPLIT : key;
};
const run = (d, mode, action) => new Promise((resolve, reject) => {
  const tx = d.transaction("bases", mode), request = action(tx.objectStore("bases"));
  tx.oncomplete = () => resolve(request?.result);
  tx.onabort = tx.onerror = () => reject(tx.error);
});
export async function getSyncBaseline(key, library) {
  try {
    const d = library ? await openFor(library) : await db();
    try {
      return await new Promise((resolve, reject) => {
        const r = d.transaction("bases").objectStore("bases").get(nameFor(key, library));
        r.onsuccess = () => resolve(r.result || null); r.onerror = () => reject(r.error);
      });
    } finally { if (library) d.close(); }
  } catch { return null; }
}
export async function putSyncBaseline(key, data) {
  try {
    await run(await db(), "readwrite", (s) => { s.put(data, nameFor(key)); });
    return true;
  } catch { return false; }
}
function openFor(library) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(databaseFor("stubs-sync-baseline", library), 1);
    open.onupgradeneeded = () => open.result.createObjectStore("bases");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}
// Renames every snapshot in one step. Does nothing the second time.
export async function splitSyncBaseline(library) {
  const d = library ? await openFor(library) : await db();
  try {
    await run(d, "readwrite", (s) => {
      const keys = s.getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result) if (typeof key === "string" && !key.endsWith(SPLIT)) {
          const found = s.get(key);
          found.onsuccess = () => { s.put(found.result, key + SPLIT); s.delete(key); };
        }
      };
    });
  } finally { if (library) d.close(); }
}
// Used when the diary on this device may be older than the snapshot. Without one,
// the next sync compares both sides instead of trusting this device.
export async function dropSyncBaselines() {
  await run(await db(), "readwrite", (s) => { s.clear(); });
}
