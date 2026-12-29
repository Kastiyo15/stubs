import { moreMenuPosition, moreMenuViewport } from "../core/mobile-menu-position.js";
import { popMenu } from "../core/motion.js";
import { $ } from "../core/dom.js";

const mobile = matchMedia("(max-width: 899px)");
const overflowViews = new Set(["watched","calendar","lists","stats","friends","profile","tags","settings"]);
const isOpen = () => $("#mobile-more")?.getAttribute("aria-expanded") === "true";

export function closeMore(refocus = false) {
  const more = $("#mobile-more"), overflow = $("#nav-overflow");
  if (!more || !overflow) return;
  const wasOpen = isOpen();
  more.setAttribute("aria-expanded","false");
  overflow.classList.remove("is-open","menu-enter");
  if (wasOpen && refocus && mobile.matches) more.focus({preventScroll:true});
}

export function updateMore(view) {
  $("#mobile-more").setAttribute("data-current",String(overflowViews.has(view)));
  const label = $("#mobile-more .more-label");
  label.textContent = ({watched:"Watched",calendar:"Calendar",lists:"Lists",stats:"Stats",friends:"Friends",profile:"Profile",settings:"Settings"})[view] || "More";
  $("#mobile-more").setAttribute("aria-label",overflowViews.has(view) ? "More pages, current: "+label.textContent : "More pages");
}

// Anchor a body-level surface to the visible control. The footer can be
// fixed, relative (installed iOS), or temporarily animated. The menu never
// depends on its stacking context, overflow, or transformed ancestors.
export function initMobileNavigation(navigate) {
  const more = $("#mobile-more"), overflow = $("#nav-overflow"), watched = $("#v-watched"), app=$("#app");
  const desktopSlot=document.createComment("desktop-nav-overflow");
  overflow.before(desktopSlot);
  let repositionFrame=0, lastPointer=-Infinity;

  function arrange() {
    closeMore();
    if (mobile.matches) {
      overflow.prepend(watched);
      document.body.append(overflow);
    } else {
      desktopSlot.after(overflow);
      $("#v-watch").before(watched);
    }
    for(const key of ["left","top","max-height"]) overflow.style.removeProperty(key);
  }
  function place() {
    if (!isOpen()) return false;
    const r=more.getBoundingClientRect(), vv=window.visualViewport;
    // Installed iOS may report a stale keyboard-sized VisualViewport even
    // after the real footer is visible again. Use the actual app frame then.
    const viewport=moreMenuViewport(r,app.getBoundingClientRect(),vv,{width:innerWidth,height:innerHeight},
      document.documentElement.classList.contains("mobile-app-shell"));
    if (!mobile.matches || app.inert || document.documentElement.classList.contains("mobile-keyboard-open") ||
        !r.width || !r.height || r.bottom<=viewport.top || r.top>=viewport.top+viewport.height) {
      closeMore();
      return false;
    }
    // Measure the natural height first; the menu can scroll on short screens.
    overflow.style.maxHeight="none";
    const size={width:overflow.offsetWidth,height:overflow.offsetHeight};
    const position=moreMenuPosition(r,size,viewport);
    if(position.maxHeight<44) {closeMore();return false;}
    overflow.style.maxHeight=position.maxHeight+"px";
    overflow.style.left=position.left+"px";
    overflow.style.top=position.top+"px";
    return true;
  }
  function schedulePlace() {
    if(isOpen()&&!repositionFrame) repositionFrame=requestAnimationFrame(()=>{
      repositionFrame=0;
      place();
    });
  }
  function outside(event) {
    if(isOpen()&&!more.contains(event.target)&&!overflow.contains(event.target)) closeMore();
  }
  arrange();
  // Avoid tap/keyboard double toggles and don't let the document's other
  // click handlers see the trigger. Touch never programmatically shifts focus.
  more.addEventListener("pointerdown",()=>{lastPointer=performance.now();});
  more.addEventListener("touchstart",()=>{lastPointer=performance.now();},{passive:true});
  more.addEventListener("click",event=>{
    event.preventDefault();
    event.stopPropagation();
    if (!mobile.matches) return;
    if (isOpen()) return closeMore();
    more.setAttribute("aria-expanded","true");
    overflow.classList.add("is-open");
    if (!place()) return;
    popMenu(overflow,more.getBoundingClientRect());
    if(event.detail===0&&performance.now()-lastPointer>500) {
      (overflow.querySelector('[aria-pressed="true"]')||overflow.querySelector("button"))?.focus({preventScroll:true});
    }
  });
  // Dismiss on outside pointer-down, plus a click fallback for keyboard or
  // older touch engines. Neither can consume the More button's own tap.
  document.addEventListener("pointerdown",outside,true);
  document.addEventListener("click",outside);
  overflow.addEventListener("click",event=>{
    const button=event.target.closest("button");
    if(!mobile.matches||!button||!isOpen()) return;
    // Use the same navigation function as the desktop sidebar, without
    // hiding the tapped target before some other delegated handler sees it.
    if(typeof navigate==="function") {
      event.stopPropagation();
      closeMore(event.detail===0);
      navigate(button);
    } else {
      queueMicrotask(()=>closeMore());
    }
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&isOpen()) {event.preventDefault();closeMore(true);}
  });
  mobile.addEventListener("change",arrange);
  window.addEventListener("resize",schedulePlace,{passive:true});
  window.visualViewport?.addEventListener("resize",schedulePlace,{passive:true});
  window.visualViewport?.addEventListener("scroll",schedulePlace,{passive:true});
  window.addEventListener("scroll",schedulePlace,{passive:true});
  new MutationObserver(()=>{if(app.inert)closeMore();}).observe(app,{attributes:true,attributeFilter:["inert"]});
}
