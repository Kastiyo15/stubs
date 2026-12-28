import { popMenu } from "../core/motion.js";
import { $ } from "../core/dom.js";

const mobile = matchMedia("(max-width: 899px)");
const overflowViews = new Set(["watched","lists","stats","settings"]);
export function closeMore(refocus = false) {
  const more = $("#mobile-more"), overflow = $("#nav-overflow");
  if (more.getAttribute("aria-expanded") !== "true") return;
  more.setAttribute("aria-expanded","false");
  overflow.classList.remove("is-open","menu-enter");
  if (refocus && mobile.matches) more.focus({preventScroll:true});
}
export function updateMore(view) {
  $("#mobile-more").setAttribute("data-current",String(overflowViews.has(view)));
  const label = $("#mobile-more .more-label");
  label.textContent = ({watched:"Watched",lists:"Lists",stats:"Stats",settings:"Settings"})[view] || "More";
  $("#mobile-more").setAttribute("aria-label",overflowViews.has(view) ? "More pages, current: "+label.textContent : "More pages");
}
export function initMobileNavigation() {
  const more = $("#mobile-more"), overflow = $("#nav-overflow"), watched = $("#v-watched");
  function arrange() {
    if (mobile.matches) overflow.prepend(watched);
    else $("#v-watch").before(watched);
    closeMore();
  }
  arrange();
  more.addEventListener("click", () => {
    if (more.getAttribute("aria-expanded") === "true") return closeMore();
    more.setAttribute("aria-expanded","true");
    overflow.classList.add("is-open");
    popMenu(overflow,more.getBoundingClientRect());
    (overflow.querySelector('[aria-pressed="true"]') || overflow.querySelector("button"))?.focus({preventScroll:true});
  });
  document.addEventListener("click",e=>{
    if (!more.contains(e.target) && !overflow.contains(e.target)) closeMore();
  });
  overflow.addEventListener("click",e=>{
    if (e.target.closest("button")) closeMore(true);
  });
  document.addEventListener("keydown", e=>{
    if (e.key==="Escape" && more.getAttribute("aria-expanded")==="true") {e.preventDefault();closeMore(true);}
  });
  mobile.addEventListener("change",arrange);
}
