import { popup, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { patchEntryDomain } from "../core/entry-domains.js";
import { raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { appState } from "../core/state.js";
import { canWriteStore } from "../core/storage.js";
import { episodesOf } from "../services/episodes.js";
import { saveEntry, transaction } from "../services/writes.js";
import { planCompletedSeasons } from "./completed-season-repair.js";

const stage = () => planCompletedSeasons(raw(), episodesOf);
const title = e => esc(e.title) + (e.year ? " (" + esc(e.year) + ")" : "") + (e.watched ? " · " + esc(e.watched) : "");

export function repairCompletedSeasons() {
  if (!canWriteStore()) return toast("This tab cannot safely save your library. Reload it first.");
  const { candidates, unknown } = stage();
  const rows = candidates.map((e, i) =>
    '<label class="tool-row"><input type="checkbox" data-season-repair="' + i + '"' +
    (e.explicit ? '' : ' checked') + '><span>' + title(e) + '<small>Add ' + esc(e.added.map(n => "S" + n).join(", ")) +
    (e.explicit ? " · Existing progress; review first" : "") + '</small></span></label>').join("");
  popup("Complete existing TV seasons",
    '<p class="hint">Mark missing seasons watched on shows already marked Completed. Existing season and episode selections are left unchanged by default; select any exceptions you want to include, or untick any show to skip it. No watch dates or ratings will be added or changed.</p>' +
    (rows || '<p class="hint">No eligible missing season ticks found.</p>') +
    (unknown.length ? '<details><summary>' + unknown.length + ' with unknown season counts (skipped)</summary><p class="hint">' +
      unknown.map(title).join(", ") + '. Link or update their show details first.</p></details>' : '') +
    '<div class="act-row"><button type="button" class="btn" id="season-repair-cancel">Cancel</button><button type="button" class="btn pri" id="season-repair-apply"></button></div>');
  const boxes = [...tool.querySelectorAll("[data-season-repair]")];
  const button = $("#season-repair-apply");
  const selected = () => boxes.filter(b => b.checked).map(b => candidates[Number(b.dataset.seasonRepair)]);
  const update = () => {
    const entries = selected(), count = entries.reduce((n, e) => n + e.added.length, 0);
    button.disabled = !entries.length;
    button.textContent = "Apply " + count + " season tick" + (count === 1 ? "" : "s");
  };
  boxes.forEach(b => b.onchange = update);
  $("#season-repair-cancel").onclick = () => tool.close();
  update();
  button.onclick = () => {
    const entries = selected();
    if (!entries.length || !canWriteStore()) return;
    const now = new Map(stage().candidates.map(e => [e.id, e]));
    if (entries.some(e => JSON.stringify(now.get(e.id)) !== JSON.stringify(e))) {
      toast("Your library changed. Review the updated season selections before applying.");
      return repairCompletedSeasons();
    }
    const records = new Map(appState.store.entries.map(e => [String(e.id), e]));
    if (!transaction(() => {
      for (const e of entries) saveEntry(patchEntryDomain(records.get(e.id), "progress", e.patch), true);
    }, "Completed TV seasons")) return toast("Could not save season ticks. No changes applied.");
    tool.close();
    render();
    toast("Updated season ticks for " + entries.length + " TV entr" + (entries.length === 1 ? "y." : "ies."));
  };
}
