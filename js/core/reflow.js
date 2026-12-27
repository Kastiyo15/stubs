import { animate, RM } from "./motion.js";

const running = new WeakMap();
const busy = new Set();
const counts = { list: "diary-count", wlist: "watch-count", "seen-grid": "seen-count", "l-items": "l-prog", "smart-titles": "smart-result-count", "collection-grid": "collection-results" };
const shown = (r) =>
  r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;

function measure(box) {
  const entries = new Map();
  for (const node of box.children) {
    const button = node.firstElementChild;
    const key = node.dataset.k ?? button?.dataset.id ?? button?.dataset.lid ?? button?.dataset.smart;
    if (!key || !node.matches(".card,.li")) continue;
    const rect = node.getBoundingClientRect();
    if (rect.top > innerHeight && entries.size) break;
    if (shown(rect)) {
      const art = node.querySelector(".cimg");
      entries.set(key, {
        node,
        rect,
        art: art?.getBoundingClientRect(),
        image: art?.style.getPropertyValue("--img"),
        focus: button?.style.getPropertyValue("--card-fy"),
      });
    }
    if (entries.size >= 40) break;
  }
  return entries;
}

// Capture before changing grid classes, including nested full-page renders.
// On interruption read the current visual positions before cancelling.
export function reflow(id, paint) {
  const box = document.getElementById(id);
  if (RM.matches || !box?.offsetWidth || busy.has(id)) return paint();
  const before = measure(box);
  const height = box.offsetHeight;
  const layout = box.className;
  const count = document.getElementById(counts[id]);
  const label = count?.textContent;
  running.get(box)?.forEach((a) => a.cancel());
  busy.add(id);
  try {
    return paint();
  } finally {
    busy.delete(id);
    const dest = document.getElementById(id);
    if (dest?.offsetWidth && !RM.matches) {
      const after = measure(dest);
      const moves = [];
      running.set(dest, moves);
      const play = (node, frames, time = "--card-time") => {
        const a = animate(node, frames, time);
        if (a) moves.push(a);
        return a;
      };
      const counter = document.getElementById(counts[id]);
      if (counter && label !== counter.textContent)
        play(
          counter,
          [
            { opacity: 0.35, translate: "0 3px" },
            { opacity: 1, translate: "0 0" },
          ],
          "--menu-time",
        );
      const delta = height - dest.offsetHeight;
      if (delta && Math.abs(delta) < innerHeight && id !== "l-items") {
        const margin = parseFloat(getComputedStyle(dest).marginBottom);
        play(dest, [{ marginBottom: margin + delta + "px" }, { marginBottom: margin + "px" }]);
      }
      const origin = dest.getBoundingClientRect();
      for (const [key, { node, rect: end, art }] of after) {
        const start = before.get(key)?.rect;
        if (!start) {
          play(node, [
            { opacity: 0, scale: ".97", translate: "0 6px" },
            { opacity: 1, scale: "1", translate: "0 0" },
          ]);
          continue;
        }
        const x = start.left - end.left,
          y = start.top - end.top;
        const dw = end.width - start.width,
          dh = end.height - start.height;
        if (Math.max(...[x, y, dw, dh].map(Math.abs)) < 0.5) continue;
        // Uniform scale preserves type and artwork. Reveal extra space with
        // a moving clip when the aspect ratio changes between layouts.
        const scale = Math.min(1.28, Math.max(0.97, start.width / end.width));
        const from = {
          translate: x + "px " + y + "px",
          scale: String(scale),
          transformOrigin: "0 0",
        };
        const to = { translate: "0 0", scale: "1", transformOrigin: "0 0" };
        if (Math.abs(dw) + Math.abs(dh) > 1) {
          from.clipPath =
            "inset(0 " +
            Math.max(0, end.width - start.width / scale) +
            "px " +
            Math.max(0, end.height - start.height / scale) +
            "px 0 round 14px)";
          to.clipPath = "inset(0 0 0 0 round 14px)";
        }
        play(node, [from, to]);
        const old = before.get(key);
        if (art && old.art && old.image && Math.abs(art.width - old.art.width) > 2) {
          // Crop the old cover into the destination while its new source loads.
          // Only the isolated artwork layer resizes, never the grid tracks.
          const cover = document.createElement("div");
          cover.className = "flying-cover";
          cover.style.backgroundImage = old.image;
          cover.style.backgroundPosition = "center " + (old.focus || "25%");
          dest.append(cover);
          const frame = (r) => ({
            translate: r.left - origin.left + "px " + (r.top - origin.top) + "px",
            width: r.width + "px",
            height: r.height + "px",
          });
          const a = play(cover, [
            { ...frame(old.art), opacity: 1 },
            { offset: 0.65, opacity: 0.92 },
            { ...frame(art), opacity: 0 },
          ]);
          const clear = () => cover.remove();
          if (a) a.finished.then(clear, clear);
          else clear();
        }
      }
      // Only removed DOM nodes become inert exit layers. They never take
      // part in layout, hit testing, score lookups or the next measurement.
      for (const [key, { node, rect }] of before) {
        if (after.has(key) || node.isConnected || layout !== dest.className) continue;
        const layer = document.createElement("div");
        layer.className = "card-exit";
        layer.inert = true;
        layer.style.cssText =
          "left:" +
          (rect.left - origin.left) +
          "px;top:" +
          (rect.top - origin.top) +
          "px;width:" +
          rect.width +
          "px;height:" +
          rect.height +
          "px";
        node.querySelectorAll("[data-score]").forEach((n) => n.removeAttribute("data-score"));
        layer.append(node);
        dest.append(layer);
        const a = play(
          layer,
          [
            { opacity: 1, scale: "1" },
            { opacity: 0.85, scale: ".97", offset: 0.38 },
            { opacity: 0, scale: ".97" },
          ],
          "--release-time",
        );
        const remove = () => layer.remove();
        if (a) a.finished.then(remove, remove);
        else remove();
      }
      Promise.allSettled(moves.map((a) => a.finished)).then(() => {
        if (running.get(dest) === moves) running.delete(dest);
      });
    }
  }
}
