import { popup } from "../components/dialog.js";
import { diaryJSON } from "../core/diary-file.js";
import { $, esc } from "../core/dom.js";
import { norm } from "../core/library.js";
import { previewImport } from "./import-export.js";
import { backupError, backupQueue, openBackups } from "../services/backups.js";
import { statNote } from "../stats/charts.js";

async function backupPanel() {
  popup("Automatic backups", '<div id="copies">Checking this device…</div>');
  const box = $("#copies");
  try {
    await backupQueue;
    const db = await openBackups();
    const rows = await new Promise((resolve, reject) => {
      const r = db.transaction("copies").objectStore("copies").getAll();
      r.onsuccess = () => resolve(r.result);
      r.onerror = reject;
    }).then((a) => a.sort((a, b) => b.time - a.time));
    box.innerHTML =
      statNote(
        "Up to seven local snapshots. Download a copy or preview missing entries and lists. Existing entries stay unchanged.",
      ) +
      (backupError ? statNote("The last automatic backup failed. Export your diary manually.") : "") +
      (rows
        .map(
          (x, i) =>
            '<div class="tool-row"><span>' +
            esc(x.label) +
            "<small>" +
            new Date(x.time).toLocaleString("en-GB") +
            " · " +
            x.data.entries.length +
            ' entries</small></span><button class="btn sm" data-download="' +
            i +
            '">Download</button><button class="btn sm" data-recover="' +
            i +
            '">Preview</button></div>',
        )
        .join("") || statNote("No snapshots yet."));
    box.onclick = (ev) => {
      const b = ev.target.closest("button");
      if (!b) return;
      const x = rows[b.dataset.download ?? b.dataset.recover];
      if (b.dataset.recover != null)
        return previewImport({ incoming: x.data.entries.map(norm), lists: x.data.lists });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([diaryJSON(x.data)], { type: "application/json" }));
      link.download = "stubs-backup-" + x.time + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    };
  } catch {
    box.textContent = "Local backup storage unavailable. Use Export diary.";
  }
}

export { backupPanel };
