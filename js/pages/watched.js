import { STATUS } from "../core/validation.js";
import { $, esc } from "../core/dom.js";
import { libraryCard } from "../components/title-card.js";
import { createWatchedCache, recordSnapshot, sameRecords } from "../core/watched-cache.js";
import { appState, ui } from "../core/state.js";
import { compareTitles } from "../core/title-sort.js";
import { TITLE_FILTERS } from "../core/title-filters.js";
import { createFilterPanel, matchesExtra, titleScore } from "../components/filter-panel.js";
import { facetMatch, facetText } from "../components/filters.js";
import { diarySizes, renderPageControls } from "../components/pagination.js";
import { createSearchMatcher } from "../features/search.js";
import { observeScores } from "../services/scores.js";
import { rememberFilters } from "../core/filter-memory.js";
import { readPref, remember, writePref } from "../core/preferences.js";


const watchedNav = {page:1,key:"",scroll:0,size:48};
const cache = createWatchedCache();
const watchedPool = () => cache(appState.store.entries);
let searchPool, searchLists = [], matcher, lastFilters, lastPageControls;
function searchWatched(pool,query) {
  const lists = appState.store.lists || [];
  if (searchPool !== pool || !sameRecords(lists,searchLists)) {
    searchPool = pool;
    searchLists = recordSnapshot(lists);
    matcher = createSearchMatcher();
  }
  return matcher(query);
}
function persistWatchedFilters() {
  const key = JSON.stringify([ui.seenkind,ui.seenstatus,ui.seenextra]);
  if (key !== lastFilters) { lastFilters = key; rememberFilters(); }
}
function resetWatchedFilters() {
  Object.assign(ui,{seenkind:"all",seenstatus:"all",seenextra:{},seenFacet:null});
  renderWatched();
}
const panel = createFilterPanel({
  ids:{toggle:"#seen-toggle",panel:"#seen-panel",box:"#seen-extra",chips:"#seen-active",clear:"#seen-clear",badge:"#seen-num"},
  keys:["genres","cast","directors","tags","review","status","rating","liked","fav",...TITLE_FILTERS], rows:watchedPool, stableRows:true, searchableKeys:["cast","directors"], values:()=>ui.seenextra,
  apply:next=>{ui.seenextra=next;renderWatched();}, reset:resetWatchedFilters,
  own:[{section:"Your library",key:"seenstatus",label:"Diary status",node:"#seen-status"}],
  extra:()=>ui.seenstatus==="all"?[]:[["seenstatus",ui.seenstatus==="logged"?"Logged in diary":"Not logged in diary"]],
  clearExtra:()=>{ui.seenstatus="all";renderWatched();}
});

function watchedView(pool=watchedPool()) {
  let rows=pool;
  if(ui.seenkind!=="all") rows=rows.filter(e=>e.kind===ui.seenkind);
  if(ui.seenstatus!=="all") rows=rows.filter(e=>ui.seenstatus==="logged"?e.views>0:!e.views);
  if(ui.seenq.trim()) rows=rows.filter(searchWatched(pool,ui.seenq));
  if(ui.seenFacet) rows=rows.filter(e=>facetMatch(e,ui.seenFacet));
  if(Object.keys(ui.seenextra).length) rows=rows.filter(e=>matchesExtra(e,ui.seenextra));
  const cmp=compareTitles(ui.seensort,titleScore);
  return [...rows].sort((a,b)=>cmp(a,b)||a.title.localeCompare(b.title)||a.year-b.year||String(a.id).localeCompare(String(b.id)));
}

// Keep surviving poster and score elements mounted instead of resetting
// images and lazy score observers on each filter interaction.
const cardMarkup = new WeakMap();
function updateGrid(el, rows, emptyHtml) {
  if (!rows.length) {
    if (el.dataset.empty !== emptyHtml) { el.innerHTML = emptyHtml; el.dataset.empty = emptyHtml; }
    return;
  }
  delete el.dataset.empty;
  const existing = new Map([...el.children].filter(node=>node.dataset.watchedId).map(node=>[node.dataset.watchedId,node]));
  let cursor = el.firstElementChild;
  for (const e of rows) {
    const html = libraryCard(e,{mode:"watched",layout:ui.seenlayout,statusHtml:e.kind==="tv"&&e.latestStatus?'<span class="st-'+e.latestStatus+'">'+STATUS[e.latestStatus]+'</span>':""}), id = String(e.id);
    let node = existing.get(id);
    if (!node || cardMarkup.get(node) !== html) {
      const template = document.createElement("template");
      template.innerHTML = html;
      const next = template.content.firstElementChild;
      next.dataset.watchedId = id;
      cardMarkup.set(next,html);
      if (node) { if (cursor === node) cursor = node.nextElementSibling; node.remove(); }
      node = next;
    }
    if (node !== cursor) el.insertBefore(node,cursor);
    cursor = node.nextElementSibling;
    existing.delete(id);
  }
  while (cursor) { const next=cursor.nextElementSibling; cursor.remove(); cursor=next; }
  for (const node of existing.values()) node.remove();
}

function drawWatched() {
  const pool=watchedPool(), rows=watchedView(pool), el=$("#seen-grid");
  el.className="grid"+(ui.seenlayout==="grid"?"":" "+ui.seenlayout);
  $("#seen-cols").closest("label").hidden=ui.seenlayout!=="grid";
  panel.draw(); persistWatchedFilters();
  $("#seensort").value=ui.seensort;
  $("#seen-status").value=ui.seenstatus;
  $("#seen-quick").querySelectorAll("[data-seen-kind]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.seenKind===ui.seenkind)));
  $("#seen-facet").innerHTML=ui.seenFacet?'<div class="fbar"><span><b>'+esc(facetText(ui.seenFacet))+'</b></span><button class="btn sm" type="button" id="seen-facet-clear">Clear</button></div>':"";
  if($("#seen-facet-clear")) $("#seen-facet-clear").onclick=()=>{ui.seenFacet=null;renderWatched();};
  const legacy=ui.seenlayout==="poster"?readPref("watchedPageSize",48):ui.seenlayout==="list"?20:24;
  const saved=readPref("watchedPageSize:"+ui.seenlayout,legacy);
  watchedNav.size=diarySizes.includes(saved)?saved:48;
  $("#seen-size").value=watchedNav.size;
  const key=JSON.stringify([ui.seenq,ui.seenkind,ui.seenstatus,ui.seenFacet,ui.seenextra,ui.seensort,ui.seenlayout,watchedNav.size]);
  if(key!==watchedNav.key) Object.assign(watchedNav,{key,page:1,scroll:0});
  const pages=Math.ceil(rows.length/watchedNav.size);
  watchedNav.page=Math.max(1,Math.min(watchedNav.page,pages));
  const start=(watchedNav.page-1)*watchedNav.size;
  $("#seen-range").hidden=!rows.length;
  $("#seen-count").textContent=rows.length?"Showing "+(start+1)+"–"+Math.min(start+watchedNav.size,rows.length)+" of "+rows.length+" titles":"";
  const pageKey=watchedNav.page+"/"+pages;
  if(pageKey!==lastPageControls) {
    lastPageControls=pageKey;
    renderPageControls($("#seen-pages"),watchedNav.page,pages,"data-seen-page");
  }
  updateGrid(el,rows.slice(start,start+watchedNav.size),pool.length?
    '<div class="empty"><h2>No matches</h2><p>Try a different search or filter.</p><button class="btn" type="button" id="seen-reset">Clear filters</button></div>':
    '<div class="empty"><h2>No watched titles yet</h2><p>Add a title you’ve seen or import your watched history.</p><button class="btn pri" data-act="new">Add a title</button></div>');
  if($("#seen-reset")) $("#seen-reset").onclick=()=>{ui.seenq="";$("#seenq").value="";resetWatchedFilters();};
  observeScores();
}

function renderWatched(switching=false) {
  // Global renders can reflect collection/smart-list metadata changes even
  // when the diary records themselves have not changed.
  if (arguments.length) searchPool = null;
  // No FLIP layout measurements or exit animations for rapid filter changes.
  return drawWatched();
}
function goWatchedPage(n) {
  watchedNav.page=n;
  renderWatched();
  $("#seen-count").focus({preventScroll:true});
  $("#seen-range").scrollIntoView({block:"start"});
}
function initWatched() {
  panel.init();
  $("#seenq").oninput=ev=>{ui.seenq=ev.target.value;renderWatched();};
  $("#seen-quick").onclick=ev=>{const b=ev.target.closest("[data-seen-kind]");if(b){ui.seenkind=b.dataset.seenKind;renderWatched();}};
  $("#seen-status").onchange=ev=>{ui.seenstatus=ev.target.value;renderWatched();};
  $("#seensort").onchange=ev=>{ui.seensort=ev.target.value;remember("seensort");renderWatched();};
  $("#seen-size").onchange=ev=>{const n=Number(ev.target.value);if(diarySizes.includes(n)) writePref("watchedPageSize:"+ui.seenlayout,n);renderWatched();};
  $("#seen-pages").onclick=ev=>{const b=ev.target.closest("[data-seen-page]");if(b&&!b.disabled)goWatchedPage(Number(b.dataset.seenPage));};
  $("#seen-pages").onchange=ev=>goWatchedPage(Number(ev.target.value));
}
export {initWatched, renderWatched, watchedNav};
