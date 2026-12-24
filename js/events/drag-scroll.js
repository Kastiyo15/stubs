import { RM } from "../core/motion.js";
// Resolve the closest scrollable ancestor per axis so a vertical drag on a
// poster can still move the page or the containing detail sheet.
function scrollTargets(event) {
  const targets = {};
  for (const node of event.composedPath()) {
    if (!(node instanceof Element)) continue;
    const root = node === document.scrollingElement;
    const style = getComputedStyle(node);
    const scrollable = (overflow) =>
      overflow === "auto" || overflow === "scroll" || (root && overflow === "visible");
    if (!targets.x && node.scrollWidth > node.clientWidth && scrollable(style.overflowX))
      targets.x = node;
    if (!targets.y && node.scrollHeight > node.clientHeight && scrollable(style.overflowY))
      targets.y = node;
    if (root || node.matches("dialog, #sheet, #qmenu") || style.position === "fixed") break;
  }
  return targets;
}

export function initDragScroll() {
  let pending = null;
  let suppressClick = false;

  let frame, coasting;
  function release(d) {
    if (!d?.target) return;
    d.target.classList.remove("drag-scroll-active", "rubber-x", "rubber-y");
    d.target.style.removeProperty("--pull");
  }
  function stop() {
    cancelAnimationFrame(frame);
    release(coasting);
    coasting = null;
  }
  function pull(d, pixels) {
    if (d.pull === pixels) return;
    d.pull = pixels;
    d.target.classList.toggle(d.horizontal ? "rubber-x" : "rubber-y", !!pixels);
    d.target.style.setProperty("--pull", pixels + "px");
  }
  function finish(event) {
    const d = pending;
    pending = null;
    if (!d?.target) return;
    const { target, id, prop, max } = d;
    document.documentElement.classList.remove("drag-scrolling");
    if (target.hasPointerCapture(id)) target.releasePointerCapture(id);
    if (event?.type !== "pointerup" || RM.matches) return release(d);
    const initial = target[prop],
      stretch = d.pull;
    const velocity = event.timeStamp - d.time > 85 ? 0 : d.velocity;
    let end = Math.max(0, Math.min(max, initial + velocity * 165));
    if (!stretch && d.horizontal && target.matches(".disc-strip,.hscroll,.collection-resume-strip")) {
      const first = target.firstElementChild;
      if (first) {
        const stride = first.offsetWidth + (parseFloat(getComputedStyle(target).columnGap) || 0);
        const snap = Math.round(end / stride) * stride;
        if (stride && end > 0 && end < max && Math.abs(snap - end) < stride * 0.45)
          end = Math.min(max, snap);
      }
    }
    const start = performance.now();
    const duration = stretch ? 360 : Math.min(640, 230 + Math.abs(end - initial) * 0.65);
    coasting = d;
    function tick(now) {
      if (!target.isConnected || RM.matches || !target.clientHeight) return stop();
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      if (stretch) pull(d, stretch * (1 - t) ** 3 * (1 - 1.6 * t));
      else target[prop] = initial + (end - initial) * (1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(tick);
      else stop();
    }
    frame = requestAnimationFrame(tick);
  }
  for (const event of ["wheel", "keydown", "blur", "resize"])
    window.addEventListener(event, stop, { capture: true, passive: true });

  window.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary) return;
      stop();
      finish();
      suppressClick = false;
      if (
        event.pointerType !== "mouse" ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.metaKey ||
        event.target.closest(
          "input, textarea, select, option, label, [contenteditable], [draggable=true], [data-fr-drag], #rate, [role=slider]",
        )
      )
        return;

      const { x, y } = scrollTargets(event);
      // Leave native scrollbar tracks and thumbs alone.
      for (const element of new Set([x, y])) {
        if (!element) continue;
        const root = element === document.scrollingElement;
        const rect = element.getBoundingClientRect();
        if (
          event.clientX >= (root ? 0 : rect.left + element.clientLeft) + element.clientWidth ||
          event.clientY >= (root ? 0 : rect.top + element.clientTop) + element.clientHeight
        )
          return;
      }
      pending = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        time: event.timeStamp,
        velocity: 0,
        pull: 0,
        last: 0,
        x,
        y,
      };
    },
    true,
  );

  window.addEventListener(
    "pointermove",
    (event) => {
      const drag = pending;
      if (!drag || event.pointerId !== drag.id) return;
      if (!(event.buttons & 1)) return finish();
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.target) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
        drag.horizontal = Math.abs(dx) > Math.abs(dy);
        const target = drag.horizontal ? drag.x : drag.y;
        suppressClick = true;
        if (!target || !target.isConnected) return finish();
        drag.target = target;
        drag.prop = drag.horizontal ? "scrollLeft" : "scrollTop";
        drag.initial = target[drag.prop];
        drag.max = drag.horizontal
          ? target.scrollWidth - target.clientWidth
          : target.scrollHeight - target.clientHeight;
        target.setPointerCapture(drag.id);
        target.classList.add("drag-scroll-active");
        document.documentElement.classList.add("drag-scrolling");
      }
      const distance = drag.horizontal ? -dx : -dy;
      const dt = Math.max(4, event.timeStamp - drag.time);
      const speed = Math.max(-3.5, Math.min(3.5, (distance - drag.last) / dt));
      drag.velocity = (dt > 90 ? 0 : drag.velocity * 0.4) + speed * 0.6;
      drag.last = distance;
      drag.time = event.timeStamp;
      const raw = drag.initial + distance;
      const bounded = Math.min(drag.max, Math.max(0, raw));
      drag.target[drag.prop] = bounded;
      const extra = bounded - raw;
      pull(drag, RM.matches ? 0 : (40 * extra) / (Math.abs(extra) + 72));
    },
    true,
  );

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    window.addEventListener(
      type,
      (event) => {
        if (pending?.id === event.pointerId) finish(event);
      },
      true,
    );
  }
  window.addEventListener("blur", finish);
  for (const type of ["dragstart", "selectstart"]) {
    window.addEventListener(
      type,
      (event) => {
        if (pending) event.preventDefault();
      },
      true,
    );
  }
  // Capture before delegated card handlers. Keyboard clicks have detail 0.
  window.addEventListener(
    "click",
    (event) => {
      if (!suppressClick || !event.detail) return;
      suppressClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
}

export function updateEdges(row) {
  row.classList.toggle("more-left", row.scrollLeft > 2);
  row.classList.toggle("more-right", row.scrollWidth - row.clientWidth - row.scrollLeft > 2);
}
