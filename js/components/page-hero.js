// The top of a full page about a person, a list or a challenge. It takes the
// place of the ordinary page heading while that page is open.
import { $, esc } from "../core/dom.js";
import { updateEdges } from "../events/drag-scroll.js";

export const showHero = (on) => document.documentElement.toggleAttribute("data-hero", on);
export const backLink = (back) => '<a class="hero-back" href="' + esc(back[0]) + '"><span aria-hidden="true">‹</span> <span>' + esc(back[1]) + "</span></a>";
// `title` is plain text; the other parts are HTML that is already escaped. `back`
// is where the link goes and its text, or a button as HTML.
export const hero = ({ back = "", title, sub = "", bio = "", face = "", acts = "" }) => '<header class="hero-head">' +
  (typeof back === "string" ? back : backLink(back)) +
  '<div class="hero-row">' + face + '<div class="hero-words"><h1 tabindex="-1">' + esc(title) + "</h1>" + (sub ? '<p class="hero-sub">' + sub + "</p>" : "") + (bio ? '<p class="hero-bio">' + bio + "</p>" : "") + "</div>" +
  (acts ? '<div class="hero-acts">' + acts + "</div>" : "") + "</div></header>";
// Buttons that act on somebody or something: data-KIND names the action, data-KEY says on whom.
export const actionButton = (kind, key = "id") => (action, id, label, name = "", more = "") => '<button type="button" class="btn sm' + more + '" data-' + kind + '="' + action + '" data-' + key + '="' + esc(id) + '"' + (name ? ' aria-label="' + esc(label + ": " + name) + '"' : "") + ">" + label + "</button>";
// Rarely needed choices, kept behind one button.
export const moreMenu = (label, buttons, look = "btn") => (buttons ? '<details class="more-menu"><summary class="' + look + '" aria-label="' + esc(label) + '">⋯</summary><div class="more-menu-list">' + buttons + "</div></details>" : "");
// tabs: [id, label, count]. They change what the page shows, not where it is.
export const pageTabs = (tabs, on, name, label) => '<nav class="page-tabs" aria-label="' + esc(label) + '">' + tabs.map(([id, text, count]) =>
  '<button type="button" data-' + name + '="' + id + '" aria-pressed="' + (id === on) + '">' + text + (Number.isFinite(count) && count ? " <small>" + count.toLocaleString() + "</small>" : "") + "</button>").join("") + "</nav>";
// A redrawn strip starts at its first tab, so bring the chosen one back into view.
export function showTab(root) {
  for (const nav of root.querySelectorAll(".page-tabs")) {
    const on = nav.querySelector('[aria-pressed="true"]');
    if (on) nav.scrollLeft += on.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - on.offsetWidth) / 2;
    updateEdges(nav);
    nav.onscroll = () => updateEdges(nav);
  }
}
export const tiles = (rows) => '<ul class="tiles">' + rows.filter(Boolean).map(([value, label]) => "<li><b>" + value + "</b><span>" + label + "</span></li>").join("") + "</ul>";
export const block = (title, body, side = "", id = "") => '<section class="page-part"' + (id ? ' aria-labelledby="' + id + '"' : "") + '><div class="part-head"><h2' + (id ? ' id="' + id + '"' : "") + ">" + title + "</h2>" + side + "</div>" + body + "</section>";

// One of several small parts on a busy page: a quiet heading over a thin line.
export const section = (id, title, body, side = "") => '<section class="pro-sec pro-' + id + '"><div class="pro-head"><h2>' + title + "</h2>" + (side ? '<div class="pro-side">' + side + "</div>" : "") + "</div>" + body + "</section>";

// A small card for something that needs an answer. All of it is HTML.
export const waitCard = ({ label, face, title, sub, note = "", acts }) => '<li class="wait-card"><p class="wait-label">' + label + '</p><div class="wait-main">' + face + "<div>" + title + (sub ? "<small>" + sub + "</small>" : "") + "</div></div>" +
  (note ? '<p class="note">' + note + "</p>" : "") + '<div class="person-acts">' + acts + "</div></li>";

// Starts a page inside Friends. Whoever fills it checks box.isConnected first,
// because the reader may have moved on.
export function startPage(id, title, back) {
  showHero(true);
  $("#friends").innerHTML = '<div id="' + id + '">' + hero({ back, title }) + '<p class="hint" role="status">Loading…</p></div>';
  return $("#" + id);
}
export function failed(box, message, retry, head = "") {
  if (!box.isConnected) return;
  box.innerHTML = head + '<p class="hint">' + esc(message) + "</p>" + (retry ? '<button type="button" class="btn sm" id="page-retry">Try again</button>' : "");
  if (retry) box.querySelector("#page-retry").onclick = retry;
  settle(box);
}
// The button that opened this page is gone, so reading carries on from its heading.
export const settle = (box) => { if (!document.activeElement || document.activeElement === document.body) box.querySelector("h1")?.focus({ preventScroll: true }); };

// Menus close when something else is pressed, or with Escape.
export function initMenus() {
  const shut = (keep) => document.querySelectorAll(".more-menu[open]").forEach((m) => { if (m !== keep) m.open = false; });
  document.addEventListener("click", (ev) => shut(ev.target.closest?.("summary")?.parentElement));
  document.addEventListener("keydown", (ev) => {
    const open = ev.key === "Escape" && document.querySelector(".more-menu[open]");
    if (!open) return;
    open.open = false;
    open.querySelector("summary").focus();
  });
}
