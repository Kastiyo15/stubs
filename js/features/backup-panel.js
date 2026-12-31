import { restoreSnapshot } from "../core/restore-snapshot.js";
import { appState, viewState } from "../core/state.js";
import { transaction } from "../services/writes.js";
import { render } from "../core/navigation.js";
import { toast } from "../components/toast.js";
import { popup, tool } from "../components/dialog.js";
import { diaryJSON, readDiary } from "../core/diary-file.js";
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
        "Up to seven local snapshots. Add missing merges only missing entries and lists. Restore replaces the entire diary and lists with that snapshot. Download a current export before restoring; changes may sync to other devices.",
      ) +
      (backupError ? statNote("The last automatic backup failed. Export your diary manually.") : "") +
      (rows
        .map(
          (x, i) =>
            '<div class="tool-row backup-row"><span>' +
            esc(x.label) +
            "<small>" +
            new Date(x.time).toLocaleString("en-GB") +
            " · " +
            x.data.entries.length +
            ' entries</small></span><button class="btn sm" data-download="' +
            i +
            '">Download</button><button class="btn sm" data-recover="' +
            i +
            '">Add missing</button><button class="btn sm" data-restore="' + i + '">Restore…</button></div>',
        )
        .join("") || statNote("No snapshots yet."));
    box.onclick = (ev) => {
      const b = ev.target.closest("button");
      if (!b) return;
      const x = rows[b.dataset.download ?? b.dataset.recover ?? b.dataset.restore];
      if (!x) return;
      if (b.dataset.restore != null) return previewRestore(x);
      if (b.dataset.recover != null)
        return previewImport({ incoming: x.data.entries.map(norm), lists: x.data.lists, preserveViewingIds:true });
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

function previewRestore(copy) {
  let data;
  try { data=readDiary(diaryJSON(copy.data)); }
  catch { return toast("This backup is invalid. Restore cancelled."); }
  const current=appState.store, before=JSON.stringify(current);
  const removed=current.entries.filter(e=>!data.entries.some(x=>x.id===e.id)).length;
  const listsRemoved=current.lists.filter(e=>!data.lists.some(x=>x.id===e.id)).length;
  popup("Restore diary snapshot",statNote("Restore "+new Date(copy.time).toLocaleString("en-GB")+"? This replaces diary entries and lists, including older reviews. "+removed+" newer entries and "+listsRemoved+" newer lists would be removed. This is a new edit and may sync to GitHub. Preferences and credentials stay unchanged.")+
    '<p><label for="restore-confirm">Type RESTORE to confirm</label><input id="restore-confirm" type="text" autocomplete="off" placeholder="RESTORE"></p><div class="act-row"><button class="btn" id="restore-cancel">Cancel</button><button class="btn pri" id="restore-apply" disabled>Restore snapshot</button></div>');
  $("#restore-confirm").oninput=e=>$("#restore-apply").disabled=e.target.value!=="RESTORE";
  $("#restore-cancel").onclick=()=>backupPanel();
  $("#restore-apply").onclick=()=>{
    if($("#restore-confirm").value!=="RESTORE")return;
    if(JSON.stringify(appState.store)!==before)return toast("The diary changed. Reopen Backups and preview again.");
    if(!transaction(()=>{appState.store=restoreSnapshot(appState.store,data);},"snapshot restore"))return;
    tool.close();viewState.settingsBuilt=false;render();toast("Snapshot restored. A pre-restore backup has been queued.");
  };
}

export { backupPanel };
