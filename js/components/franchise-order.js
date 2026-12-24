import { esc } from "../core/dom.js";

export function orderKey(item) {
  return item.tmdb ? item.kind+"|#"+item.tmdb : item.kind+"|"+item.title.toLowerCase()+"|"+item.year;
}
export function orderControls(i,title,n) {
  return '<span class="fr-order-controls"><button type="button" class="fr-order-handle" data-fr-drag aria-label="'+esc("Drag or use arrow keys to move "+title)+'" title="Drag to reorder; arrow keys also work"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="5" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="19" r="1"/></svg></button>'+
    '<input type="number" min="1" max="'+n+'" step="1" inputmode="numeric" value="'+(i+1)+'" data-fr-position aria-label="'+esc("Watch position for "+title)+'" title="Move to a watch position"></span>';
}

// Single delegated controller for draft and saved order lists. Drag only from
// the handle; ordinary scrolling, text inputs, and row actions remain native.
export function bindFranchiseOrder(container,{move,token}) {
  const rowOf=t=>t.closest("[data-fr-pos]");
  function focus(to,control) {
    const target=container.querySelector('[data-fr-pos="'+to+'"] '+control);
    if (target) {
      target.focus({preventScroll:true});
      target.scrollIntoView({block:"nearest",inline:"nearest"});
    }
  }
  const committing=new WeakSet();
  function commit(input) {
    if (!input.isConnected || committing.has(input)) return;
    const row=rowOf(input), from=Number(row?.dataset.frPos), to=Number(input.value)-1;
    if (!row || !Number.isInteger(to) || to<0 || to>=Number(input.max)) {
      input.value=from+1;
      return;
    }
    // Replacing a focused number field may synchronously emit change again.
    // Lock this input until its original commit finishes.
    committing.add(input);
    try {
      if (from!==to && move(from,to,token())) focus(to,"[data-fr-position]");
      else input.value=from+1;
    } finally {committing.delete(input);}
  }
  container.addEventListener("change",e=>{if (e.target.matches("[data-fr-position]")) commit(e.target);});
  container.addEventListener("keydown",e=>{
    const input=e.target.closest("[data-fr-position]"), handle=e.target.closest("[data-fr-drag]");
    if (input && e.key==="Enter") { e.preventDefault(); commit(input); return; }
    if (!handle || !["ArrowUp","ArrowDown","Home","End"].includes(e.key)) return;
    e.preventDefault();
    const from=Number(rowOf(handle).dataset.frPos), n=container.querySelectorAll("[data-fr-pos]").length;
    const to=e.key==="Home"?0:e.key==="End"?n-1:from+(e.key==="ArrowUp"?-1:1);
    if (to>=0 && to<n && from!==to && move(from,to,token())) focus(to,"[data-fr-drag]");
  });
  let drag=null, frame=0;
  const rows=()=>[...container.querySelectorAll(":scope > [data-fr-pos]")];
  function clear() {
    cancelAnimationFrame(frame);
    for (const el of rows()) el.classList.remove("fr-order-dragging","fr-order-before","fr-order-after");
    const d=drag;drag=null;
    if (d?.handle.hasPointerCapture(d.id)) d.handle.releasePointerCapture(d.id);
  }
  function paintTarget() {
    if (!drag || !drag.active || !container.isConnected) return;
    let nearest=null, distance=Infinity;
    for (const row of rows()) {
      row.classList.remove("fr-order-before","fr-order-after");
      const r=row.getBoundingClientRect(), d=Math.abs(drag.y-(r.top+r.bottom)/2);
      if (d<distance) {nearest=row;distance=d;}
    }
    if (!nearest) return;
    drag.to=Number(nearest.dataset.frPos);
    if (drag.to!==drag.from) nearest.classList.add(drag.to<drag.from?"fr-order-before":"fr-order-after");
  }
  function tick() {
    if (!drag || !container.isConnected || !container.closest("dialog")?.open) return clear();
    const dialog=container.closest("dialog");
    // Scroll the inner draft list first; a long saved list scrolls its dialog.
    for (const scroller of [container,dialog]) {
      if (!scroller || scroller.scrollHeight<=scroller.clientHeight+1) continue;
      const r=scroller.getBoundingClientRect(), top=Math.max(r.top,dialog?.getBoundingClientRect().top||0), bottom=Math.min(r.bottom,dialog?.getBoundingClientRect().bottom||innerHeight);
      if (bottom<=top) continue;
      const delta=drag.y<top+38 ? -Math.min(16,(top+38-drag.y)/3) : drag.y>bottom-38 ? Math.min(16,(drag.y-bottom+38)/3) : 0;
      if (delta) { const before=scroller.scrollTop; scroller.scrollTop+=delta; if (scroller.scrollTop!==before) break; }
    }
    paintTarget();
    frame=requestAnimationFrame(tick);
  }
  container.addEventListener("pointerdown",e=>{
    const handle=e.target.closest("[data-fr-drag]"), row=handle&&rowOf(handle);
    if (!row || !e.isPrimary || e.button!==0 || drag) return;
    e.preventDefault();
    handle.focus({preventScroll:true});
    if (!handle.isConnected) return;
    handle.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,handle,row,from:Number(row.dataset.frPos),to:Number(row.dataset.frPos),start:e.clientY,y:e.clientY,token:token(),active:false};
  });
  container.addEventListener("pointermove",e=>{
    if (!drag || e.pointerId!==drag.id) return;
    drag.y=e.clientY;
    if (!drag.active && Math.abs(drag.y-drag.start)>=5) {
      drag.active=true;
      drag.row.classList.add("fr-order-dragging");
      frame=requestAnimationFrame(tick);
    }
    if (drag.active) {e.preventDefault();paintTarget();}
  });
  container.addEventListener("pointerup",e=>{
    if (!drag || e.pointerId!==drag.id) return;
    const d=drag;
    clear();
    if (d.active && d.from!==d.to && move(d.from,d.to,d.token)) focus(d.to,"[data-fr-drag]");
  });
  for (const event of ["pointercancel","lostpointercapture"]) container.addEventListener(event,e=>{
    if (drag?.id===e.pointerId) clear();
  });
  container.addEventListener("keydown",e=>{if(e.key==="Escape" && drag){e.preventDefault();e.stopPropagation();clear();}});
}
