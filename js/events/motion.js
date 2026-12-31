import { RM, animate, changeMotion } from "../core/motion.js";

const selectors = [
  ".nav button",
  "[data-list-tab]",
  "[data-list-kind]",
  "[data-continue-tab]",
  "[data-smart-layout]",
  "[data-smart-filter]",
  ".vt button",
  "[data-kind]",
  "[data-kind-set]",
  "[data-discovery]",
  "[data-category]",
  "[data-stat]",
  "[data-settings-tab]",
  ".page-tabs [data-ftab]",
  ".page-tabs [data-tab]",
  "[data-genre-sort]",
  "[data-mode]",
  "[data-sm]",
  "[data-sk]",
  "[data-status]",
  "[data-lfilt]",
  '[data-act="ep-mode"]',
  '[data-act="d-status"]',
  '[data-act="l-src"]',
];
const glides = new Map();
function rectangle(element, parent) {
  const r = element.getBoundingClientRect(),
    p = parent.getBoundingClientRect();
  return {
    x: r.left - p.left + parent.scrollLeft - parent.clientLeft + (r.width - element.offsetWidth) / 2,
    y: r.top - p.top + parent.scrollTop - parent.clientTop + (r.height - element.offsetHeight) / 2,
    w: element.offsetWidth,
    h: element.offsetHeight,
  };
}
function pill(button) {
  const selector = selectors.find((s) => button.matches(s));
  if (!selector || button.getAttribute("aria-pressed") === "true") return;
  const group = button.parentElement;
  const previous = Array.from(group.children).find(
    (node) => node.matches(selector) && node.getAttribute("aria-pressed") === "true",
  );
  if (!previous) return;
  const key = selector === ".vt button" ? button.closest("section")?.id + selector : selector;
  const running = glides.get(key);
  const from = running?.pill.isConnected ? rectangle(running.pill, group) : rectangle(previous, group);
  const line = !!button.closest(".page-tabs");
  if (line && !running?.pill.isConnected) {
    from.y += from.h - 3;
    from.h = 3;
  }
  running?.stop();
  const index = Array.from(document.querySelectorAll(selector)).indexOf(button);
  // Discover and Stats replace their toolbar in the same click.
  requestAnimationFrame(() => {
    const selected = button.isConnected ? button : document.querySelectorAll(selector)[index];
    if (
      !selected?.animate ||
      !selected.offsetWidth ||
      selected.getAttribute("aria-pressed") !== "true" ||
      RM.matches
    )
      return;
    const parent = selected.parentElement;
    const css = getComputedStyle(selected);
    const fill = line ? css.borderBottomColor : css.backgroundColor;
    const pill = document.createElement("span");
    pill.className = "motion-pill";
    pill.setAttribute("aria-hidden", "true");
    pill.style.background = fill;
    pill.style.borderRadius = line ? "3px" : css.borderRadius;
    parent.classList.add("glide-group");
    const to = rectangle(selected, parent);
    if (line) {
      to.y += to.h - 3;
      to.h = 3;
    }
    const vertical = Math.abs(to.y - from.y) > Math.abs(to.x - from.x);
    // Each edge travels independently. Cap the stretch on long jumps.
    function frame(t, stretch) {
      const mix = (a, b) => a + (b - a) * t;
      let x = mix(from.x, to.x),
        y = mix(from.y, to.y),
        w = mix(from.w, to.w),
        h = mix(from.h, to.h);
      if (vertical) {
        const extra = stretch * Math.min(Math.abs(to.y - from.y) * 0.32, 24);
        if (to.y < from.y) y -= extra;
        h += extra;
      } else {
        const extra = stretch * Math.min(Math.abs(to.x - from.x) * 0.32, 30);
        if (to.x < from.x) x -= extra;
        w += extra;
      }
      return { transform: `translate3d(${x}px,${y}px,0)`, width: w + "px", height: h + "px" };
    }
    selected.classList.add("glide-destination");
    parent.append(pill);
    const animation = animate(
      pill,
      [
        frame(0, 0),
        { ...frame(0, 0.68), offset: 0.17 },
        { ...frame(0.35, 1), offset: 0.4 },
        { ...frame(0.86, 0.45), offset: 0.8 },
        frame(1, 0),
      ],
      "--pill-time",
      "--ease",
    );
    let stopped = false;
    function stop() {
      if (stopped) return;
      stopped = true;
      animation?.cancel();
      pill.remove();
      selected.classList.remove("glide-destination");
      parent.classList.remove("glide-group");
      if (glides.get(key)?.pill === pill) glides.delete(key);
    }
    if (!animation) return stop();
    glides.set(key, { pill, stop });
    animation.finished.then(stop, stop);
  });
}

// Older engines don't expose ::details-content. Measure once per endpoint.
const folds = new WeakMap();
function toggleFallback(event, summary) {
  if (RM.matches || event.defaultPrevented || event.target.closest("button,input,a,select")) return;
  const box = summary.parentElement;
  if (!(box instanceof HTMLDetailsElement) || !box.animate || box.matches(".home-more")) return;
  event.preventDefault();
  const previous = folds.get(box);
  const opening = previous ? !previous.opening : !box.open;
  const start = box.getBoundingClientRect().height;
  previous?.animation.cancel();
  box.open = opening;
  const end = box.getBoundingClientRect().height;
  box.open = true;
  box.classList.add("folding");
  const animation = animate(
    box,
    [{ height: start + "px" }, { height: end + "px" }],
    "--fold-time",
    "--ease",
  );
  folds.set(box, { animation, opening });
  function finish() {
    if (folds.get(box)?.animation !== animation) return;
    folds.delete(box);
    box.open = opening;
    box.classList.remove("folding");
  }
  animation.finished.then(finish, finish);
}

export let lastTrigger;
export function initMotion() {
  // A dragged pointer can retain :active even after leaving its initial target.
  let pressed;
  function resetPress() {
    pressed?.classList.remove("press-cancelled");
    pressed = null;
  }
  function positionPicker(select) {
    const rect = select.getBoundingClientRect();
    const below = innerHeight - rect.bottom;
    const above =
      below < Math.min(select.options.length * 38 + 20, 380, innerHeight * 0.46) && rect.top > below;
    select.style.setProperty("--picker-origin", above ? "bottom" : "top");
    select.style.setProperty("--picker-shift", above ? "4px" : "-4px");
  }
  document.addEventListener("focusin", (e) => {
    if (e.target.matches("select")) positionPicker(e.target);
  });
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary) return;
      resetPress();
      if (e.target.matches("select")) positionPicker(e.target);
      if (!RM.matches) pressed = e.target.closest("button,[role=button],.switch input");
    },
    true,
  );
  document.addEventListener(
    "pointerout",
    (e) => {
      if (pressed && pressed.contains(e.target) && !pressed.contains(e.relatedTarget))
        pressed.classList.add("press-cancelled");
    },
    true,
  );
  for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, resetPress);
  const native =
    CSS.supports("interpolate-size:allow-keywords") &&
    CSS.supports("selector(details::details-content)") &&
    CSS.supports("transition-behavior:allow-discrete");
  document.addEventListener(
    "change",
    (e) => {
      if (e.target.id === "c-motion") changeMotion(e.target);
    },
    true,
  );
  document.addEventListener(
    "click",
    (event) => {
      const button = event.target.closest("button,[role=button],summary");
      lastTrigger = button?.getBoundingClientRect();
      const captured = lastTrigger;
      setTimeout(() => {
        if (lastTrigger === captured) lastTrigger = null;
      }, 500);
      if (RM.matches || !button) return;
      if (button.matches("summary") && !native) toggleFallback(event, button);
      else pill(button);
    },
    true,
  );
  window.addEventListener("resize", () => {
    for (const g of glides.values()) g.stop();
  });
}
