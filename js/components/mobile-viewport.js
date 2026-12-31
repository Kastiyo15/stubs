import { pageScrollY, scrollPage } from "../core/page-scroll.js";

// Keep fixed mobile UI aligned to the visual viewport, not just the layout
// viewport. Safari's browser chrome and keyboard can move the two independently.
// maxZoom: an iPhone zooms in by up to a third when a small box is tapped. While
// someone types, that much zoom still has to keep clear of the keyboard.
export const TYPING_ZOOM = 1.35;
export function viewportGeometry(fixed, visual, maxZoom = 1.02) {
  const { height, offsetTop = 0, scale = 1 } = visual;
  if (!Number.isFinite(height) || height <= 0 || !Number.isFinite(offsetTop) ||
      !Number.isFinite(scale) || scale < 0.98 || scale > maxZoom) return null;
  if (![fixed.top, fixed.bottom].every(Number.isFinite)) return null;
  return {
    height: Math.round(height),
    top: Math.round(offsetTop - fixed.top),
    // A negative adjustment is intentional when the fixed viewport is shorter.
    bottom: Math.round(fixed.bottom - (offsetTop + height)),
  };
}

// The installed app's page is exactly one screen tall, so an iPhone can only show a
// low box by sliding the whole page up behind the keyboard. Panels don't slide with
// it: they stay where they are on the glass. Following the slide as well pushed
// them down by the same distance, behind the keyboard.
export const onGlass = (visual) => ({ height: visual.height, scale: visual.scale ?? 1, offsetTop: 0 });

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

const RESULTS = 170; // px for about three results
const textTypes = new Set(["text", "search", "email", "url", "tel", "number", "password"]);
function textEntry(node) {
  return !!node && !node.readOnly && !node.disabled && (
    node.isContentEditable || node.tagName === "TEXTAREA" ||
    (node.tagName === "INPUT" && textTypes.has(node.type))
  );
}

// Standalone iOS can leave VisualViewport reporting keyboard-sized geometry
// briefly after the editor has closed. Once focus is gone, don't let that
// stale value keep moving/hiding the app chrome indefinitely.
export function standaloneKeyboardState(previous, sample, sinceBlur = Infinity) {
  const prior = sample.editing || sinceBlur < 750 ? previous : previous && { ...previous, open: false };
  return keyboardState(prior, sample);
}

export function initMobileViewport() {
  const root = document.documentElement;
  const app = document.querySelector("#app"), nav = app?.querySelector(":scope > .side"), fab = document.querySelector("#fab");
  if (!nav || !fab) return;
  const mobile = matchMedia("(max-width: 899px)");
  const standalone = matchMedia("(display-mode: standalone)");
  const vv = window.visualViewport;
  const fabHome = document.createComment("fab-home");
  fab.before(fabHome);

  function syncFab() {
    // The add button belongs to the frame; edit buttons belong in the header.
    if (root.classList.contains("mobile-app-shell") && fab.hasAttribute("data-add")) {
      if (fab.parentElement !== app) app.append(fab);
    } else if (fab.previousSibling !== fabHome) fabHome.after(fab);
  }
  function syncShell() {
    const useFrame = mobile.matches && (standalone.matches || navigator.standalone === true);
    if (useFrame !== root.classList.contains("mobile-app-shell")) {
      const scroll = pageScrollY();
      root.classList.toggle("mobile-app-shell", useFrame);
      if (useFrame) window.scrollTo(0, 0);
      scrollPage(scroll);
    }
    syncFab();
  }
  syncShell();
  new MutationObserver(syncFab).observe(fab, { attributes: true, attributeFilter: ["data-add"] });
  const touch = matchMedia("(pointer: coarse)");
  // Measure the browser's actual fixed positioning origin. Some engines
  // already resize it with the visual viewport, so layoutHeight alone can
  // overcorrect the footer. This noninteractive probe never receives input.
  const probe = document.createElement("div");
  probe.className = "mobile-viewport-probe";
  probe.setAttribute("aria-hidden", "true");
  document.body.append(probe);

  const vars = ["--mobile-viewport-top", "--mobile-viewport-bottom", "--mobile-viewport-height", "--mobile-nav-height"];
  let keyboard = null, frame = 0, timers = [], enabled = false, wasEditing = false, blurAt = -Infinity;
  const set = (key, value) => {
    if (root.style.getPropertyValue(key) !== value) root.style.setProperty(key, value);
  };

  // Slides the page back once the box is clear of the keyboard, so taps land where
  // things are drawn. A few tries for each box, never a tug of war with a finger.
  let slides = 0;
  function undoSlide() {
    if (slides >= 8 || !(window.scrollY || window.scrollX || vv?.offsetTop > 1)) return;
    slides++;
    window.scrollTo(0, 0);
  }
  function keepFieldVisible(field, geometry, offset) {
    const scroll = field.closest(".sbody, #tools:modal, .tb-panel:modal") ||
      (root.classList.contains("mobile-app-shell") ? field.closest("#app > .main") : null);
    if (!scroll) return;
    const area = scroll.getBoundingClientRect(), rect = field.getBoundingClientRect();
    const header = scroll.matches("#tools") ? scroll.querySelector("header") : null;
    const top = Math.max(area.top + (header?.offsetHeight || 0), offset) + 10;
    // A pinned row of buttons covers the end of the panel.
    const foot = [...scroll.querySelectorAll(".tb-panel-foot, .act-row")].find((x) => x.offsetHeight);
    const bottom = Math.min(area.bottom, offset + geometry.height) - (foot?.offsetHeight || 0) - 10;
    if (bottom <= top) return;
    // Results open under a search box in a panel, so leave them room.
    if (!scroll.matches("#app > .main") && field.matches('[type="search"], #l-q') && bottom - rect.bottom < RESULTS) {
      scroll.scrollTop += rect.top - top;
      return;
    }
    // For a very tall textarea prioritise its top rather than oscillate.
    if (rect.height > bottom - top || rect.top < top) {
      if (rect.top < top || rect.top > bottom) scroll.scrollTop += rect.top - top;
    } else if (rect.bottom > bottom) scroll.scrollTop += rect.bottom - bottom;
  }

  function update() {
    frame = 0;
    syncShell();
    if (!mobile.matches) {
      enabled = false;
      keyboard = null;
      wasEditing = false;
      blurAt = -Infinity;
      root.classList.remove("mobile-keyboard-open");
      for (const variable of vars) root.style.removeProperty(variable);
      return;
    }
    enabled = true;
    const fixed = probe.getBoundingClientRect();
    const active = document.activeElement, installed = root.classList.contains("mobile-app-shell");
    const editing = (touch.matches || navigator.maxTouchPoints > 0) && textEntry(active);
    const visual = vv || { height: window.innerHeight };
    const geometry = viewportGeometry(fixed, installed ? onGlass(visual) : visual, editing ? TYPING_ZOOM : undefined);
    const navHeight = nav.offsetHeight;
    if (navHeight > 0) set("--mobile-nav-height", navHeight + "px");
    if (!geometry) {
      // Pinch zoom is user-controlled. Don't chase the panned viewport.
      keyboard = null;
      root.classList.remove("mobile-keyboard-open");
      for (const variable of vars.slice(0, 3)) root.style.removeProperty(variable);
      return;
    }
    if (wasEditing && !editing) blurAt = performance.now();
    wasEditing = editing;
    const sample = {
      // Zoom shrinks the visible height too. Only the rest is the keyboard.
      height: Math.round(geometry.height * (vv?.scale || 1)),
      layoutHeight: Math.max(fixed.height, root.clientHeight, window.innerHeight),
      width: window.innerWidth,
      editing,
    };
    keyboard = installed ? standaloneKeyboardState(keyboard, sample, performance.now() - blurAt) : keyboardState(keyboard, sample);
    if (installed && !keyboard.open) {
      // The installed app frame already occupies the layout viewport. A
      // stale visual offset must never raise its footer or ordinary panels.
      for (const variable of vars.slice(0, 3)) root.style.removeProperty(variable);
      // Safari may scroll the otherwise locked document to reveal a focused
      // control. Reset only that outer scroll, never the user's content scroll.
      if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
    } else {
      set("--mobile-viewport-top", geometry.top + "px");
      set("--mobile-viewport-bottom", geometry.bottom + "px");
      set("--mobile-viewport-height", geometry.height + "px");
    }
    root.classList.toggle("mobile-keyboard-open", keyboard.open);
    if (!keyboard.open || !textEntry(active)) return;
    keepFieldVisible(active, geometry, installed ? 0 : vv?.offsetTop || 0);
    if (installed) undoSlide();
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
    timers = [80, 250, 550, 850].map(ms => setTimeout(schedule, ms));
  }

  mobile.addEventListener("change", settle);
  standalone.addEventListener("change", settle);
  vv?.addEventListener("resize", schedule, { passive: true });
  vv?.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("orientationchange", settle, { passive: true });
  window.addEventListener("pageshow", settle);
  document.addEventListener("visibilitychange", settle);
  document.addEventListener("focusin", () => { slides = 0; settle(); });
  document.addEventListener("focusout", settle);
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(schedule).observe(nav);
  const observer = new MutationObserver(settle);
  for (const sheet of document.querySelectorAll("#sheet, #eps, #tools, .tb-panel"))
    observer.observe(sheet, { attributes: true, attributeFilter: sheet.tagName === "DIALOG" ? ["open"] : ["class"] });
  update();
}
