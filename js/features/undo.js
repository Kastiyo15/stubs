import { countdown } from "../components/finishing.js";
import { toast } from "../components/toast.js";
import { $ } from "../core/dom.js";
import { render } from "../core/navigation.js";
import { appState, viewState } from "../core/state.js";
import { saveEntry, saveList, transaction } from "../services/writes.js";

function offerUndo(before, label) {
  const diffs = [];
  for (const key of ["entries", "lists"]) {
    const old = new Map(before[key].map((x) => [x.id, x])),
      now = new Map(appState.store[key].map((x) => [x.id, x]));
    for (const id of new Set([...old.keys(), ...now.keys()]))
      if (JSON.stringify(old.get(id)) !== JSON.stringify(now.get(id)))
        diffs.push({
          key,
          id,
          old: old.get(id),
          after: JSON.stringify(now.get(id)),
          deleted: appState.store.tomb[id],
        });
  }
  if (!diffs.length) return;
  viewState.undoTime = Date.now();
  const msg = $("#change-undo");
  msg.hidden = false;
  msg.querySelector("span").textContent = label;
  countdown(msg, 14000);
  clearTimeout(viewState.undoTimer);
  viewState.undoTimer = setTimeout(() => (msg.hidden = true), 14000);
  msg.querySelector("button").onclick = () => {
    msg.hidden = true;
    if (
      diffs.some(
        (d) =>
          JSON.stringify(appState.store[d.key].find((x) => x.id === d.id)) !== d.after ||
          appState.store.tomb[d.id] !== d.deleted,
      )
    )
      return toast("This item has changed since. Undo cancelled.");
    const ok = transaction(() => {
      for (const d of diffs) {
        if (d.old) (d.key === "lists" ? saveList : saveEntry)(d.old, true);
        else {
          appState.store[d.key] = appState.store[d.key].filter((x) => x.id !== d.id);
          appState.store.tomb[d.id] = Date.now();
        }
      }
    });
    if (ok) {
      viewState.settingsBuilt = false;
      render();
      toast("Change undone.");
    }
  };
}

// Background work on imported titles waits for this, since changing them would cancel Undo.
async function undoClosed() {
  const msg = $("#change-undo");
  while (msg && msg.hidden === false) await new Promise((r) => setTimeout(r, 300));
}

export { offerUndo, undoClosed };
