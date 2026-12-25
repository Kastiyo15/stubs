// Keep fixed mobile UI aligned to the visual viewport, not just the layout
// viewport. Safari's browser chrome and keyboard can move the two independently.
export function viewportGeometry(fixed, visual) {
  const { height, offsetTop = 0, scale = 1 } = visual;
  if (!Number.isFinite(height) || height <= 0 || !Number.isFinite(offsetTop) ||
      !Number.isFinite(scale) || Math.abs(scale - 1) > 0.02) return null;
  if (![fixed.top, fixed.bottom].every(Number.isFinite)) return null;
  return {
    height: Math.round(height),
    top: Math.round(offsetTop - fixed.top),
    // A negative adjustment is intentional when the fixed viewport is shorter.
    bottom: Math.round(fixed.bottom - (offsetTop + height)),
  };
}

// Keep the unoccluded height through blur, but reset after orientation changes.
// Browser toolbar changes alone are not evidence of a keyboard.
export function keyboardState(previous, { height, layoutHeight, width, editing }) {
  const sameWidth = previous && Math.abs(width - previous.width) < 50;
  const prior = sameWidth ? previous : null;
  const reference = Math.max(height, layoutHeight, prior?.reference || 0);
  const threshold = Math.max(96, Math.min(140, reference * 0.18));
  const open = !!((editing || prior?.open) && reference - height >= threshold);
  return {
    open,
    width,
    reference: open || editing ? reference : height,
  };
}

const textTypes = new Set(["text", "search", "email", "url", "tel", "number", "password"]);
function textEntry(node) {
  return !!node && !node.readOnly && !node.disabled && (
    node.isContentEditable || node.tagName === "TEXTAREA" ||
    (node.tagName === "INPUT" && textTypes.has(node.type))
  );
}

export function initMobileViewport() {
  const root = document.documentElement;
  const nav = document.querySelector("#app > .side");
  if (!nav) return;
  const mobile = matchMedia("(max-width: 899px)");
  const vv = window.visualViewport;
  const touch = matchMedia("(pointer: coarse)");
  // Measure the browser's actual fixed positioning origin. Some engines
  // already resize it with the visual viewport, so layoutHeight alone can
  // overcorrect the footer. This noninteractive probe never receives input.
  const probe = document.createElement("div");
  probe.className = "mobile-viewport-probe";
  probe.setAttribute("aria-hidden", "true");
  document.body.append(probe);

  const vars = ["--mobile-viewport-top", "--mobile-viewport-bottom", "--mobile-viewport-height", "--mobile-nav-height"];
  let keyboard = null, frame = 0, timers = [], enabled = false;
  const set = (key, value) => {
    if (root.style.getPropertyValue(key) !== value) root.style.setProperty(key, value);
  };

  function keepFieldVisible(field, geometry) {
    const scroll = field.closest(".sbody, #tools:modal, .tb-panel:modal");
    if (!scroll) return; // Let the browser manage regular page focus.
    const area = scroll.getBoundingClientRect(), rect = field.getBoundingClientRect();
    const header = scroll.matches("#tools") ? scroll.querySelector("header") : null;
    const top = Math.max(area.top + (header?.offsetHeight || 0), vv?.offsetTop || 0) + 10;
    const bottom = Math.min(area.bottom, (vv?.offsetTop || 0) + geometry.height) - 10;
    if (bottom <= top) return;
    // For a very tall textarea prioritise its top rather than oscillate.
    if (rect.height > bottom - top || rect.top < top) {
      if (rect.top < top || rect.top > bottom) scroll.scrollTop += rect.top - top;
    } else if (rect.bottom > bottom) scroll.scrollTop += rect.bottom - bottom;
  }

  function update() {
    frame = 0;
    if (!mobile.matches) {
      enabled = false;
      keyboard = null;
      root.classList.remove("mobile-keyboard-open");
      for (const variable of vars) root.style.removeProperty(variable);
      return;
    }
    enabled = true;
    const fixed = probe.getBoundingClientRect();
    const geometry = viewportGeometry(fixed, vv || { height: window.innerHeight });
    const navHeight = nav.offsetHeight;
    if (navHeight > 0) set("--mobile-nav-height", navHeight + "px");
    if (!geometry) {
      // Pinch zoom is user-controlled. Don't chase the panned viewport.
      root.classList.remove("mobile-keyboard-open");
      for (const variable of vars.slice(0, 3)) root.style.removeProperty(variable);
      return;
    }
    const active = document.activeElement;
    keyboard = keyboardState(keyboard, {
      height: geometry.height,
      layoutHeight: Math.max(fixed.height, root.clientHeight, window.innerHeight),
      width: window.innerWidth,
      editing: (touch.matches || navigator.maxTouchPoints > 0) && textEntry(active),
    });
    set("--mobile-viewport-top", geometry.top + "px");
    set("--mobile-viewport-bottom", geometry.bottom + "px");
    set("--mobile-viewport-height", geometry.height + "px");
    root.classList.toggle("mobile-keyboard-open", keyboard.open);
    if (keyboard.open && textEntry(active)) keepFieldVisible(active, geometry);
  }
  function schedule() {
    if (!mobile.matches && !enabled) return;
    if (!frame) frame = requestAnimationFrame(update);
  }
  // Mobile WebKit can report its final geometry after the focus/close event.
  // Sample a few times during that transition, not continuously.
  function settle() {
    for (const timer of timers) clearTimeout(timer);
    if (!mobile.matches && !enabled) return;
    schedule();
    timers = [80, 250, 550].map(ms => setTimeout(schedule, ms));
  }

  mobile.addEventListener("change", settle);
  vv?.addEventListener("resize", schedule, { passive: true });
  vv?.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("orientationchange", settle, { passive: true });
  window.addEventListener("pageshow", settle);
  document.addEventListener("visibilitychange", settle);
  document.addEventListener("focusin", settle);
  document.addEventListener("focusout", settle);
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(schedule).observe(nav);
  const observer = new MutationObserver(settle);
  for (const sheet of document.querySelectorAll("#sheet, #eps, #tools, .tb-panel"))
    observer.observe(sheet, { attributes: true, attributeFilter: sheet.tagName === "DIALOG" ? ["open"] : ["class"] });
  update();
}
