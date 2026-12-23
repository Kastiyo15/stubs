import { interruptPanel } from "../components/detail-motion.js";
import { RM } from "../core/motion.js";
import { initDragScroll } from "./drag-scroll.js";
import { closeQM, qm } from "../components/quick-actions.js";
import { requestClose, sBody } from "../components/sheets.js";
import { $ } from "../core/dom.js";
import { editor } from "../core/state.js";
import { rateFromX, setRate } from "../features/review-editor.js";

function initGestures() {
  initDragScroll();
  $("#scrim").addEventListener("click", requestClose);
  /* swipe down to dismiss the mobile bottom sheet: from the handle always, from the body when scrolled to the top */
  (function () {
    const sh = $("#sheet"),
      mq = matchMedia("(max-width:899px)");
    let g = null;
    sh.addEventListener(
      "touchstart",
      (ev) => {
        if (!mq.matches || !sh.classList.contains("on") || sh.inert || ev.touches.length !== 1)
          return;
        const t = ev.touches[0],
          b = sBody(sh);
        g = {
          y: t.clientY,
          x: t.clientX,
          handle: !!ev.target.closest(".grab"),
          top: b.scrollTop <= 0,
          drag: false,
          dy: 0,
          ly: t.clientY,
          lt: performance.now(),
          v: 0,
        };
      },
      { passive: true },
    );
    sh.addEventListener(
      "touchmove",
      (ev) => {
        if (!g) return;
        const t = ev.touches[0],
          dy = t.clientY - g.y,
          dx = t.clientX - g.x;
        if (!g.drag) {
          if (Math.abs(dx) > Math.abs(dy) + 4) {
            g = null;
            return;
          }
          if (dy > 8 && (g.handle || (g.top && sBody(sh).scrollTop <= 0))) {
            interruptPanel();
            g.drag = true;
            sh.classList.add("dragging");
          } else {
            if (dy < -4) g = null;
            return;
          }
        }
        if (ev.cancelable) ev.preventDefault();
        const now = performance.now();
        g.v = (t.clientY - g.ly) / Math.max(1, now - g.lt);
        g.ly = t.clientY;
        g.lt = now;
        g.dy = Math.max(0, dy);
        sh.style.transform = "translateY(" + g.dy + "px)";
      },
      { passive: false },
    );
    function end() {
      if (!g) return;
      const d = g;
      g = null;
      if (!d.drag) return;
      sh.classList.remove("dragging");
      sh.style.transform = "";
      if (d.dy > Math.min(140, sh.offsetHeight * 0.3) || d.v > 0.6) requestClose();
    }
    sh.addEventListener("touchend", end);
    sh.addEventListener("touchcancel", end);
  })();

  let ratingPointer;
  function follow(ev) {
    if (!editor.draft || !editor.rateDrag || ratingPointer !== ev.pointerId) return;
    const raw = rateFromX(ev.clientX);
    const step = Math.max(0.5, Math.ceil(raw * 2) / 2);
    setRate(step, RM.matches ? step : raw);
  }
  function release(ev) {
    if (!editor.rateDrag || (ev.pointerId != null && ev.pointerId !== ratingPointer)) return;
    editor.rateDrag = false;
    ratingPointer = null;
    const slider = $("#rate");
    slider?.classList.remove("rating-drag");
    if (editor.draft && slider) setRate(editor.draft.rating);
  }
  document.addEventListener("pointerdown", (ev) => {
    const r = ev.target.closest?.("#rate");
    if (!r || !editor.draft || !ev.isPrimary || ev.button !== 0) return;
    editor.rateDrag = true;
    ratingPointer = ev.pointerId;
    r.classList.add("rating-drag");
    try {
      r.setPointerCapture(ev.pointerId);
    } catch {}
    follow(ev);
  });
  document.addEventListener("pointermove", follow);
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
    document.addEventListener(event, release);
  window.addEventListener("blur", release);

  addEventListener(
    "scroll",
    (ev) => {
      if (!qm) return;
      const t = ev.target;
      if (t && t.nodeType === 1 && t.closest("#qmenu")) return;
      if ((!t || t.nodeType === 9) && Math.abs(scrollY - qm.sy) < 4) return;
      closeQM(false);
    },
    { passive: true, capture: true },
  );

  addEventListener("resize", () => {
    if (qm) closeQM(false);
  });
}

export { initGestures };
