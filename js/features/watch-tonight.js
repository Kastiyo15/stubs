import { discoverPreferences } from "../core/discover-preferences-store.js";
import { candidateAllowed, COUNTRY_OPTIONS, discoverPolicy, discoveryPriority } from "../core/discover-preferences.js";
import { tween } from "../core/feedback.js";
import { opts, popup, thumb } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { GENRES } from "../core/constants.js";
import { today } from "../core/format.js";
import { GM, GT, GNAME } from "../core/genre-ids.js";
import { candidateFromItem, candidateKey, fromResult } from "../core/title-candidates.js";
import { nopeSet } from "../core/discovery-feedback.js";
import { keyer, raw } from "../core/library.js";
import { filterOptions } from "../core/title-filters.js";
import { matchesCountry, matchesOriginalLanguage } from "../core/title-location.js";
import { availableFranchises } from "../core/franchise-library.js";
import { collectionSnapshot, loadCollectionDetails } from "../services/collections.js";
import { cachedScore, scorePath } from "../services/scores.js";
import { request } from "../services/discovery-requests.js";
import { detailsFrom } from "../services/tmdb.js";
import { discoveryQuery, streamQuery, suggestionInfo, unseen } from "../pages/discover.js";
import { chooseServices, loadProviders, regionCode, services } from "../services/streaming.js";
import { match, profile } from "./discovery-taste.js";
import { interleavePicks, matchesGenres, matchesTonightFilters } from "../core/picker-filters.js";
import { pickerHtml, bindPicker } from "../components/picker-autocomplete.js";
import { topPickerPeople, collectionChoice, combineGroups, groupKey, selectedScore } from "../core/picker-search.js";
import { matchPerson } from "../core/person-profile.js";
import { catalogueArtwork } from "../services/franchise-artwork.js";
import { rankSearchRows, searchRelevance } from "../core/discover-search-ranking.js";
import { createFilterChoiceSearch } from "../core/watched-cache.js";
import { canLookUp, lookupHelp } from "../services/film-access.js";

const LIMIT = 5, lower = s => String(s || "").trim().toLocaleLowerCase();
const path = c => "/" + (c.kind === "tv" ? "tv" : "movie") + "/" + (c.tmdb || c.id);
let previous = {};
// A name is never guessed from a partial search result. Local recorded names
// work without TMDB, while remote credits expand the pool to unseen titles.
async function personCredits(name, role, id) {
  if (!id) {
    const r=await request("/search/person",{query:name,include_adult:false});
    const exact=(r.results||[]).filter(p=>lower(p.name)===lower(name));
    if(!exact.length)return [];
    if(exact.length>1)throw Error("More than one person is named "+name+". Choose the correct person from the suggestions.");
    id=exact[0].id;
  }
  const credits = await request("/person/" + id + "/combined_credits");
  return (role === "cast" ? credits.cast || [] : (credits.crew || []).filter(c =>
    c.media_type === "movie" ? c.job === "Director" : ["Creator", "Series Creator", "Executive Producer", "Director"].includes(c.job)))
    .filter(c => ["movie", "tv"].includes(c.media_type) && !c.adult)
    .map(c => fromResult(c, c.media_type === "tv" ? "tv" : "film"));
}

function tonight({ choices: restoredChoices } = {}) {
  const sv = services(), library = raw(), savedPool = library.filter(e=>e.wl), connected = canLookUp();
  const collections = collectionSnapshot(library).collections;
  const franchises = availableFranchises(library);
  const groupOptions = [
    ...collections.map(c=>({...c,groupType:"collection"})),
    ...franchises.map(f=>{
      const first=f.items.find(i=>i.po||catalogueArtwork(i).po)||f.items[0];
      const known=first&&library.find(e=>e.kind===first.kind&&e.tmdb===first.tmdb&&e.po);
      return {...f,groupType:"franchise",po:known?.po||first?.po||(first&&catalogueArtwork(first).po)||""};
    }),
  ];
  const select = (id, label, options) => `<label>${label}<select id="pick-${id}">${opts(options)}</select></label>`;
  const groupRow=g=>({...g,meta:g.groupType==="collection"?"TMDB collection":g.catalogue?"Catalogue franchise":"Custom franchise"});
  const countryChoices = [...new Map([...COUNTRY_OPTIONS.map(([code,name])=>[name,name]), ...filterOptions("countries",library)]).values()].sort();
  const languages = [...new Map([["en","English"],["fr","French"],["ja","Japanese"],["ko","Korean"],["es","Spanish"],["de","German"],["it","Italian"],["zh","Chinese"],["hi","Hindi"],...filterOptions("originalLanguage",library).filter(([v])=>!["unknown","non-en"].includes(v))])];
  popup("Watch Tonight", `<div id="pick-controls">
    <div class="f"><span class="lab">What are you watching?</span><div class="toggles" role="group" aria-label="Media type">
    ${[["both","Film or TV"],["film","Films"],["tv","TV shows"]].map(([v,t])=>`<button type="button" class="tg" data-pick-kind="${v}" aria-pressed="false">${t}</button>`).join("")}</div></div>
    <div class="two f">
      ${select("src","Choose from",[["both","Watchlist + Discover"],["wl","My watchlist"],["new","Discover"]])}
      ${pickerHtml("pick-group","Collection / franchise","Search collections or franchises")}
      ${select("mood","Genre",[["","Any genre"],...GENRES])}
      ${select("time","Film runtime",[["","Any length"],[90,"Up to 90 min"],[120,"Up to 2 hours"],[150,"Up to 2½ hours"],["long","120+ min"]])}
      ${select("sv","Streaming",[["","Anywhere"],...(sv.length?[["all","My subscriptions"]]:[]),...sv.map(s=>[s.id,s.name])])}
      <label class="picker-score" for="pick-score">Minimum TMDB score <output id="pick-score-label" for="pick-score">Any score</output><input id="pick-score" type="range" min="0" max="10" step="0.5" value="0" aria-label="Minimum TMDB score"><span class="picker-score-scale"><span>0 · Any</span><span>10</span></span></label>
      ${pickerHtml("pick-actor","Actor","Search actors")}
      ${pickerHtml("pick-director","Director / creator","Search directors or creators")}
    </div>
    <details class="more"><summary>More filters</summary><div class="two">
      ${select("year","Release year",[["","Any year"],...Array.from({length:Number(today().slice(0,4))-1887},(_,i)=>String(Number(today().slice(0,4))-i))])}
      ${select("country","Country",[["","Any country"],...countryChoices])}
      ${select("lang","Original language",[["","Any language"],...languages])}
      ${select("recorded","Recorded language",[["","Any language"],...filterOptions("languages",library)])}
      ${select("tag","Watchlist tag",[["","Any tag"],...filterOptions("tags",savedPool)])}
    </div></details>
    <p class="hint" id="pick-hint"></p>
    </div><button class="plink" data-new="services">Set services</button><div id="my-pick" aria-live="polite"></div><div class="act-row"><button class="btn" id="pick-clear">Reset filters</button><button class="btn pri" id="pick-one">Find five picks</button></div>`);
  $("#tools [data-new=services]").onclick = ev => { ev.stopPropagation(); chooseServices(tonight); };
  const controls = $("#pick-controls"), result = $("#my-pick"), button = $("#pick-one");
  const fields = ["src","mood","time","sv","score","year","country","lang","recorded","tag"];
  let kind = previous.kind || "both", version = 0;
  for (const id of fields) if (previous[id] !== undefined) {
    const node = $("#pick-"+id);
    node.value = id==="score" ? previous[id]||"0" : previous[id];
    if (node.tagName === "SELECT" && node.selectedIndex < 0) node.selectedIndex = 0;
  }
  const pickers={};
  const scoreInput=$("#pick-score"), scoreLabel=$("#pick-score-label");
  function updateScore(){ const val=selectedScore(scoreInput.value);scoreLabel.textContent=val?Number(val).toFixed(1)+"+ / 10":"Any score";scoreInput.setAttribute("aria-valuetext",scoreLabel.textContent); }
  if (!connected) $("#pick-src").value = "wl";
  else if (!savedPool.length && !previous.src) $("#pick-src").value = "new";
  const updateKind = () => {
    controls.querySelectorAll("[data-pick-kind]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.pickKind === kind)));
    const time = $("#pick-time");
    if (kind === "tv") time.value = "";
    time.disabled = time.closest("label").hidden = kind === "tv";
  };
  const updateHint = () => {
    $("#pick-hint").textContent = $("#pick-tag").value ? "Tags apply to saved watchlist titles only." :
      $("#pick-time").value && kind === "both" ? "A film runtime limit selects films only." :
      (kind === "tv" ? "" : "Runtime applies to films. ") + "Streaming data uses " + regionCode() + ".";
  };
  const read = () => ({
    kind,...Object.fromEntries(fields.map(k=>[k,k==="score"?selectedScore(scoreInput.value):$("#pick-"+k).value.trim()])),
    group:pickers.group?.selected?groupKey(pickers.group.selected):"",groupChoice:pickers.group?.selected,
    actor:$("#pick-actor").value.trim(),actorChoice:pickers.actor?.selected,
    director:$("#pick-director").value.trim(),directorChoice:pickers.director?.selected,
  });
  function changed() {
    version++;
    previous = read();
    result.replaceChildren();
    button.disabled = false;
    button.textContent = "Find five picks";
    updateHint();
  }
  controls.querySelectorAll("[data-pick-kind]").forEach(b=>b.onclick=()=>{kind=b.dataset.pickKind;updateKind();changed();});
  controls.addEventListener("change", event => {
    if (event.target.id === "pick-tag" && event.target.value) $("#pick-src").value = "wl";
    if (event.target.id === "pick-src" && event.target.value !== "wl") $("#pick-tag").value = "";
    if(event.target===scoreInput)updateScore();
    changed();
  });
  const localGroups=q=>{
    if(q)return combineGroups(groupOptions,[],q).map(groupRow);
    const known=groupOptions.filter(g=>g.groupType==="collection"||g.tracked||!g.catalogue);
    const browse=groupOptions.filter(g=>g.groupType==="franchise"&&g.catalogue&&!g.tracked);
    return combineGroups([...known.slice(0,5),...browse.slice(0,5),...known.slice(5),...browse.slice(5)],[],"").map(groupRow);
  };
  pickers.group=bindPicker($("#pick-group"),{
    initial:previous.groupChoice,local:localGroups,label:"Collections & franchises",
    remote:connected?async(q,items,active)=>{
      if(q.length<2)return items;
      const data=await request("/search/collection",{query:q,include_adult:false});
      if(!active())return items;
      return combineGroups(groupOptions,(data.results||[]).map(collectionChoice).filter(Boolean),q).map(groupRow);
    }:null,onChange:changed,
  });
  for (const [id, field] of [["actor","cast"],["director","directors"]]) {
    const input=$("#pick-"+id), top=topPickerPeople(library,field);
    const search=createFilterChoiceSearch(filterOptions(field,library));
    const local=q=>q?search(q,10).matches.map(([name])=>({name,meta:"In your library"})):top;
    const toPerson=p=>({name:p.name,id:Number(p.id),profile_path:p.profile_path,meta:[p.known_for_department,...(p.known_for||[]).slice(0,1).map(c=>c.title||c.name)].filter(Boolean).join(" · ")});
    const find=async(q,items,active)=>{
      if(q){
        const data=await request("/search/person",{query:q,include_adult:false});
        const remote=rankSearchRows(q,(data.results||[]).map(p=>({...p,media_type:"person"}))).map(toPerson);
        // Prefer people working in the relevant department, but don't hide
        // actors who also direct (or vice versa).
        const dept=field==="cast"?"Acting":"Directing";
        remote.sort((a,b)=>searchRelevance(q,b)-searchRelevance(q,a)||Number(b.meta.startsWith(dept))-Number(a.meta.startsWith(dept)));
        const names=new Set(remote.map(p=>lower(p.name)));
        return [...remote,...items.filter(p=>!names.has(lower(p.name)))].slice(0,10);
      }
      // Resolve the top-rated names to their actual TMDB identities and headshots.
      const enriched=[];
      for(let i=0;i<items.length&&active();i+=4){
        const batch=await Promise.all(items.slice(i,i+4).map(async p=>{
          const data=await request("/search/person",{query:p.name,include_adult:false}).catch(()=>null);
          const known=library.filter(e=>e[field].some(n=>lower(n)===lower(p.name)));
          const exact=matchPerson(data?.results||[],p.name,known);
          return exact?{...toPerson(exact),meta:p.meta}:p;
        }));
        enriched.push(...batch);
      }
      const seen=new Set(enriched.map(p=>lower(p.name))), dept=field==="cast"?"Acting":"Directing";
      for(let page=1;enriched.length<10&&page<=3&&active();page++){
        const data=await request("/person/popular",{page}).catch(()=>null);
        if(!data)break;
        for(const p of data.results||[]) if(!p.adult&&p.known_for_department===dept&&!seen.has(lower(p.name))){
          enriched.push(toPerson(p));seen.add(lower(p.name));if(enriched.length>=10)break;
        }
      }
      return enriched.slice(0,10);
    };
    pickers[id]=bindPicker(input,{initial:previous[id+"Choice"],local,remote:connected?find:null,label:top.length?"Based on your watched titles":"Popular people",onChange:changed});
    if(!previous[id+"Choice"]&&previous[id])input.value=previous[id];
  }
  updateKind();updateScore();updateHint();
  scoreInput.addEventListener("input",()=>{updateScore();changed();});
  $("#pick-clear").onclick = () => {
    fields.forEach(k=>{const n=$("#pick-"+k);if(n.tagName==="SELECT")n.selectedIndex=0;else n.value="0";});
    Object.values(pickers).forEach(p=>p.reset());kind="both";
    if(!connected)$("#pick-src").value="wl";updateKind();updateScore();changed();
  };
  const taste = profile();
  const paint = (choices, previous) => {
    result.innerHTML =
      choices
        .map((c, i) =>
          `<button class="tool-row" data-pick="${i}">${thumb(c)}<span>${esc(c.title)}<small>${c.wl ? "Watchlist" : "Discover"} · ${c.kind === "tv" ? "TV" : "Film"} · ${esc(c.year || "")}</small></span></button>`,
        )
        .join("") +
      (choices.length > 1 ? '<button class="btn sm" id="decide">Pick for me</button>' : "");
    result.querySelectorAll(".tool-row").forEach((row, i) => {
      const y = previous ? previous.top - row.getBoundingClientRect().top : 8;
      tween(
        row,
        [
          { opacity: previous ? 1 : 0.35, translate: "0 " + y + "px", scale: ".97" },
          { opacity: 1, translate: "0 0", scale: "1" },
        ],
        "--card-time",
        i * 55,
      );
      if (previous) {
        row.focus({ preventScroll: true });
        row.classList.add("tonight-winner");
      }
    });
    result
      .querySelectorAll("[data-pick]")
      .forEach((b) => (b.onclick = () => suggestionInfo(choices[b.dataset.pick].wl ? candidateFromItem(choices[b.dataset.pick]) : choices[b.dataset.pick], { repeat: tonight, redraw: tonight, returnTo: () => tonight({ choices }) })));
    if ($("#decide"))
      $("#decide").onclick = () => {
        const winner = Math.floor(Math.random() * choices.length);
        paint(
          [choices[winner]],
          result.querySelectorAll(".tool-row")[winner].getBoundingClientRect(),
        );
      };
  };
  if (restoredChoices?.length) { paint(restoredChoices); button.textContent = "Try another selection"; }
  // The button stays in view, so the picks may be further down than the reader is.
  const reveal = () => result.isConnected && result.textContent && result.scrollIntoView({ block: "nearest" });
  button.onclick = () => {
    const done = find();
    reveal();
    return done.then(reveal);
  };
  const find = async () => {
    const run = ++version, active = () => run === version && result.isConnected && result.closest("dialog")?.open;
    const f = read(); previous=f;
    const kinds = f.kind === "both" ? ["film","tv"] : [f.kind];
    const selected = sv.filter(s => f.sv === "all" || String(s.id) === f.sv);
    const source = f.tag ? "wl" : f.src, group = f.groupChoice;
    button.disabled = true; result.textContent = "Choosing…";
    try {
      if ($("#pick-group").value.trim() && !group) throw Error("Choose a collection or franchise from the suggestions, or clear the search.");
      if (!connected && (f.sv || source === "new")) throw Error(lookupHelp("pick something new"));
      let members = null;
      if (group) {
        if (group.groupType === "collection") {
          const details = group.parts ? group : await loadCollectionDetails(group.id);
          members = details.parts.map(c=>({...c,tmdb:c.id}));
        } else members = group.items;
      }
      if (!active()) return;
      const membershipKey = members ? keyer([...library,...members]) : null;
      const membership = members ? new Set(members.map(membershipKey)) : null;
      const hidden = nopeSet();
      const actorId=f.actorChoice?.id, directorId=f.directorChoice?.id;
      const credits = [null,null];
      const getCredits=(role)=> {
        const i=role==="cast"?0:1;
        return credits[i] ||= personCredits(i===0?f.actor:f.director,role,i===0?actorId:directorId);
      };
      const creditSets=await Promise.all([actorId?getCredits("cast").then(r=>new Set(r.map(candidateKey))):null,directorId?getCredits("directors").then(r=>new Set(r.map(candidateKey))):null]);
      if(!active())return;
      const creditMatch=c=>creditSets.every(set=>!set||set.has(c.kind+(c.tmdb||c.id)));

      const rank = (rows, policy) => rows.map(c=>({c,weight:(match(c,taste)?.score ?? 45)+Math.random()*35+(policy?discoveryPriority(c,policy)*25:0)})).sort((a,b)=>b.weight-a.weight).map(x=>x.c);
      const matches = (c, isLocal) => matchesTonightFilters(c, f, {
        score:isLocal ? (c.tmdb ? cachedScore(scorePath(c))?.vote_average ?? c.va : undefined) : c.va,
        today:today(), hidden,
      });
      const potential = c => creditMatch(c) && kinds.includes(c.kind) &&
        (!f.time || c.kind === "film" && (!c.runtime || (f.time === "long" ? c.runtime >= 120 : c.runtime <= +f.time))) &&
        (!f.year || !c.year || c.year === +f.year) &&
        (!f.mood || !(c.genres?.length || c.gids?.length) || matchesGenres(c,[f.mood])) &&
        (!f.country || !c.countries?.length || matchesCountry(c,f.country)) &&
        (!f.lang || !c.originalLanguage || matchesOriginalLanguage(c,f.lang)) &&
        (!f.actor || !c.castSource || c.cast?.some(n=>lower(n)===lower(f.actor))) &&
        (!f.director || !c.directors?.length || c.directors.some(n=>lower(n)===lower(f.director)));
      const hydrate = async (c, local) => {
        if (!connected || !(local ? c.tmdb : c.id)) return c;
        const needs = (directorId && c.kind==="tv") || (f.mood && !(c.genres?.length || c.gids?.length)) || (f.time && !c.runtime) ||
          (f.country && !c.countries?.length) || (f.recorded && !c.languages?.length) ||
          (f.lang && !c.originalLanguage) || (f.actor && !c.cast?.some(n=>lower(n)===lower(f.actor))) ||
          (f.director && !c.directors?.some(n=>lower(n)===lower(f.director))) ||
          (f.score && (local ? cachedScore(scorePath(c))?.vote_average === undefined : !c.va));
        if (!needs) return c;
        const d = await request(path(c), {append_to_response:"credits,aggregate_credits"}).catch(()=>null);
        if (!d) return c;
        const actorVerified=!actorId||[...(d.credits?.cast||[]),...(d.aggregate_credits?.cast||[])].some(p=>Number(p.id)===actorId);
        const directorVerified=!directorId||(c.kind==="tv"?(d.created_by||[]):(d.credits?.crew||[]).filter(p=>p.job==="Director")).some(p=>Number(p.id)===directorId);
        if(!actorVerified||!directorVerified)return {...c,personMismatch:true};
        const meta = detailsFrom(d,c.kind==="tv"), full={...c,...meta,id:c.id,va:d.vote_average,vc:d.vote_count,po:c.po||meta.po};
        // Preserve recorded metadata, supplement missing or incomplete credits without writing to storage.
        for (const k of ["genres","cast","directors","countries","languages"]) full[k]=[...new Set([...(c[k]||[]),...(meta[k]||[])])];
        full.originalLanguage=c.originalLanguage||meta.originalLanguage; full.runtime=c.runtime||meta.runtime;
        const date=d.release_date||d.first_air_date;
        return {...full,date:c.date||date};
      };
      const check = async (rows, local) => {
        rows=rows.filter(potential);
        const found=[];
        // Bounded parallel batches avoid hammering TMDB; stop as soon as five match.
        for (let i=0;i<rows.length && (local && !connected || i<80) && found.length<LIMIT && active();i+=5) {
          if (f.sv || f.actor || f.director || f.time || f.country || f.score) result.textContent = "Checking matches…";
          const batch=await Promise.all(rows.slice(i,i+5).map(async c=>{
            const x=await hydrate(c,local);
            if(x.personMismatch||!matches(x,local))return null;
            if(f.sv){
              if(!(local?x.tmdb:x.id))return null;
              const d=await loadProviders(x.kind,x.tmdb||x.id).catch(()=>null);
              if(!d||!selected.some(s=>d.flatrate.includes(s.name)))return null;
            }
            return x;
          }));
          found.push(...batch.filter(Boolean));
        }
        return found.slice(0,LIMIT);
      };
      const local = async()=>{
        if(source==="new")return [];
        return check(rank(savedPool.filter(c=> (!membership||membership.has(membershipKey(c))) && kinds.includes(c.kind) &&
          (!f.year||c.year===+f.year) && (!f.tag||c.tags?.includes(f.tag)) && (!f.time||c.kind==="film") &&
          !hidden.has(c.kind+c.tmdb))),true);
      };
      const fresh = async()=>{
        if(source==="wl"||!connected)return [];
        const prefs=discoverPreferences(), countryCode=COUNTRY_OPTIONS.find(([,n])=>n===f.country)?.[0];
        const plans = kinds.filter(k=>!f.time||k==="film").filter(k=>!f.mood||(k==="film"?GM:GT)[f.mood]);
        let rows, policy=discoverPolicy(prefs,{...(f.lang?{with_original_language:f.lang}:{}),...(countryCode?{with_origin_country:countryCode}:{}),...(f.mood?{with_genres:GM[f.mood]||GT[f.mood]}:{})},true);
        if(members) rows=members.map(c=>({...candidateFromItem(c),genres:c.genres||c.gids?.map(id=>GNAME[id]).filter(Boolean)||[],date:c.date||c.releaseDate||""}));
        else if(f.actor||f.director) {
          const [actors,directors]=await Promise.all([f.actor?getCredits("cast"):null,f.director?getCredits("directors"):null]);
          const ids=directors&&new Set(directors.map(candidateKey));
          rows=actors?actors.filter(c=>!ids||ids.has(candidateKey(c))):directors||[];
        } else {
          const results=await Promise.all(plans.map(async k=>{
            const genre=(k==="film"?GM:GT)[f.mood], code=COUNTRY_OPTIONS.find(([,n])=>n===f.country)?.[0];
            const params={...streamQuery(selected.map(s=>s.id)),...(genre?{with_genres:genre}:{}),...(f.year?{[k==="tv"?"first_air_date_year":"primary_release_year"]:f.year}:{}),
              ...(f.lang?{with_original_language:f.lang}:{}),...(code?{with_origin_country:code}:{}),...(f.score?{"vote_average.gte":f.score}:{}),
              ...(f.time? f.time==="long"?{"with_runtime.gte":120}:{"with_runtime.gte":1,"with_runtime.lte":f.time}:{})};
            const p=discoverPolicy(prefs,params,true);
            return discoveryQuery("popular",k,params,1,p);
          }));
          rows=results.flat();
        }
        // Discover filters are explicit; use the selected franchise/collection as
        // the source rather than replacing it with unrelated recommendations.
        rows=unseen(rows).filter(c=>plans.includes(c.kind)&&(!f.year||c.year===+f.year)&&(!f.score||!c.va||c.va>=+f.score)&&
          (members||f.country&&!countryCode||candidateAllowed(c,discoverPolicy(prefs,{...(f.lang?{with_original_language:f.lang}:{}),...(countryCode?{with_origin_country:countryCode}:{}),...(f.mood?{with_genres:(c.kind==="tv"?GT:GM)[f.mood]}:{})},true))));
        return check(rank(rows,policy),false);
      };
      const jobs=await Promise.allSettled([local(),fresh()]);
      if(!active())return;
      const rows=interleavePicks(jobs[0].value||[],jobs[1].value||[],LIMIT);
      if(!rows.length)throw Error(jobs.find(j=>j.status==="rejected")?.reason?.message||"No matches found. Try loosening a filter or changing the source.");
      paint(rows);
      button.textContent = "Try another selection";
    } catch (error) {
      if (active()) result.textContent = error.message;
    } finally {
      if (active()) button.disabled = false;
    }
  };
}
export { tonight };
