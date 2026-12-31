// Puts the Recent activity strip on the Diary page and opens its full timeline.
import { popup } from "../components/dialog.js";
import { stripHtml, timelineDays } from "../components/recent-activity.js";
import { $ } from "../core/dom.js";
import { libraryRows } from "../core/library.js";
import { readPreferenceRaw, writePreferenceRaw } from "../core/preference-store.js";
import { recentActivity } from "../core/recent-activity.js";
import { ui } from "../core/state.js";

// Whether the strip is closed is kept on this device only.
const CLOSED = "recentclosed", PAGE = 80;
let cache = {};
function items() {
  const source = libraryRows();
  if (cache.source !== source || cache.kind !== ui.kind) cache = { source, kind: ui.kind, list: recentActivity(source, ui.kind) };
  return cache.list;
}
// It follows All, Films and TV. A search or any other filter is a question about
// the diary itself, so the strip steps aside for the answer.
const narrowed = () => !!(ui.q.trim() || ui.facet || ui.liked || ui.fav || ui.watching || ui.fy !== "all" || ui.fm !== "all" || ui.fr !== "any" || Object.keys(ui.extra).length);

export function drawRecent() {
  const box = $("#diary-recent"), html = narrowed() ? "" : stripHtml(items(), readPreferenceRaw(CLOSED) !== "1");
  box.hidden = !html;
  // Left alone when nothing changed, so it keeps its place and focus.
  if (box.recent === html) return;
  box.recent = html;
  box.innerHTML = html;
  const strip = box.firstElementChild;
  if (strip) strip.ontoggle = () => {
    writePreferenceRaw(CLOSED, strip.open ? "0" : "1");
    box.recent = "";
  };
}

export function openTimeline() {
  const list = items();
  let shown = PAGE;
  popup({ film: "Films you watched", tv: "TV you watched" }[ui.kind] || "Everything you watched", '<div id="recent-timeline"></div>');
  const box = $("#recent-timeline");
  const draw = () => {
    box.innerHTML = timelineDays(list.slice(0, shown)) + (list.length > shown ? '<button type="button" class="btn" id="recent-more">Show more</button>' : "");
    const more = box.querySelector("#recent-more");
    if (more) more.onclick = () => {
      const from = shown;
      shown += PAGE;
      draw();
      box.querySelectorAll(".tool-row")[from]?.focus({ preventScroll: true });
    };
  };
  draw();
}
