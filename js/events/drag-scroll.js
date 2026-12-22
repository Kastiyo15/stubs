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

  function finish() {
    if (!pending) return;
    const { target, id } = pending;
    pending = null;
    if (!target) return;
    target.classList.remove("drag-scroll-active");
    document.documentElement.classList.remove("drag-scrolling");
    if (target.hasPointerCapture(id)) target.releasePointerCapture(id);
  }

  window.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary) return;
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
          "input, textarea, select, option, label, [contenteditable], [draggable=true], #rate, [role=slider]",
        )
      )
        return;

      const { x, y } = scrollTargets(event);
      if (!x && !y) return;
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
      pending = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x, y };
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
        const target = Math.abs(dx) > Math.abs(dy) ? drag.x : drag.y;
        if (!target || !target.isConnected) return finish();
        drag.target = target;
        drag.left = target.scrollLeft;
        drag.top = target.scrollTop;
        target.setPointerCapture(drag.id);
        target.classList.add("drag-scroll-active");
        document.documentElement.classList.add("drag-scrolling");
        suppressClick = true;
      }
      if (drag.target === drag.x) drag.target.scrollLeft = drag.left - dx;
      if (drag.target === drag.y) drag.target.scrollTop = drag.top - dy;
    },
    true,
  );

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    window.addEventListener(
      type,
      (event) => {
        if (pending?.id === event.pointerId) finish();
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
