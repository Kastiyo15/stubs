import { RM } from "../core/motion.js";

// Small artwork is shown directly. Remember requested URLs so rebuilt cards
// can paint from the browser cache without waiting for another observer tick.
const requested = new Set();
function remember(url) {
  requested.add(url);
  if (requested.size > 600) requested.delete(requested.values().next().value);
}

export function background(node, url) {
  if (!url) return;
  remember(url);
  node.style.setProperty("--img", "url(" + JSON.stringify(url) + ")");
}

export function observeArtwork(observer) {
  return {
    observe(node) {
      if (requested.has(node.dataset.art)) background(node, node.dataset.art);
      else observer.observe(node);
    },
    disconnect() {
      observer.disconnect();
    },
  };
}

// Only the large Discover feature gets a reveal, and only after a real wait.
const revealed = new Set();
export function featureArtwork(img, url) {
  if (img.src === url) return;
  img.classList.remove("broken", "art-ready");
  const start = performance.now();
  img.onload = () => {
    if (!img.isConnected || img.src !== url || revealed.has(url)) return;
    revealed.add(url);
    if (revealed.size > 100) revealed.delete(revealed.values().next().value);
    if (RM.matches || performance.now() - start < 180) return;
    const r = img.getBoundingClientRect();
    if (!r.width || r.bottom <= 0 || r.top >= innerHeight) return;
    img.classList.add("art-ready");
    img.onanimationend = () => img.classList.remove("art-ready");
  };
  img.src = url;
}
