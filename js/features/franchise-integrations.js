import { scrollPage } from "../core/page-scroll.js";
import { observeCatalogueArtwork } from "../services/franchise-artwork.js";
import { availableFranchises, trackedFranchises } from "../core/franchise-library.js";
import { franchiseLinks, franchiseContinuationSection, franchiseStatsSection } from "../components/franchise-links.js";
import { closeSheet } from "../components/sheets.js";
import { tool } from "../components/dialog.js";
import { discoverPolicy } from "../core/discover-preferences.js";
import { nopeSet } from "../core/discovery-feedback.js";
import { $ } from "../core/dom.js";
import { continuationKey, continuationMetadata, franchiseContinuationCandidates, franchiseContinuations, franchiseMembership, franchiseStats, needsContinuationMetadata } from "../core/franchise-integration.js";
import { raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { editor, ui, viewState } from "../core/state.js";
import { knownLocation, locationFromResult } from "../core/title-location.js";
import { okDate, okYear, safeImg } from "../core/validation.js";
import { collectionCache } from "../services/collection-cache.js";
import { request } from "../services/discovery-requests.js";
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
const fetched = new Map();
const pathOf = e => (e.kind==="tv"?"/tv/":"/movie/")+e.tmdb;
function lookup(e) {
  if (!e.tmdb) return {};
  const path = pathOf(e), hit = fetched.get(path), detail = detailsCache.get(path)?.data;
  if (detail?.id === e.tmdb) return detailsMeta(detail);
  if (hit && hit.until > Date.now()) return hit.meta;
  if (e.kind==="film") {
    const ref=collectionCache.membership(e.tmdb)?.value;
    const part=ref&&collectionCache.collection(ref.id)?.value.parts.find(p=>p.id===e.tmdb);
    if (part) return {...knownLocation(part), releaseDate:part.date, year:part.year || e.year, gids:part.gids, adult:part.adult, ...(part.po ? {po:part.po} : {})};
  }
  return {};
}

// Older CF5 members may not have genre IDs or release dates. Resolve only
// the first pending member of up to six franchises in parallel; never wait
// indefinitely or block offline use. These facts are rebuildable, not logs.
export async function hydrateFranchiseContinuations(preferences, kind) {
  const policy=discoverPolicy(preferences), rows=raw(), lists=trackedFranchises(rows);
  const candidates=franchiseContinuationCandidates(lists,rows,{kind,discover:true,excluded:nopeSet()});
  const pending=new Map();
  for (const {progress:{next:e}} of candidates) {
    if (!needsContinuationMetadata(continuationMetadata(e,lookup(e)),policy)) continue;
    const path=pathOf(e);
    if (fetched.get(path)?.until>Date.now() || pending.has(path)) continue;
    pending.set(path,e);
    if (pending.size>=6) break;
  }
  if (!pending.size) return;
  const tasks=[...pending].map(async ([path,e])=>{
    try {
      const d=await request(path,{});
      if (Number(d.id)!==e.tmdb) return;
      if (fetched.size>=60) fetched.delete(fetched.keys().next().value);
      fetched.set(path,{meta:detailsMeta(d),until:Date.now()+900000});
    } catch { /* unavailable metadata leaves the title on the franchise itself */ }
  });
  let timer;
  await Promise.race([Promise.allSettled(tasks),new Promise(resolve=>{timer=setTimeout(resolve,900);})]);
  clearTimeout(timer);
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
