// Last successfully synchronised snapshot, per destination, separate from the
// diary and credentials. IndexedDB avoids duplicating the diary in localStorage.
let connection;
function db() {
  return connection ??= new Promise((resolve,reject)=>{
    const req = indexedDB.open("stubs-sync-baseline",1);
    req.onupgradeneeded = ()=>req.result.createObjectStore("bases");
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = ()=>reject(req.error);
  }).catch(e=>{connection=undefined;throw e;});
}
const key = c => JSON.stringify([c.repo.trim().toLowerCase(),c.path.trim()]);
export async function getSyncBaseline(c) {
  try {
    const d=await db();
    return await new Promise((resolve,reject)=>{
      const r=d.transaction("bases").objectStore("bases").get(key(c));
      r.onsuccess=()=>resolve(r.result || null);r.onerror=()=>reject(r.error);
    });
  } catch { return null; }
}
export async function putSyncBaseline(c,data) {
  try {
    const d=await db();
    return await new Promise((resolve,reject)=>{
      const tx=d.transaction("bases","readwrite");
      tx.objectStore("bases").put(data,key(c));
      tx.oncomplete=()=>resolve(true);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
    });
  } catch { return false; }
}
