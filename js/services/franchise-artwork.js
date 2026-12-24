// Optional, lazy catalogue artwork. Membership and viewing progress work
// offline without this cache; nothing here writes to the diary/watchlist.
import { IMG } from "../core/constants.js";
import { appState } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { catalogueKey } from "../core/franchise-catalogue.js";
import { request } from "./discovery-requests.js";

const storageKey = "stubs:franchise-artwork:v1";
let cache, observer, active = 0, apiKey = "";
const queue = new Map(), attempted = new Set(), observing = new Set();
function artCache() {
  if (cache) return cache;
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    cache = data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch { cache = {}; }
  return cache;
}
export function catalogueArtwork(item) {
  const record = artCache()[catalogueKey(item)];
  return { po: safeImg(record?.po), bd: safeImg(record?.bd) };
}
function install(node, record) {
  if (!node.isConnected || node.querySelector("img")) return;
  const landscape = node.dataset.artLayout === "grid" || node.dataset.artLayout === "cover";
  const path = landscape ? record.bd || record.po : record.po || record.bd;
  if (!path) return;
  const isPoster = path === record.po, img = document.createElement("img");
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  img.src = IMG + (isPoster ? "w342" : "w780") + path;
  if (node.dataset.artLayout === "cover") {
    if (isPoster) node.classList.add("single-poster");
    const cover = document.createElement("span");
    cover.className = "smart-cover" + (!isPoster ? " backdrop" : "");
    cover.append(img);
    node.append(cover);
  } else {
    img.className = isPoster ? "smart-portrait" : "smart-landscape";
    node.prepend(img);
  }
}
function pump() {
  while (active < 3 && queue.size && appState.config?.tmdb?.trim()) {
    const [key,nodes] = queue.entries().next().value;
    queue.delete(key);
    const live = [...nodes].filter(node=>node.isConnected);
    if (!live.length || attempted.has(key)) continue;
    const match = /^(film|tv):(\d+)$/.exec(key);
    if (!match) continue;
    attempted.add(key);
    active++;
    request("/" + (match[1] === "film" ? "movie" : "tv") + "/" + match[2], {}).then(data => {
      if (Number(data?.id) !== Number(match[2])) return;
      const record = { po: safeImg(data.poster_path), bd: safeImg(data.backdrop_path) };
      if (!record.po && !record.bd) return;
      artCache()[key] = record;
      try { localStorage.setItem(storageKey,JSON.stringify(cache)); } catch {}
      // The app may have re-rendered while the request was in flight.
      for (const node of document.querySelectorAll("[data-catalogue-art]"))
        if (node.dataset.catalogueArt === key) install(node,record);
    }).catch(()=>{}).finally(()=>{ active--; pump(); });
  }
}
function enqueue(node) {
  const key = node.dataset.catalogueArt;
  const record = artCache()[key], art = {po:safeImg(record?.po),bd:safeImg(record?.bd)};
  if (art.po || art.bd) return install(node,art);
  if (attempted.has(key)) return;
  if (!queue.has(key)) queue.set(key,new Set());
  queue.get(key).add(node);
  pump();
}
export function observeCatalogueArtwork(root) {
  const key = appState.config?.tmdb?.trim() || "";
  if (key !== apiKey) {
    observer?.disconnect(); observing.clear(); queue.clear(); attempted.clear(); apiKey = key;
  }
  // Multiple live surfaces (Home, detail sheets and search dialogs) can
  // coexist. Prune disconnected nodes instead of interrupting other views.
  for (const node of observing) {
    if (!node.isConnected || node.querySelector("img")) {
      observer?.unobserve(node); observing.delete(node);
    }
  }
  for (const [id,nodes] of queue) {
    for (const node of nodes) if (!node.isConnected) nodes.delete(node);
    if (!nodes.size) queue.delete(id);
  }
  if (!key || !root || typeof IntersectionObserver === "undefined") return;
  observer ||= new IntersectionObserver(entries=>{
    for (const entry of entries) if (entry.isIntersecting) {
      observer.unobserve(entry.target);
      observing.delete(entry.target);
      enqueue(entry.target);
    }
  }, { rootMargin:"120px" });
  for (const node of root.querySelectorAll("[data-catalogue-art]")) {
    if (!node.querySelector("img") && !observing.has(node)) {
      observing.add(node); observer.observe(node);
    }
  }
}
