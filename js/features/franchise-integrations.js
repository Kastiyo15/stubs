import { scrollPage } from "../core/page-scroll.js";
import { observeCatalogueArtwork } from "../services/franchise-artwork.js";
import { availableFranchises, trackedFranchises } from "../core/franchise-library.js";
import { franchiseLinks, franchiseContinuationSection, franchiseStatsSection } from "../components/franchise-links.js";
import { closeSheet } from "../components/sheets.js";
import { tool } from "../components/dialog.js";
import { discoverPolicy } from "../core/discover-preferences.js";
import { nopeSet } from "../core/discovery-feedback.js";
import { $ } from "../core/dom.js";
import { continuationKey, franchiseContinuations, franchiseMembership, franchiseStats } from "../core/franchise-integration.js";
import { raw } from "../core/library.js";
import { filterFranchises } from "../core/franchise-model.js";
import { render } from "../core/navigation.js";
import { editor, ui, viewState } from "../core/state.js";
import { knownLocation, locationFromResult } from "../core/title-location.js";
import { okDate, okYear, safeImg } from "../core/validation.js";
import { collectionCache } from "../services/collection-cache.js";
import { detailsCache } from "../services/tmdb.js";
import { openFranchiseDetail } from "../pages/smart-list-detail.js";

function detailsMeta(d) {
  const date = okDate(d.release_date || d.first_air_date);
  return {
    ...(date ? {releaseDate:date,year:okYear(date.slice(0,4))} : {}),
    ...(Array.isArray(d.genres) ? {gids:d.genres.map(g=>Number(g.id)).filter(n=>Number.isSafeInteger(n)&&n>0)} : {}),
    ...(typeof d.adult === "boolean" ? {adult:d.adult} : {}),
    ...(safeImg(d.poster_path) ? {po:safeImg(d.poster_path)} : {}),
    ...(safeImg(d.backdrop_path) ? {bd:safeImg(d.backdrop_path)} : {}),
    ...knownLocation(locationFromResult(d)),
  };
}
const pathOf = e => (e.kind==="tv"?"/tv/":"/movie/")+e.tmdb;
function lookup(e) {
  if (!e.tmdb) return {};
  const path = pathOf(e), detail = detailsCache.get(path)?.data;
  if (detail?.id === e.tmdb) return detailsMeta(detail);
  if (e.kind==="film") {
    const ref=collectionCache.membership(e.tmdb)?.value;
    const part=ref&&collectionCache.collection(ref.id)?.value.parts.find(p=>p.id===e.tmdb);
    if (part) return {...knownLocation(part), releaseDate:part.date, year:part.year || e.year, gids:part.gids, adult:part.adult, ...(part.po ? {po:part.po} : {})};
  }
  return {};
}

export function franchiseContinuationShelf(id,{discover=false,preferences=null,kind="both"}={}) {
  const data=raw(), rows=franchiseContinuations(trackedFranchises(data),data,{kind,discover,
    policy:preferences?discoverPolicy(preferences):null,excluded:discover?nopeSet():new Set(),metadata:discover?lookup:undefined});
  return {html:franchiseContinuationSection(rows,id),keys:rows.map(({next})=>continuationKey(next)).filter(Boolean), franchiseIds:rows.filter(({l})=>l.catalogue).map(({l})=>l.id)};
}
export function titleFranchiseMarkup(title) {
  const rows=raw();
  return franchiseLinks(franchiseMembership(title,availableFranchises(rows),rows));
}
export function refreshTitleFranchises() {
  const slot=$("#detail-franchises"), e=editor.detail;
  if (!slot || editor.sheetKind!=="detail" || !e) return;
  const markup=titleFranchiseMarkup(e);
  if (slot.dataset.markup===markup) return;
  slot.dataset.markup=markup;
  slot.innerHTML=markup;
  slot.hidden=!markup;
  observeCatalogueArtwork(slot);
}
export function franchiseStatistics() { const rows=raw(); return franchiseStatsSection(franchiseStats(trackedFranchises(rows),rows)); }
// For the Stats overview: the totals, and the franchises in progress with the best rated first.
export function franchiseOverview() {
  const rows=raw(), lists=trackedFranchises(rows), score=x=>x.progress.averageRating ?? -1;
  return {...franchiseStats(lists,rows), rows:filterFranchises(lists,rows,{filter:"in-progress"})
    .sort((a,b)=>score(b)-score(a) || b.progress.completed-a.progress.completed || a.l.name.localeCompare(b.l.name))};
}
export function openLinkedFranchise(id) {
  if (!availableFranchises().some(l=>l.id===id)) return;
  if (tool.open) tool.close();
  if (editor.sheetKind) closeSheet();
  if (ui.view==="lists" && viewState.smartDetail?.franchise && viewState.smartDetail.id===id) return;
  ui.ltab="franchises";
  ui.franchiseFilter="all";
  ui.lq="";
  $("#lsq").value="";
  openFranchiseDetail(id);
  viewState.smartDetail.overviewScroll=0;
}
export function handleFranchiseIntegration(button) {
  if (button.dataset.openFranchise) return openLinkedFranchise(button.dataset.openFranchise);
  if (button.dataset.franchisesView) {
    if (tool.open) tool.close();
    if (editor.sheetKind) closeSheet();
    const f=button.dataset.franchisesView;
    ui.franchiseFilter=["all","in-progress","completed","not-started"].includes(f)?f:"all";
    ui.lq="";
    $("#lsq").value="";
    ui.ltab="franchises";
    ui.view="lists";
    viewState.smartDetail=null;
    render();
    scrollPage(0);
    const tab=$("#lists [data-list-tab=franchises]");
    tab?.scrollIntoView({block:"nearest",inline:"nearest"});
    tab?.focus({preventScroll:true});
    return;
  }
  return false;
}
