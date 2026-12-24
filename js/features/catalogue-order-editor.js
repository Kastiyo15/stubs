import { popup, tool } from "../components/dialog.js";
import { bindFranchiseOrder, orderControls, orderKey } from "../components/franchise-order.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { moveFranchiseItem } from "../core/franchise-model.js";
import { franchiseWatchOrder, saveCatalogueWatchOrder, timelineFor } from "../core/franchise-watch-order.js";
import { reflow } from "../core/reflow.js";
import { catalogueArtwork } from "../services/franchise-artwork.js";

// Catalogue membership stays read-only. This draft edits the user's order
// preference, not the underlying catalogue or their diary.
export function editCatalogueWatchOrder(l, onSave) {
  if (!l.catalogue) return;
  // The editor is opened from Custom mode and starts from its saved sequence.
  let draft = franchiseWatchOrder(l).items;
  popup("Custom watch order", '<form class="smart-builder catalogue-order-editor">' +
    '<p class="hint">Reorder '+esc(l.name)+' without changing its catalogue membership.</p>' +
    '<div class="catalogue-order-presets"><button type="button" class="btn sm" id="catalogue-order-release">Use release order</button>' +
    (timelineFor(l) ? '<button type="button" class="btn sm" id="catalogue-order-timeline">Use timeline order</button>' : '') +
    '</div><p class="hint franchise-order-hint">Drag titles, use arrow keys or enter a watch position.</p>' +
    '<div id="catalogue-order-rows" class="franchise-draft-order" aria-label="Titles in custom watch order"></div>' +
    '<span class="sr-only" id="catalogue-order-status" role="status"></span>' +
    '<div class="smart-builder-actions"><button type="button" class="btn" id="catalogue-order-cancel">Cancel</button><button type="submit" class="btn pri">Save custom order</button></div></form>');
  const form = $(".catalogue-order-editor"), box = $("#catalogue-order-rows");
  const token = () => JSON.stringify(draft.map(orderKey));
  function draw() {
    box.innerHTML = draft.map((e,i)=>{
      const path = e.po || catalogueArtwork(e).po;
      return '<div class="li franchise-order-row" data-k="'+esc(orderKey(e))+'" data-fr-pos="'+i+'">'+orderControls(i,e.title,draft.length)+
        (path ? '<img alt="" loading="lazy" src="'+IMG+'w92'+esc(path)+'">' : '<span class="nopost"></span>')+
        '<div class="lt"><b>'+esc(e.title)+'</b><small>'+esc([e.kind==="tv"?"TV":"Film",e.year].filter(Boolean).join(" · "))+'</small></div></div>';
    }).join("");
  }
  const preset = mode => reflow("catalogue-order-rows",()=>{
    draft = franchiseWatchOrder(l,{mode}).items;
    draw();
    $("#catalogue-order-status").textContent = mode === "release" ? "Release order applied to draft." : "Timeline order applied to draft.";
  });
  $("#catalogue-order-release").onclick = () => preset("release");
  if ($("#catalogue-order-timeline")) $("#catalogue-order-timeline").onclick = () => preset("timeline");
  $("#catalogue-order-cancel").onclick = () => tool.close();
  bindFranchiseOrder(box,{token,move:(from,to,expected)=>{
    if(expected !== token()) return false;
    const next = moveFranchiseItem(draft,from,to);
    if(!next) return false;
    reflow("catalogue-order-rows",()=>{draft=next;draw();});
    $("#catalogue-order-status").textContent = "Moved "+draft[to].title+" to position "+(to+1)+".";
    return true;
  }});
  form.onsubmit = event => {
    event.preventDefault();
    if (!saveCatalogueWatchOrder(l,draft)) return toast("Couldn’t save your custom order. Check browser storage.");
    tool.close();
    onSave();
    toast("Custom watch order saved.");
  };
  draw();
}
