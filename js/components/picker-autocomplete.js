import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { safeImg } from "../core/validation.js";

// A dialog-local combobox with the same artwork rows as Discover. The list
// expands within the modal (rather than getting clipped by the mobile sheet).
export function pickerHtml(id,label,placeholder) {
  return '<div class="picker-field"><label for="'+id+'">'+esc(label)+'</label><div class="picker-input"><input id="'+id+'" type="search" role="combobox" aria-autocomplete="list" aria-controls="'+id+'-results" aria-expanded="false" autocomplete="off" placeholder="'+esc(placeholder)+'"></div><div id="'+id+'-results" class="picker-results" role="listbox" aria-label="'+esc(label)+' suggestions" hidden></div></div>';
}

export function bindPicker(input, {initial, local, remote, onChange, label, showName=r=>r.name}) {
  const list = input.closest(".picker-field").querySelector(".picker-results");
  let selected=initial||null, rows=[], current=-1, ticket=0, timer, blurTimer, composing=false;
  if(selected) input.value=showName(selected);
  const alive = token=>input.isConnected && input.closest("dialog")?.open && token===ticket;
  function highlight(i) {
    current=i;
    list.querySelectorAll("[role=option]").forEach((r,j)=>r.setAttribute("aria-selected",String(i===j)));
    const active=list.querySelector('[data-picker-option="'+i+'"]');
    if(active) { input.setAttribute("aria-activedescendant",active.id); if(active.offsetTop<list.scrollTop)list.scrollTop=active.offsetTop; else if(active.offsetTop+active.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=active.offsetTop+active.offsetHeight-list.clientHeight; }
    else input.removeAttribute("aria-activedescendant");
  }
  function paint(items, status="") {
    const focused=rows[current];
    rows=items;
    list.innerHTML=(status?'<div class="picker-status">'+esc(status)+'</div>':"")+rows.map((r,i)=>{
      const name=showName(r), path=safeImg(r.po||r.profile_path);
      return '<div class="disc-suggest-option" role="option" aria-selected="false" id="'+input.id+'-option-'+i+'" data-picker-option="'+i+'"><span class="disc-suggest-art">'+(path?'<img alt="" loading="lazy" src="'+IMG+'w92'+path+'">':esc(name.slice(0,2).toUpperCase()))+'</span><span class="disc-suggest-copy"><b>'+esc(name)+'</b><small>'+esc(r.meta||"")+'</small></span><span class="disc-suggest-arrow" aria-hidden="true">›</span></div>';
    }).join("") || '<div class="picker-status">No matches. Try another name.</div>';
    list.hidden=false;list.scrollTop=0;input.setAttribute("aria-expanded","true");highlight(focused?rows.findIndex(r=>r.name===focused.name&&(!focused.id||r.id===focused.id)):-1);
  }
  function close() { clearTimeout(timer);clearTimeout(blurTimer);ticket++;list.hidden=true;rows=[];input.setAttribute("aria-expanded","false");input.removeAttribute("aria-activedescendant"); }
  function show() {
    clearTimeout(timer);clearTimeout(blurTimer);
    const query=selected && input.value===showName(selected)?"":input.value.trim(), token=++ticket;
    const items=local(query);
    paint(items,query?(remote&&query.length>=2&&!items.length?"Searching…":""):label);
    if (!remote || query.length===1) return;
    timer=setTimeout(async()=>{
      try {
        if(!alive(token))return;
        const found=await remote(query,items,()=>alive(token));
        if(alive(token)&&document.activeElement===input) paint(found,query?"":label);
      } catch { if(alive(token)&&document.activeElement===input) paint(items,"Online suggestions unavailable"); }
    },query?250:0);
  }
  function choose(i) { if(!rows[i])return;selected=rows[i];input.value=showName(selected);close();onChange(); }
  input.addEventListener("focus",show);
  input.addEventListener("click",()=>{if(list.hidden)show();});
  input.addEventListener("compositionstart",()=>{composing=true;close();});
  input.addEventListener("compositionend",()=>{composing=false;selected=null;onChange();show();});
  input.addEventListener("input",e=>{if(composing||e.isComposing)return;selected=null;onChange();show();});
  input.addEventListener("blur",()=>{blurTimer=setTimeout(close,150);});
  list.addEventListener("mousedown",e=>e.preventDefault());
  // Native touch scrolling stays enabled; the short blur delay lets taps
  // dispatch their click before the dropdown closes.
  list.addEventListener("pointerdown",()=>clearTimeout(blurTimer));
  list.addEventListener("click",e=>{const row=e.target.closest("[data-picker-option]");if(row) choose(+row.dataset.pickerOption);});
  input.addEventListener("keydown",e=>{
    if(composing||e.isComposing)return;
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();if(list.hidden)show();
      if(rows.length)highlight(current<0?(e.key==="ArrowDown"?0:rows.length-1):(current+(e.key==="ArrowDown"?1:-1)+rows.length)%rows.length);
    }else if(e.key==="Enter"&&!list.hidden&&rows.length){e.preventDefault();choose(current<0?0:current);}
    else if(e.key==="Escape"&&!list.hidden){e.preventDefault();e.stopPropagation();close();}
  });
  return {get selected(){return selected;},reset(){selected=null;input.value="";close();}};
}
