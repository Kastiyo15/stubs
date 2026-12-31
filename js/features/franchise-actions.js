import { plural } from "../core/format.js";
import { popup, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { collectionItems, mergeFranchiseItems } from "../core/franchise-model.js";
import { raw } from "../core/library.js";
import { rawFranchises } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { saveList, transaction } from "../services/writes.js";
import { newList } from "./list-editor.js";

export function chooseFranchiseForCollection(collection) {
  const items = collectionItems(collection);
  if (!items.length) return;
  const franchises = rawFranchises();
  popup("Add to franchise", '<p class="hint">' + esc(collection.name) + ' · ' + items.length + ' films, in collection release order.</p>' +
    franchises.map((l,i) => '<button type="button" class="tool-row" data-franchise-choice="' + i + '"><span>' + esc(l.name) +
      '<small>' + l.items.length + ' titles</small></span><span aria-hidden="true">+</span></button>').join("") +
    '<div class="act-row"><button type="button" class="btn pri" id="new-from-collection">New franchise</button></div>');
  for (const button of tool.querySelectorAll("[data-franchise-choice]")) button.onclick = () => {
    const target = rawFranchises().find(l => l.id === franchises[+button.dataset.franchiseChoice]?.id);
    if (!target) return toast("This franchise is no longer available.");
    const r = mergeFranchiseItems(target, items, raw());
    if (r.added && !transaction(() => saveList(r.list,true), "Added collection to franchise")) return;
    tool.close();
    render();
    toast("Added " + plural(r.added, "film") + (r.skipped ? " · " + r.skipped + " already included" : "") +
      (r.full ? " · 500-title limit reached" : "") + ".");
  };
  $("#new-from-collection").onclick = () => newList(items, {franchise:true});
}
