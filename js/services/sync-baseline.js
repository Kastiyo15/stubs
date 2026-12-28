// Last successfully synchronised snapshot, per destination, separate from the
// diary and credentials. IndexedDB avoids duplicating the diary in localStorage.
import { scopedDatabase } from "../core/library-scope.js";
let connection;
function db() {
  return connection ??= new Promise((resolve,reject)=>{
    const req = indexedDB.open(scopedDatabase("stubs-sync-baseline"),1);
    req.onupgradeneeded = ()=>req.result.createObjectStore("bases");
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = ()=>reject(req.error);
  }).catch(e=>{connection=undefined;throw e;});
}
export async function getSyncBaseline(key) {
  try {
    const d=await db();
    return await new Promise((resolve,reject)=>{
      const r=d.transaction("bases").objectStore("bases").get(key);
      r.onsuccess=()=>resolve(r.result || null);r.onerror=()=>reject(r.error);
    });
  } catch { return null; }
}
export async function putSyncBaseline(key,data) {
  try {
    const d=await db();
    return await new Promise((resolve,reject)=>{
      const tx=d.transaction("bases","readwrite");
      tx.objectStore("bases").put(data,key);
      tx.oncomplete=()=>resolve(true);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
    });
  } catch { return false; }
}
