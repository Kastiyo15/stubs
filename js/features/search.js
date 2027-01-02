import { filterFranchises } from "../core/franchise-model.js";
import { collectionProgressText } from "../components/collection-links.js";
import { filterCollections } from "../core/collection-overview.js";
import { hiddenCollections, openLinkedCollection } from "./collection-integrations.js";
import { collectionSnapshot } from "../services/collections.js";
import { locationText } from "../core/title-location.js";
import { popup, thumb, tool } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { keyer, libraryRows, raw, tally } from "../core/library.js";
import { rawLists, handpickedLists } from "../core/lists.js";
import { availableFranchises } from "../core/franchise-library.js";
import { request } from "../services/discovery-requests.js";
import { rankSearchRows } from "../core/discover-search-ranking.js";
import { collectionChoice } from "../core/picker-search.js";
import { fromResult, libraryMatch } from "../core/title-candidates.js";
import { openDiscoverStudio } from "../pages/discover.js";
import { suggestionInfo } from "./suggestion-details.js";
import { editor } from "../core/state.js";
import { titleSearchText } from "../core/title-search-text.js";
import { customTitles, smartIndex, smartTitles, matchesSearch } from "../core/smart-list-model.js";
import { smartLists } from "./smart-lists.js";
import { openSmartDetail, openCustomDetail, openFranchiseDetail } from "../pages/smart-list-detail.js";
import { openPerson } from "./people.js";
import { openDetail } from "./title-details.js";
import { safeImg } from "../core/validation.js";
import { statNote } from "../stats/charts.js";
import { canLookUp, lookupHelp } from "../services/film-access.js";

function listIndex(library = libraryRows()) {
  const lists = handpickedLists(), smart = smartLists(),
    idx = smartIndex(library, lists.flatMap((l) => l.items)), index = new Map();
  const add = (e, name) => {
    const id = idx.key(e);
    index.set(id, (index.get(id) || "") + " " + name);
  };
  for (const l of lists) for (const x of l.items) add(x, l.name);
  const smartIdx = smartIndex(library);
  for (const l of smart) for (const x of smartTitles(l.rule, smartIdx)) add(x, l.name);
  return (e) => index.get(idx.key(e)) || "";
}

// The words of a title are kept with its row, which is replaced when it changes.
const words = new WeakMap();
function wordsOf(e) {
  if (!words.has(e)) words.set(e, titleSearchText(e));
  return words.get(e);
}
// For interactive title pages, cache the expensive list membership index
// for the lifetime of a coherent library snapshot.
export function createSearchMatcher(library = libraryRows()) {
  const index = listIndex(library), texts = new WeakMap();
  return q => {
    const query = q.trim().toLowerCase();
    return e => {
      if (!texts.has(e)) texts.set(e, wordsOf(e) + index(e).toLowerCase());
      return texts.get(e).includes(query);
    };
  };
}
function makeSearch(q, library) {
  return createSearchMatcher(library)(q);
}

function globalFind() {
  if (editor.sheetKind || tool.open) return;
  const origin = document.activeElement;
  popup(
    "Search Stubs",
    '<input id="global-q" type="search" placeholder="Films, TV, people, studios, lists…" aria-label="Search everything"><div id="global-results"><div id="global-local-titles"></div><div id="global-online" aria-live="polite"></div><div id="global-local-more"></div></div>',
  );
  const q = $("#global-q"),
    out = $("#global-results"),
    rows = raw(),
    ls = rawLists(), smart = smartLists(), index = smartIndex(rows, ls.flatMap((l) => l.items)),
    custom = ls.map(l => ({ l, rows: customTitles(l, index) })),
    smartMatches = smart.map(l => ({ l, rows: smartTitles(l.rule, smartIndex(rows)) })),
    collections = collectionSnapshot(rows).collections, franchises = availableFranchises(rows);
  const localTitles=$("#global-local-titles"), online=$("#global-online"), localMore=$("#global-local-more");
  const matcher=createSearchMatcher(rows), identity=keyer(rows), connected=canLookUp();
  const people={cast:tally(rows,"cast"),directors:tally(rows,"directors")};
  let timer,seq=0, composing=false;
  q.focus({ preventScroll: true });
  function find() {
    clearTimeout(timer);
    const run=++seq;
    const active=()=>run===seq&&out.isConnected&&tool.open;
    const seenTitles=new Set(), seenCollections=new Set();

    const v = q.value.trim().toLowerCase(),
      actions = [];
    const group = (name, arr, display, act) =>
      arr.length
        ? "<h3>" +
          name +
          "</h3>" +
          arr
            .slice(0, 10)
            .map(
              (x) =>
                '<button class="tool-row" data-hit="' +
                (actions.push(() => act(x)) - 1) +
                '">' +
                display(x) +
                "</button>",
            )
            .join("")
        : "";
    let h = "";
    const hits = v
      ? rows
          .filter(matcher(v))
          .sort(
            (a, b) =>
              Number(b.title.toLowerCase().includes(v)) - Number(a.title.toLowerCase().includes(v)),
          )
      : rows
          .filter((e) => !e.wl)
          .sort((a, b) => b.watched.localeCompare(a.watched))
          .slice(0, 5);
    const uniqueHits=(wl, direct)=>{
      const keys=new Set(seenTitles), result=[];
      for(const e of hits) if(e.wl===wl&&(!v||e.title.toLowerCase().includes(v)===direct)&&!keys.has(identity(e))){keys.add(identity(e));result.push(e);if(result.length===10)break;}
      return result;
    };
    const titleRows=(wl,direct)=>group(
        direct ? wl ? "Watchlist" : v ? "Watched" : "Recent" : wl ? "Related watchlist titles" : "Related watched titles",
        uniqueHits(wl,direct),

        (e) => {
          if(direct)seenTitles.add(identity(e));
          return thumb(e) + '<span>' +
          esc(e.title) +
          "<small>" +
          (e.year || "") +
          (locationText(e) ? " · " + esc(locationText(e)) : "") +
          (e.watched ? " · " + fmtDate(e.watched) : "") +
          "</small></span>";
        },
        (e) => openDetail(e.id),
      );
    for(const wl of [false,true]) h+=titleRows(wl,true);
    localTitles.innerHTML=h;
    h="";
    if (v) {
      for(const wl of [false,true]) h+=titleRows(wl,false);
      for (const f of ["cast", "directors"])
        h += group(
          f === "cast" ? "Actors" : "Directors and creators",
          people[f].filter((x) => x.name.toLowerCase().includes(v)),
          (x) => esc(x.name),
          (x) => openPerson(x.name, f),
        );
      h += group(
        "Lists",
        custom.filter(({l, rows}) => matchesSearch(l, rows, v)).map(({l}) => l),
        (l) => esc(l.name),
        (l) => openCustomDetail(l.id),
      );
      h += group("Franchises", filterFranchises(franchises,rows,{query:v}), ({l,progress:p}) => {
        return "<span>" + esc(l.name) + "<small>" + p.completed + " of " + p.total + " completed</small></span>";
      }, ({l}) => openFranchiseDetail(l.id));
      h += group("Collections", filterCollections(collections, { query: v, hidden: hiddenCollections() }),
        c => { seenCollections.add(c.id);return thumb(c) + '<span>' + esc(c.name) + '<small>' + esc(collectionProgressText(c)) + '</small></span>'; },
        c => openLinkedCollection(c.id, { source: origin, ref: c }));
      h += group(
        "Smart Lists", smartMatches.filter(({l, rows}) => matchesSearch(l, rows, v)).map(({l}) => l),
        (l) => esc(l.name), (l) => openSmartDetail(l.id),
      );
    }
    localMore.innerHTML=h;
    if(!v)online.innerHTML=localTitles.innerHTML?"":statNote("Search for a film, show, person or collection.");
    else if(!connected)online.innerHTML=statNote(lookupHelp("search beyond your library"));
    else if(v.length<2)online.innerHTML=statNote("Type at least two letters to search TMDB.");
    else {
      online.innerHTML='<p class="hint loading">Searching TMDB…</p>';
      const query=q.value.trim();
      timer=setTimeout(async()=>{
        if(!active())return;
        const [media,groupResults,studios]=await Promise.allSettled([
          request("/search/multi",{query,include_adult:false}),
          request("/search/collection",{query,include_adult:false}),
          request("/search/company",{query}),
        ]);
        if(!active())return;
        const remote=rankSearchRows(query,media.value?.results||[]);
        const found=remote.filter(r=>["movie","tv"].includes(r.media_type)).map(r=>fromResult(r,r.media_type==="tv"?"tv":"film"))
          .map(c=>({c,known:libraryMatch(c,rows)})).filter(({known})=>!known||!seenTitles.has(identity(known)));
        let result=group("TMDB films & TV",found,({c,known})=>thumb(c)+'<span>'+esc(c.title)+'<small>'+esc([c.kind==="tv"?"TV":"Film",c.year,known?known.wl?"Watchlist":"Watched":"Not in your library"].filter(Boolean).join(" · "))+'</small></span>',
          ({c,known})=>known?openDetail(known.id):suggestionInfo(c));
        result+=group("TMDB people",remote.filter(r=>r.media_type==="person"),
          p=>thumb({po:safeImg(p.profile_path)})+'<span>'+esc(p.name)+'<small>'+esc([p.known_for_department,...(p.known_for||[]).slice(0,1).map(x=>x.title||x.name)].filter(Boolean).join(" · "))+'</small></span>',
          p=>openPerson(p.name,p.known_for_department==="Directing"?"directors":"cast",null,{tmdbId:Number(p.id)}));
        result+=group("TMDB collections",(groupResults.value?.results||[]).map(collectionChoice).filter(c=>c&&!seenCollections.has(c.id)&&!!seenCollections.add(c.id)),
          c=>thumb(c)+'<span>'+esc(c.name)+'<small>Collection</small></span>',c=>openLinkedCollection(c.id,{source:origin,ref:c}));
        result+=group("TMDB studios",rankSearchRows(query,(studios.value?.results||[]).map(r=>({...r,media_type:"company"}))),
          c=>thumb({po:safeImg(c.logo_path)})+'<span>'+esc(c.name)+'<small>Studio</small></span>',openDiscoverStudio);
        const failed=[media,groupResults,studios].some(r=>r.status==="rejected");
        online.innerHTML=result+(failed?statNote("Some online results are unavailable. Check your TMDB connection."):!result&&!localTitles.innerHTML&&!localMore.innerHTML?statNote("No matches. Try another search."):!result?statNote("No additional TMDB matches."):"");
      },275);
    }
    out.onclick = (ev) => {
      const b = ev.target.closest("[data-hit]");
      if (b) {
        tool.close();
        actions[+b.dataset.hit]();
      }
    };
  }
  q.addEventListener("compositionstart",()=>{composing=true;clearTimeout(timer);seq++;});
  q.addEventListener("compositionend",()=>{composing=false;find();});
  q.oninput = ev=>{if(!composing&&!ev.isComposing)find();};
  q.onkeydown = (ev) => {
    if (ev.key === "Enter"&&!ev.isComposing&&!composing) out.querySelector("button")?.click();
  };
  find();
}

function initSearch() {
  $("#find-any").onclick = $("#find-wide").onclick = globalFind;
}

export { globalFind, initSearch, makeSearch };
