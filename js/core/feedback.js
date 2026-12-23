import { animate, RM } from "./motion.js";

export function visible(node) {
  const r = node?.getBoundingClientRect();
  return !!r?.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
}

export function tween(node, frames, time = "--menu-time", delay = 0) {
  const a = animate(node, frames, time);
  if (a && delay) a.effect.updateTiming({ delay, fill: "backwards" });
  return a;
}

export function retire(node, frames, time, delay) {
  const a = tween(node, frames, time, delay);
  const clear = () => node.remove();
  if (a) a.finished.then(clear, clear);
  else clear();
}

// The final text remains the source of truth, including on interruption.
export function countTo(node, from, time = "--chart-time") {
  if (!node || RM.matches || node.childElementCount) return;
  const label = node.textContent;
  const match = label.match(/^(\d+(?:\.(\d+))?)(% match|%| ★|d| days?| titles?)?$/);
  if (!match || !Number.isFinite(from) || from === +match[1]) return;
  const a = animate(node, [{ opacity: 0.94 }, { opacity: 1 }], time);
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
    const value = (from + (+match[1] - from) * p).toFixed(match[2]?.length || 0) + (match[3] || "");
    if (node.textContent !== value) node.textContent = value;
    requestAnimationFrame(frame);
  }
  frame();
}
