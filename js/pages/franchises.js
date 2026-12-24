import { smartQaBtn } from "../components/quick-actions.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { listArtwork } from "../core/smart-list-model.js";
import { newList } from "../features/list-editor.js";
import { ui } from "../core/state.js";

const status = { "in-progress": "In progress", completed: "Completed", "not-started": "Not started" };
function franchiseCard({l, progress:p}) {
  const covers = listArtwork(p.titles);
  const art = covers.map(a => '<span class="smart-cover' + (a.backdrop ? " backdrop" : "") + '"><img alt="" loading="lazy" decoding="async" src="' +
    IMG + (a.backdrop ? "w780" : "w342") + esc(a.path) + '"></span>').join("");
  const label = p.total ? p.completed + " of " + p.total + " completed" : "No released titles";
  return '<article class="card smart-card franchise-card' + (p.status === "completed" ? " collection-complete" : "") + '" data-k="franchise-' + esc(l.id) + '">' +
    '<button type="button" class="cmain" data-franchise="' + esc(l.id) + '">' +
    '<span class="cimg smart-art' + (covers.length === 1 && !covers[0].backdrop ? " single-poster" : "") + '">' +
    '<span class="smart-art-fallback" aria-hidden="true"><svg class="i" viewBox="0 0 24 24"><rect x="3" y="4" width="8" height="13" rx="1.5"/><rect x="13" y="7" width="8" height="13" rx="1.5"/></svg></span>' + art +
    '<span class="collection-status ' + p.status + '">' + status[p.status] + '</span>' +
    (l.pinned ? '<span class="smart-pin franchise-pin" title="Pinned" aria-label="Pinned"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 3 9 9-3 1-2 5-3-3-6 6 6-6-3-3 5-2z"/></svg></span>' : "") + '</span>' +
    '<span class="smart-body"><span class="smart-title"><span class="title">' + esc(l.name) + '</span></span>' +
    '<span class="collection-stat-row"><span>' + esc(label) + '</span>' +
    (p.averageRating != null ? '<span class="collection-rating">★ ' + p.averageRating.toFixed(1) + '</span>' : '') + '</span>' +
    (p.total ? '<progress class="collection-progress' + (p.status==="completed"?" complete":"") + '" max="' + p.total + '" value="' + p.completed + '" aria-label="' + p.percent + '% completed"></progress>' : "") +
    '<span class="franchise-card-count">' + p.titles.length + (p.titles.length === 1 ? " title" : " titles") + (p.upcoming ? " · " + p.upcoming + " upcoming" : "") +
    (p.total ? '<b>' + p.percent + '%</b>' : '') + '</span>' +
    (p.next ? '<span class="franchise-card-next" title="' + esc(p.next.title) + '">Up next: ' + esc(p.next.title) + '</span>' : "") +
    '</span></button>' + smartQaBtn(l) + '</article>';
}
export function franchiseShelf(rows, { dedicated = false, hasFranchises = false } = {}) {
  const grid = $("#franchise-grid"), controls = $("#franchises .franchise-overview-filters");
  controls.hidden = !dedicated || !hasFranchises;
  for (const b of controls.querySelectorAll("[data-franchise-filter]"))
    b.setAttribute("aria-pressed", String(b.dataset.franchiseFilter === ui.franchiseFilter));
  if (!rows.length) {
    grid.innerHTML = hasFranchises
      ? '<div class="smart-empty"><div><strong>No matching franchises</strong><p>Try a different filter or search.</p></div><button type="button" class="btn" data-act="franchise-clear">Clear filters</button></div>'
      : '<div class="smart-empty"><div><strong>No franchises yet</strong><p>Group films, TV shows and entire collections in your own watch order.</p></div><button type="button" class="btn pri" data-act="franchise-add">Create a franchise</button></div>';
    return;
  }
  grid.innerHTML = rows.map(franchiseCard).join("") + (dedicated && !ui.lq && ui.franchiseFilter === "all" ?
    '<button type="button" class="smart-create" data-act="franchise-add"><svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg><strong>Create a franchise</strong></button>' : "");
}
export function newFranchise() { return newList(undefined, {franchise:true}); }
