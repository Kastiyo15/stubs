// Phones: the toolbar keeps only search and the Filters button. Sort, layout
// and the "View" menu move into the top of the filter sheet, and move back to
// their usual places on larger screens. Handlers are delegated or bound to the
// elements themselves, so moving the nodes keeps them working.
import { $ } from "../core/dom.js";

const PHONE = matchMedia("(max-width: 640px)");

const SETS = [
  { panel: "#df-panel", items: ["#sort", "#diary > .tb .vt"], more: "#diary-range .tb-more" },
  { panel: "#seen-panel", items: ["#seensort", "#watched > .tb .vt"], more: "#seen-range .tb-more" },
  { panel: "#wf-panel", items: ["#wsort", "#watch > .tb .vt"], more: "#watch-range .tb-more" },
  {
    panel: "#sd-panel",
    items: ["#smart-kind", "#smart-genre", "#smart-sort", "#smart-detail .smart-controls .vt"],
    more: "#smart-result-bar .tb-more",
  },
];

const prepared = [];

function prepare(set) {
  const panel = $(set.panel);
  if (!panel) return null;
  const group = document.createElement("div");
  group.className = "tb-group tb-view-group";
  group.hidden = true;
  group.innerHTML = '<h3 class="tb-name">Sort and view</h3><div class="tb-view-grid"></div><h3 class="tb-name">Filter by</h3>';
  panel.prepend(group);
  const box = group.querySelector(".tb-view-grid");
  // A comment marks each control's home so it can return to the same spot.
  const moves = set.items
    .map((sel) => document.querySelector(sel))
    .filter(Boolean)
    .map((node) => {
      const mark = document.createComment("tb-home");
      node.before(mark);
      return { node, mark };
    });
  const details = set.more ? document.querySelector(set.more) : null;
  const menu = details?.querySelector(".tb-more-menu");
  const extras = menu ? [...menu.children] : [];
  return { group, box, moves, details, menu, extras };
}

function place(p, phone) {
  p.group.hidden = !phone;
  for (const { node, mark } of p.moves) {
    if (phone) p.box.append(node);
    else mark.after(node);
  }
  if (p.menu) {
    for (const node of p.extras) (phone ? p.box : p.menu).append(node);
    p.details.open = false;
    p.details.hidden = phone;
  }
}

function sync() {
  for (const p of prepared) place(p, PHONE.matches);
  document.documentElement.classList.toggle("tb-compact", PHONE.matches);
}

function initMobileToolbar() {
  for (const set of SETS) {
    const p = prepare(set);
    if (p) prepared.push(p);
  }
  sync();
  PHONE.addEventListener("change", sync);
}

export { initMobileToolbar };
