import { readPreferenceRaw, writePreferenceRaw } from "./preference-store.js";
// One effective mode for CSS, scripted animations and smooth scrolling.
const system = matchMedia("(prefers-reduced-motion: reduce)");
const levels = { system: "System", full: "Full", reduced: "Reduced", off: "Off" };
let preference = "system";
try {
  const stored = readPreferenceRaw("motion");
  if (Object.hasOwn(levels, stored)) preference = stored;
} catch {}
const root = document.documentElement;
export const RM = {
  get matches() {
    return root.dataset.motion !== "full";
  },
};
const active = new Set();
function apply() {
  root.dataset.motion = preference === "system" ? (system.matches ? "reduced" : "full") : preference;
  if (RM.matches) for (const a of active) a.cancel();
}
apply();
system.addEventListener("change", apply);
export function motionField() {
  return `<div class="f motion-setting"><label for="c-motion">Motion</label><select id="c-motion" aria-describedby="motion-note">${Object.entries(
    levels,
  )
    .map(([v, name]) => `<option value="${v}" ${preference === v ? "selected" : ""}>${name}</option>`)
    .join(
      "",
    )}</select><p class="note" id="motion-note">System follows your device. Reduced keeps brief fades. Off makes changes instant. Applies immediately on this device.</p></div>`;
}
export function changeMotion(select) {
  if (!Object.hasOwn(levels, select.value)) return;
  preference = select.value;
  apply();
  try {
    if (!writePreferenceRaw("motion",preference)) throw Error("Storage unavailable");
  } catch {
    document.querySelector("#motion-note").textContent = "Motion changed for this session only.";
  }
}

// The build shortens "220ms" to ".22s", so read the unit as well as the number.
export function milliseconds(time) {
  const value = parseFloat(time);
  return /[\d.]s\s*$/i.test(time) ? value * 1000 : value;
}

export function animate(node, frames, duration = "--menu-time", ease = "--ease-out") {
  if (RM.matches || !node.animate) return;
  const css = getComputedStyle(root);
  const animation = node.animate(frames, {
    duration: milliseconds(css.getPropertyValue(duration)),
    easing: css.getPropertyValue(ease).trim(),
  });
  active.add(animation);
  const clear = () => active.delete(animation);
  animation.finished.then(clear, clear);
  return animation;
}

// Map a trigger centre to the nearest point on the floating surface.
export function origin(node, trigger) {
  const r = node.getBoundingClientRect();
  const x = trigger ? trigger.left + trigger.width / 2 : r.left + r.width / 2;
  const y = trigger ? trigger.top + trigger.height / 2 : r.top + r.height / 2;
  node.style.transformOrigin =
    Math.max(0, Math.min(x - r.left, r.width)) +
    "px " +
    Math.max(0, Math.min(y - r.top, r.height)) +
    "px";
  node.style.setProperty("--menu-shift", y > r.top + r.height / 2 ? "5px" : "-5px");
}
export function popMenu(node, trigger) {
  if (RM.matches) return;
  origin(node, trigger);
  node.classList.remove("menu-enter");
  void node.offsetWidth;
  node.classList.add("menu-enter");
}
// The real menu closes synchronously so its focus handling and keyboard state stay native.
export function exitMenu(menu) {
  if (RM.matches || menu.hidden || !menu.childElementCount) return;
  const copy = menu.cloneNode(true);
  copy.removeAttribute("id");
  copy.inert = true;
  copy.classList.remove("menu-enter");
  copy.classList.add("menu-exit");
  document.body.append(copy);
  copy.scrollTop = menu.scrollTop;
  copy.addEventListener("animationend", () => copy.remove(), { once: true });
  setTimeout(() => copy.remove(), 240);
}
