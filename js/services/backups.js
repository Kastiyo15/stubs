import { noteRecovery } from "../myspace/recovery.js";
import { scopedDatabase } from "../core/library-scope.js";
import { today, uid } from "../core/format.js";

// Resolves once the copy has been stored, or could not be.
const keepCopy = (data, label) => { snapshot(data, label); return backupQueue; };

// Keep snapshots separate from localStorage and exclude connection credentials.
let backupDB,
  backupDay = "",
  backupError = false,
  backupQueue = Promise.resolve();

function openBackups() {
  return (backupDB ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(scopedDatabase("stubs-history"), 1);
    r.onupgradeneeded = () => r.result.createObjectStore("copies", { keyPath: "key" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}

function snapshot(data, label = "Daily") {
  if (!data.entries.length && !data.lists.length) return;
  const day = today(),
    daily = label === "Daily";
  if (daily && day === backupDay) return;
  backupDay = day;
  const copy = {
    key: daily ? "day-" + day : uid(),
    time: Date.now(),
    label,
    data: structuredClone(data),
  };
  backupQueue = backupQueue
    .then(async () => {
      const db = await openBackups();
      await new Promise((resolve, reject) => {
        const tx = db.transaction("copies", "readwrite"),
          s = tx.objectStore("copies");
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        const req = s.getAll();
        req.onsuccess = () => {
          const rows = req.result;
          if (rows.some((x) => x.key === copy.key)) return;
          s.put(copy);
          rows
            .sort((a, b) => b.time - a.time)
            .slice(6)
            .forEach((x) => s.delete(x.key));
        };
      });
      backupError = false;
      noteRecovery("available");
    })
    .catch(() => {
      backupError = true;
      noteRecovery("error");
      backupDay = "";
    });
}

export { backupError, backupQueue, keepCopy, openBackups, snapshot };
