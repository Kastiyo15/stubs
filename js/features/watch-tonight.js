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
import { keyer, raw, wlAll } from "../core/library.js";
import { appState } from "../core/state.js";
import { filterOptions, matchesFilter } from "../core/title-filters.js";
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
import { createFilterChoiceSearch } from "../core/watched-cache.js";

const LIMIT = 5, lower = s => String(s || "").trim().toLocaleLowerCase();
const path = c => "/" + (c.kind === "tv" ? "tv" : "movie") + "/" + (c.tmdb || c.id);
let previous = {};
// A name is never guessed from a partial search result. Local recorded names
// work without TMDB, while remote credits expand the pool to unseen titles.
async function personCredits(name, role) {
  const r = await request("/search/person", {query: name, include_adult: false});
  const exact = (r.results || []).filter(p => lower(p.name) === lower(name));
  if (!exact.length) return [];
  if (exact.length > 1) throw Error("More than one TMDB person is named " + name + ". Try choosing from your watchlist instead.");
  const credits = await request("/person/" + exact[0].id + "/combined_credits");
  return (role === "cast" ? credits.cast || [] : (credits.crew || []).filter(c =>
    c.media_type === "movie" ? c.job === "Director" : ["Creator", "Executive Producer", "Director"].includes(c.job)))
    .filter(c => ["movie", "tv"].includes(c.media_type) && !c.adult)
    .map(c => fromResult(c, c.media_type === "tv" ? "tv" : "film"));
}

function tonight() {
  const sv = services(), library = raw(), savedPool = library.filter(e=>e.wl), connected = !!appState.config.tmdb.trim();
  const collections = collectionSnapshot(library).collections;
  const franchises = availableFranchises(library);
  const groups = new Map([
    ...collections.map(c=>["c:"+c.id,{...c, groupType:"collection"}]),
    ...franchises.map(f=>["f:"+f.id,{...f, groupType:"franchise"}]),
  ]);
  const select = (id, label, options) => `<label>${label}<select id="pick-${id}">${opts(options)}</select></label>`;
  const people = (id, label) => `<label>${label}<input id="pick-${id}" type="search" list="pick-${id}-options" autocomplete="off" placeholder="Any · full name"><datalist id="pick-${id}-options"></datalist></label>`;
  const countryChoices = [...new Map([...COUNTRY_OPTIONS.map(([code,name])=>[name,name]), ...filterOptions("countries",library)]).values()].sort();
  const languages = [...new Map([["en","English"],["fr","French"],["ja","Japanese"],["ko","Korean"],["es","Spanish"],["de","German"],["it","Italian"],["zh","Chinese"],["hi","Hindi"],...filterOptions("originalLanguage",library).filter(([v])=>!["unknown","non-en"].includes(v))])];
  popup("Watch Tonight", `<div id="pick-controls">
    <div class="f"><span class="lab">What are you watching?</span><div class="toggles" role="group" aria-label="Media type">
    ${[["both","Film or TV"],["film","Films"],["tv","TV shows"]].map(([v,t])=>`<button type="button" class="tg" data-pick-kind="${v}" aria-pressed="false">${t}</button>`).join("")}</div></div>
    <div class="two f">
      ${select("src","Choose from",[["both","Watchlist + Discover"],["wl","My watchlist"],["new","Discover"]])}
      ${select("group","Collection / franchise",[["","Any collection or franchise"],...([...groups].sort((a,b)=>a[1].name.localeCompare(b[1].name)).map(([id,g])=>[id,g.name+" · "+g.groupType]))])}
      ${select("mood","Genre",[["","Any genre"],...GENRES])}
      ${select("time","Film runtime",[["","Any length"],[90,"Up to 90 min"],[120,"Up to 2 hours"],[150,"Up to 2½ hours"],["long","120+ min"]])}
      ${select("sv","Streaming",[["","Anywhere"],...(sv.length?[["all","My subscriptions"]]:[]),...sv.map(s=>[s.id,s.name])])}
      ${select("score","TMDB score",[["","Any score"],...filterOptions("score",library)])}
      ${people("actor","Actor")}
      ${people("director","Director / creator")}
    </div>
    <details class="more"><summary>More filters</summary><div class="two">
      ${select("year","Release year",[["","Any year"],...Array.from({length:Number(today().slice(0,4))-1887},(_,i)=>String(Number(today().slice(0,4))-i))])}
      ${select("country","Country",[["","Any country"],...countryChoices])}
      ${select("lang","Original language",[["","Any language"],...languages])}
      ${select("recorded","Recorded language",[["","Any language"],...filterOptions("languages",library)])}
      ${select("tag","Watchlist tag",[["","Any tag"],...filterOptions("tags",savedPool)])}
    </div></details>
    <p class="hint" id="pick-hint">Runtime applies to films. Streaming data uses ${esc(regionCode())}.</p>
    </div><div class="frow"><button class="btn pri" id="pick-one">Find five picks</button><button class="btn" id="pick-clear">Reset filters</button><button class="plink" data-new="services">Set services</button></div><div id="my-pick" aria-live="polite"></div>`);
  $("#tools [data-new=services]").onclick = ev => { ev.stopPropagation(); chooseServices(tonight); };
  const controls = $("#pick-controls"), result = $("#my-pick"), button = $("#pick-one");
  const fields = ["src","group","mood","time","sv","score","actor","director","year","country","lang","recorded","tag"];
  let kind = previous.kind || "both", version = 0;
  for (const id of fields) if (previous[id] !== undefined) {
    const node = $("#pick-"+id);
    node.value = previous[id];
    if (node.tagName === "SELECT" && node.selectedIndex < 0) node.selectedIndex = 0;
  }
  if (!connected) $("#pick-src").value = "wl";
  else if (!savedPool.length && !previous.src) $("#pick-src").value = "new";
  const updateKind = () => {
    controls.querySelectorAll("[data-pick-kind]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.pickKind === kind)));
    const time = $("#pick-time");
    if (kind === "tv") time.value = "";
    time.disabled = kind === "tv";
  };
  const read = () => ({kind,...Object.fromEntries(fields.map(k=>[k,$("#pick-"+k).value.trim()]))});
  function changed() {
    version++;
    previous = read();
    result.replaceChildren();
    button.disabled = false;
    button.textContent = "Find five picks";
    $("#pick-hint").textContent = previous.tag ? "Tags apply to saved watchlist titles only." :
      previous.time && kind === "both" ? "A film runtime limit selects films only." : "Runtime applies to films. Streaming data uses " + regionCode() + ".";
  }
  controls.querySelectorAll("[data-pick-kind]").forEach(b=>b.onclick=()=>{kind=b.dataset.pickKind;updateKind();changed();});
  controls.addEventListener("change", event => {
    if (event.target.id === "pick-tag" && event.target.value) $("#pick-src").value = "wl";
    if (event.target.id === "pick-src" && event.target.value !== "wl") $("#pick-tag").value = "";
    changed();
  });
  for (const [id, field] of [["actor","cast"],["director","directors"]]) {
    const input = $("#pick-"+id);
    const search = createFilterChoiceSearch(filterOptions(field,library));
    const fill = () => { const q=input.value.trim(); $("#pick-"+id+"-options").innerHTML = q ? opts(search(q).matches) : ""; };
    input.addEventListener("input",()=>{fill(); changed();});
  }
  updateKind();
  $("#pick-clear").onclick = () => { fields.forEach(k=>{const n=$("#pick-"+k);if(n.tagName==="SELECT")n.selectedIndex=0;else n.value="";}); kind="both"; if(!connected)$("#pick-src").value="wl";updateKind();changed();};
  const taste = profile();
  button.onclick = async () => {
    const run = ++version, active = () => run === version && result.isConnected && result.closest("dialog")?.open;
    const f = read(); previous=f;
    const kinds = f.kind === "both" ? ["film","tv"] : [f.kind];
    const selected = sv.filter(s => f.sv === "all" || String(s.id) === f.sv);
    const source = f.tag ? "wl" : f.src, group = groups.get(f.group);
    button.disabled = true; result.textContent = "Choosing…";
    try {
      if (!connected && (f.sv || source === "new")) throw Error("Add a TMDB key in Settings.");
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
      const rank = (rows, policy) => rows.map(c=>({c,weight:(match(c,taste)?.score ?? 45)+Math.random()*35+(policy?discoveryPriority(c,policy)*25:0)})).sort((a,b)=>b.weight-a.weight).map(x=>x.c);
      const matches = (c, isLocal) => matchesTonightFilters(c, f, {
        score:isLocal ? (c.tmdb ? cachedScore(scorePath(c))?.vote_average ?? c.va : undefined) : c.va,
        today:today(), hidden,
      });
      const potential = c => kinds.includes(c.kind) &&
        (!f.time || c.kind === "film" && (!c.runtime || (f.time === "long" ? c.runtime >= 120 : c.runtime <= +f.time))) &&
        (!f.year || !c.year || c.year === +f.year) &&
        (!f.mood || !(c.genres?.length || c.gids?.length) || matchesGenres(c,[f.mood])) &&
        (!f.country || !c.countries?.length || matchesCountry(c,f.country)) &&
        (!f.lang || !c.originalLanguage || matchesOriginalLanguage(c,f.lang)) &&
        (!f.actor || !c.castSource || c.cast?.some(n=>lower(n)===lower(f.actor))) &&
        (!f.director || !c.directors?.length || c.directors.some(n=>lower(n)===lower(f.director)));
      const hydrate = async (c, local) => {
        if (!connected || !(local ? c.tmdb : c.id)) return c;
        const needs = (f.mood && !(c.genres?.length || c.gids?.length)) || (f.time && !c.runtime) ||
          (f.country && !c.countries?.length) || (f.recorded && !c.languages?.length) ||
          (f.lang && !c.originalLanguage) || (f.actor && !c.cast?.some(n=>lower(n)===lower(f.actor))) ||
          (f.director && !c.directors?.some(n=>lower(n)===lower(f.director))) ||
          (f.score && (local ? cachedScore(scorePath(c))?.vote_average === undefined : !c.va));
        if (!needs) return c;
        const d = await request(path(c), {append_to_response:"credits,aggregate_credits"}).catch(()=>null);
        if (!d) return c;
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
            if(!matches(x,local))return null;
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
          const [actors,directors]=await Promise.all([f.actor?personCredits(f.actor,"cast"):null,f.director?personCredits(f.director,"directors"):null]);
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
      const paint = (choices, previous) => {
        result.innerHTML =
          choices
            .map((c, i) =>
              `<button class="tool-row" data-pick="${i}">${thumb(c)}<span>${esc(c.title)}<small>${c.wl ? "Watchlist" : "Discover"} · ${c.kind === "tv" ? "TV" : "Film"} · ${esc(c.year || "")}</small></span></button>`,
            )
            .join("") +
          (choices.length > 1 ? '<button class="btn pri sm" id="decide">Pick for me</button>' : "");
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
          .forEach((b) => (b.onclick = () => suggestionInfo(choices[b.dataset.pick].wl ? candidateFromItem(choices[b.dataset.pick]) : choices[b.dataset.pick], { repeat: tonight, redraw: tonight })));
        if ($("#decide"))
          $("#decide").onclick = () => {
            const winner = Math.floor(Math.random() * choices.length);
            paint(
              [choices[winner]],
              result.querySelectorAll(".tool-row")[winner].getBoundingClientRect(),
            );
          };
      };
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
