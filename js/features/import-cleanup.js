import { popup, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { appState, editor, viewState } from "../core/state.js";
import { canWriteStore } from "../core/storage.js";
import { render } from "../core/navigation.js";
import { stageCleanup } from "../core/import-cleanup.js";
import { transaction, saveEntry } from "../services/writes.js";
import { activeLibrary } from "../core/library-scope.js";
import { syncOn } from "../services/sync.js";

export function previewCleanup(plan) {
  // This targeted tool is intentionally restricted to local diaries.
  if (syncOn() || activeLibrary) return toast("This repair file is for local-only diaries. No changes made.");
  if (!canWriteStore()) return toast("Close other Stubs tabs and reload before applying the repair.");
  const stage = () => stageCleanup(plan, appState.store, editor.draft?.id);
  const result = stage();
  const dates = result.update.filter(a => a.undate).length;
  const sig = r => JSON.stringify([r.remove, r.update, r.skipped]);
  const rows = result.remove.map(e => esc(e.title) + " (" + esc(String(e.year)) + ")");
  popup("Review diary repair",
    '<p class="note">Only the exact unchanged entries listed in this repair file can be removed. An original entry must still exist. A backup is created before applying.</p>' +
    '<p><b>' + result.remove.length + '</b> duplicate entries to remove · <b>' + dates +
    '</b> marked-watched dates to clear · <b>' + result.update.length +
    '</b> source identities to record · <b>' + result.skipped.length + '</b> changed or missing entries skipped.</p>' +
    (rows.length ? '<details><summary>Duplicate titles</summary><p>' + rows.join(", ") + '</p></details>' : "") +
    (result.skipped.length ? '<details><summary>Skipped entries</summary><p>' + result.skipped.map(esc).join(", ") + '</p></details>' : "") +
    '<div class="act-row"><button type="button" class="btn pri" id="apply-diary-cleanup">Apply repair</button></div>');
  const button = $("#apply-diary-cleanup");
  button.disabled = !result.remove.length && !result.update.length;
  button.onclick = () => {
    if (syncOn() || !canWriteStore() || sig(stage()) !== sig(result)) {
      toast("Diary changed. Open the repair file again to review the latest data.");
      return;
    }
    if (!transaction(() => {
      const ids = new Set(result.remove.map(e => e.id));
      appState.store.entries = appState.store.entries.filter(e => !ids.has(e.id));
      for (const id of ids) appState.store.tomb[id] = Date.now();
      for (const a of result.update) saveEntry(a.next,true);
    }, "diary repair")) return toast("Could not save repair. No changes applied.");
    tool.close();
    viewState.settingsBuilt = false;
    render();
    toast("Removed " + result.remove.length + " duplicate entries. " + dates + " dates cleared.");
  };
}
