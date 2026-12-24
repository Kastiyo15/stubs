import { watchOrderDescription } from "../core/franchise-watch-order.js";
import { catalogueKey } from "../core/franchise-catalogue.js";
import { observeCatalogueArtwork } from "../services/franchise-artwork.js";
import { smartQaBtn } from "../components/quick-actions.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { listArtwork } from "../core/smart-list-model.js";
import { newList } from "../features/list-editor.js";
import { ui } from "../core/state.js";
import { setFranchiseFollow, availableFranchises } from "../core/franchise-library.js";
import { toast } from "../components/toast.js";

const status = { "in-progress": "In progress", completed: "Completed", "not-started": "Not started" };
function franchiseCard({l, progress:p}) {
  const covers = listArtwork(p.titles);
  const art = covers.map(a => '<span class="smart-cover' + (a.backdrop ? " backdrop" : "") + '"><img alt="" loading="lazy" decoding="async" src="' +
    IMG + (a.backdrop ? "w780" : "w342") + esc(a.path) + '"></span>').join("");
  const label = p.total ? p.completed + " of " + p.total + " completed" : "No released titles";
  return '<article class="card smart-card franchise-card' + (p.status === "completed" ? " collection-complete" : "") + '" data-k="franchise-' + esc(l.id) + '">' +
    '<button type="button" class="cmain" data-franchise="' + esc(l.id) + '">' +
    '<span class="cimg smart-art' + (covers.length === 1 && !covers[0].backdrop ? " single-poster" : "") + '"' +
    (l.catalogue && !covers.length && p.titles.length ? ' data-catalogue-art="' + esc(catalogueKey(p.titles[0])) + '" data-art-layout="cover"' : '') + '>' +
    '<span class="smart-art-fallback" aria-hidden="true"><svg class="i" viewBox="0 0 24 24"><rect x="3" y="4" width="8" height="13" rx="1.5"/><rect x="13" y="7" width="8" height="13" rx="1.5"/></svg></span>' + art +
    '<span class="collection-status ' + p.status + '">' + status[p.status] + '</span>' +
    (l.pinned ? '<span class="smart-pin franchise-pin" title="Pinned" aria-label="Pinned"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 3 9 9-3 1-2 5-3-3-6 6 6-6-3-3 5-2z"/></svg></span>' : "") + '</span>' +
    '<span class="smart-body"><span class="smart-title"><span class="title">' + esc(l.name) + '</span></span>' +
    '<span class="franchise-source">' + (l.catalogue ? (l.followed ? "Following · Catalogue" : l.matched ? "In your library · Catalogue" : "Catalogue") : "Custom franchise") + '</span>' +
    '<span class="collection-stat-row"><span>' + esc(label) + '</span>' +
    (p.averageRating != null ? '<span class="collection-rating">★ ' + p.averageRating.toFixed(1) + '</span>' : '') + '</span>' +
    (p.total ? '<progress class="collection-progress' + (p.status==="completed"?" complete":"") + '" max="' + p.total + '" value="' + p.completed + '" aria-label="' + p.percent + '% completed"></progress>' : "") +
    '<span class="franchise-card-count">' + (l.catalogue ? [p.titles.filter(e=>e.kind==="film").length + " films", ...(p.titles.some(e=>e.kind==="tv") ? [p.titles.filter(e=>e.kind==="tv").length + " TV"] : [])].join(" · ") : p.titles.length + (p.titles.length === 1 ? " title" : " titles")) + (p.upcoming ? " · " + p.upcoming + " upcoming" : "") +
    (p.total ? '<b>' + p.percent + '%</b>' : '') + '</span>' +
    (p.next ? '<span class="franchise-card-next" title="' + esc("Up next in "+watchOrderDescription[p.orderMode]+": "+p.next.title) + '">Up next: ' + esc(p.next.title) + '</span>' : "") +
    '</span></button>' + (l.catalogue ? '<button type="button" class="btn sm franchise-follow" data-franchise-follow="' + esc(l.id) + '" aria-pressed="' + !!l.followed + '" aria-label="' + esc((l.followed ? "Unfollow " : "Follow ") + l.name) + '">' + (l.followed ? '✓ Following' : '+ Follow') + '</button>' : smartQaBtn(l)) + '</article>';
}
export function franchiseShelf(rows, { dedicated = false, browseRows = [] } = {}) {
  const grid = $("#franchise-grid"), controls = $("#franchises .franchise-overview-filters"), browse = $("#franchise-catalogue");
  controls.hidden = !dedicated;
  $("#franchise-overview-note").hidden = !dedicated;
  $("#franchise-heading").textContent = dedicated ? "Your franchises" : "Franchises";
  for (const b of controls.querySelectorAll("[data-franchise-filter]"))
    b.setAttribute("aria-pressed", String(b.dataset.franchiseFilter === ui.franchiseFilter));
  const searching = !!ui.lq.trim() || ui.franchiseFilter !== "all";
  const create = '<button type="button" class="smart-create" data-act="franchise-add"><svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg><strong>Create custom franchise</strong></button>';
  grid.innerHTML = rows.length ? rows.map(franchiseCard).join("") + (dedicated && !searching ? create : "")
    : dedicated && !searching ? '<div class="smart-empty"><div><strong>No franchises tracked yet</strong><p>Follow a franchise below, or log or watchlist one of its titles.</p></div><button type="button" class="btn" data-act="franchise-add">Create custom franchise</button></div>'
    : '<div class="smart-empty"><div><strong>No matching tracked franchises</strong><p>' + (browseRows.length ? 'Matching catalogue franchises are shown below.' : 'Try another filter or search.') + '</p></div>' +
      (!browseRows.length ? '<button type="button" class="btn" data-act="franchise-clear">Clear filters</button>' : '') + '</div>';
  browse.hidden = !dedicated || !browseRows.length;
  $("#franchise-catalogue-grid").innerHTML = browse.hidden ? "" : browseRows.map(franchiseCard).join("");
  observeCatalogueArtwork($("#franchises"));
}

export function toggleFranchiseFollow(id) {
  const l = availableFranchises().find(x=>x.id===id && x.catalogue);
  if (!l) return false;
  if (!setFranchiseFollow(id,!l.followed)) { toast("Couldn’t save on this device. Check storage."); return false; }
  toast(l.followed ? (l.matched ? "Unfollowed. Still tracked from your library." : "Franchise unfollowed.") : "Franchise followed.");
  return true;
}
export function newFranchise() { return newList(undefined, {franchise:true}); }
