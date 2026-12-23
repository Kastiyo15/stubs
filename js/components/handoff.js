import { animate, RM } from "../core/motion.js";

const seen = new Set();
const sources = new WeakMap();
function remember(url) {
  seen.add(url);
  if (seen.size > 600) seen.delete(seen.values().next().value);
}

function metadata(node) {
  if (RM.matches) return;
  const card = node.closest(".cmain,.poster-choice,.res,.caststrip button,.disc-feature,.li");
  if (!card) return;
  const r = card.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return;
  for (const label of card.querySelectorAll(
    ":scope > :is(.cbody,.resume-copy,b,small,.lt,.feature-copy),:scope.res > span:last-child",
  ))
    animate(
      label,
      [
        { opacity: 0.62, translate: "0 3px" },
        { opacity: 1, translate: "0 0" },
      ],
      "--page-time",
    );
}

// CSS artwork uses the existing lazy observer. A separate cover keeps dates,
// ratings and detail controls usable while the browser fetches the image.
export function background(node, url) {
  if (!url || sources.get(node) === url) return;
  sources.set(node, url);
  node.style.setProperty("--img", "url(" + JSON.stringify(url) + ")");
  if (seen.has(url)) return;
  const image = new Image();
  image.src = url;
  if (image.complete && image.naturalWidth) return remember(url);
  const cover = document.createElement("span");
  cover.className = "art-cover art-loading";
  cover.setAttribute("aria-hidden", "true");
  node.prepend(cover);
  const timeout = setTimeout(() => cover.remove(), 15000);
  image.onload = image.onerror = () => {
    clearTimeout(timeout);
    if (image.naturalWidth) remember(url);
    if (!cover.isConnected || RM.matches || !image.naturalWidth) return cover.remove();
    metadata(node);
    cover.classList.remove("art-loading");
    cover.classList.add("art-unveil");
    cover.onanimationend = () => cover.remove();
    setTimeout(() => cover.remove(), 460);
  };
}

function track(img) {
  const url = img.src;
  if (!url || sources.get(img) === url) return;
  sources.set(img, url);
  img.classList.remove("broken", "art-ready", "art-loading");
  if (img.complete || seen.has(url)) {
    if (img.naturalWidth) remember(url);
    return;
  }
  img.classList.add("art-loading");
}

export function initHandoff() {
  function settle(event) {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains("art-loading")) return;
    img.classList.remove("art-loading");
    if (!img.naturalWidth) return;
    remember(img.src);
    if (RM.matches) return;
    img.classList.add("art-ready");
    metadata(img);
    setTimeout(() => img.classList.remove("art-ready"), 460);
  }
  document.addEventListener("load", settle, true);
  document.addEventListener("error", settle, true);
  const selector = "img[src],.hero[style]";
  function prepare(node) {
    if (node instanceof HTMLImageElement) track(node);
    else {
      const match = node.style.getPropertyValue("--img").match(/^url\(["']?(.+?)["']?\)$/);
      if (match) background(node, match[1]);
    }
  }
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes" && record.target instanceof HTMLImageElement)
        track(record.target);
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1 || !node.isConnected || node.closest(".card-exit")) continue;
        if (node.matches(selector)) prepare(node);
        node.querySelectorAll(selector).forEach(prepare);
      }
    }
  }).observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["src"],
  });
}
