import { animate, RM } from "./motion.js";

export function visible(node) {
  const r = node?.getBoundingClientRect();
  return !!r?.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
}

export function tween(node, frames, time = "--menu-time", delay = 0, ease = "--ease-out") {
  if (!node) return;
  const a = animate(node, frames, time, ease);
  if (a && delay) a.effect.updateTiming({ delay, fill: "backwards" });
  return a;
}

export function retire(node, frames, time, delay) {
  const a = tween(node, frames, time, delay);
  const clear = () => node.remove();
  if (a) a.finished.then(clear, clear);
  else clear();
}

// Read both regular numeric labels and the combined hours/minutes KPI.
// Whole numbers written with commas, like 1,361.
const GROUPED = /^\d{1,3}(,\d{3})+$/;
export function numericLabel(label) {
  const runtime = label.match(/^(\d+)h (\d+)m$/);
  if (runtime) return +runtime[1] * 60 + +runtime[2];
  if (GROUPED.test(label)) return +label.replaceAll(",", "");
  const match = label.match(/^(\d+(?:\.(\d+))?)(% match|%| ★|d| days?| titles?)?$/);
  return match ? +match[1] : NaN;
}

// The final text remains the source of truth, including on interruption.
export function countTo(node, from, time = "--chart-time", ease = "--ease-out") {
  if (!node || RM.matches || node.childElementCount) return;
  const label = node.textContent;
  const runtime = label.match(/^(\d+)h (\d+)m$/);
  const match = label.match(/^(\d+(?:\.(\d+))?)(% match|%| ★|d| days?| titles?)?$/);
  const end = numericLabel(label);
  if (!Number.isFinite(end) || !Number.isFinite(from) || from === end) return;
  const a = animate(node, [{ opacity: 0.94 }, { opacity: 1 }], time, ease);
  if (!a) return;
  node.dataset.finalValue = label;
  function frame() {
    if (!node.isConnected) return;
    const p = a.effect.getComputedTiming().progress;
    if (p == null || a.playState !== "running" || RM.matches) {
      node.textContent = label;
      delete node.dataset.finalValue;
      return;
    }
    const n = from + (end - from) * p;
    const rounded = Math.round(n);
    const value = runtime
      ? Math.floor(rounded / 60) + "h " + (rounded % 60) + "m"
      : GROUPED.test(label) ? rounded.toLocaleString("en-GB") : n.toFixed(match[2]?.length || 0) + (match[3] || "");
    if (node.textContent !== value) node.textContent = value;
    requestAnimationFrame(frame);
  }
  frame();
}
