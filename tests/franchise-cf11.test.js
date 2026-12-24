import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { appState } from "../js/core/state.js";
import { franchiseCatalogue } from "../js/core/franchise-catalogue.js";
import { availableFranchises, trackedFranchises, setFranchiseFollow } from "../js/core/franchise-library.js";
import { setFranchiseWatchMode } from "../js/core/franchise-watch-order.js";
import { franchiseMembership, franchiseContinuations, franchiseStats, franchiseRuleIndex, franchiseRuleMatches } from "../js/core/franchise-integration.js";
import { collectionContinuations } from "../js/core/collection-integration.js";
import { eligibleCandidates } from "../js/core/title-candidates.js";
import { discoverDefaults, discoverPolicy } from "../js/core/discover-preferences.js";
import { norm } from "../js/core/library.js";
import { normList } from "../js/core/lists.js";
import { smartIndex, smartTitles, ruleSummary } from "../js/core/smart-list-model.js";
import { ruleFields } from "../js/core/smart-rule-builder.js";

const asOf="2026-12-24";
const monster=franchiseCatalogue.find(l=>l.id==="catalogue:monsterverse");
const [godzilla,kong,king,versus,skull,monarch,empire]=monster.items;
const log=(item,extra={})=>norm({...item,id:item.kind+item.tmdb,watched:"2025-01-01",rating:4,...extra});
const catalogue=()=>availableFranchises([]);
let memory,priorStore;
beforeEach(()=>{
  memory=new Map(); priorStore=appState.store;
  globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
  appState.store={entries:[],lists:[],tomb:{}};
});
afterEach(()=>{delete globalThis.localStorage;appState.store=priorStore;});

test("tracked catalogue powers recommendations and stats, unstarted catalogue remains discoverable in title links",()=>{
  const rows=[log(godzilla),log(godzilla,{id:"rewatch",rating:3,watched:"2020-01-01"})];
  const tracked=trackedFranchises(rows);
  assert.deepEqual(tracked.map(x=>x.id),[monster.id]);
  const stats=franchiseStats(tracked,rows,asOf);
  assert.deepEqual([stats.tracked,stats.inProgress,stats.completed,stats.notStarted],[1,1,0,0]);
  assert.equal(stats.best[0].progress.averageRating,4);
  const wand=franchiseCatalogue.find(l=>l.id==="catalogue:wizarding-world");
  assert.equal(franchiseMembership(wand.items[0],catalogue(),rows,asOf)[0].l.id,wand.id);
  assert.ok(setFranchiseFollow(wand.id,true));
  assert.equal(franchiseStats(trackedFranchises(rows),rows,asOf).notStarted,1);
  assert.equal(franchiseContinuations(trackedFranchises(rows),rows,{asOf}).length,1);
  assert.equal(appState.store.lists.length,0);
});

test("catalogue title links and Smart List rules require typed IDs, while custom legacy membership still works",()=>{
  const wrong=log({...godzilla,kind:"tv"},{id:"wrong"}), legacy=log({...godzilla,tmdb:0},{id:"unlinked"});
  const linked=log({...godzilla,title:"Different display title"},{id:"exact"});
  const data=[wrong,legacy,linked,log(kong,{wl:true,id:"saved"})];
  const custom=normList({id:"legacy",name:"Legacy",franchise:true,items:[{...godzilla,tmdb:0}]});
  assert.deepEqual(franchiseMembership(godzilla,[monster],data,asOf).map(x=>x.l.id),[monster.id]);
  assert.equal(franchiseMembership(wrong,[monster],data,asOf).length,0);
  assert.equal(franchiseMembership(legacy,[monster],data,asOf).length,0);
  assert.ok(franchiseMembership(legacy,[monster,custom],data,asOf).some(x=>x.l.id==="legacy"));
  const i=franchiseRuleIndex([monster],data,asOf);
  assert.equal(franchiseRuleMatches(legacy,{franchiseId:monster.id},i),false);
  assert.equal(franchiseRuleMatches(wrong,{franchiseId:monster.id},i),false);
  assert.equal(franchiseRuleMatches(linked,{franchiseId:monster.id},i),true);
  assert.equal(franchiseRuleMatches(data[3],{franchiseId:monster.id,franchiseTitleStatus:"remaining"},i),true);
  assert.deepEqual(smartTitles({franchiseId:monster.id,source:"watch"},smartIndex(data)).map(e=>e.id),["saved"]);
  assert.deepEqual(smartTitles({franchiseId:monster.id},smartIndex([wrong,legacy])),[]);
  assert.ok(ruleFields(data).franchiseId.choices.some(([id,name])=>id===monster.id&&name.includes("Catalogue")));
  assert.match(ruleSummary({franchiseId:monster.id}),/MonsterVerse/);
});

test("catalogue's selected order drives recommendation, title position and Smart List next condition",()=>{
  const rows=[log(godzilla),log(kong,{wl:true}),log(skull,{wl:true})];
  const list=trackedFranchises(rows);
  // By release order Kong is next. A custom order may choose the TV series.
  assert.equal(franchiseContinuations(list,rows,{asOf})[0].next.tmdb,kong.tmdb);
  assert.ok(setFranchiseWatchMode(monster,"timeline"));
  const link=franchiseMembership(godzilla,list,rows,asOf)[0];
  assert.equal(link.member.rank,3);
  assert.equal(link.progress.orderMode,"timeline");
  assert.equal(smartTitles({franchiseId:monster.id,franchiseTitleStatus:"next"},smartIndex(rows))[0].tmdb,kong.tmdb);
  const nextRows=[log(godzilla),log(kong),log(skull,{wl:true})];
  assert.equal(franchiseContinuations(trackedFranchises(nextRows),nextRows,{asOf})[0].next.tmdb,skull.tmdb);
  assert.equal(smartTitles({franchiseId:monster.id,franchiseTitleStatus:"next"},smartIndex(nextRows))[0].tmdb,skull.tmdb);
});

test("Discover respects tracked catalogue, typed media, dismissal, genre/language and legacy duplicate rules",()=>{
  const rows=[log(godzilla),log(kong)];
  setFranchiseWatchMode(monster,"timeline");
  const opts={asOf,discover:true,policy:discoverPolicy({...discoverDefaults(),language:"english"}),metadata:()=>({gids:[16,18],originalLanguage:"en"})};
  assert.equal(franchiseContinuations(trackedFranchises(rows),rows,opts)[0].next.kind,"tv");
  assert.equal(franchiseContinuations(trackedFranchises(rows),rows,{...opts,kind:"film"}).length,0);
  assert.equal(franchiseContinuations(trackedFranchises(rows),rows,{...opts,excluded:new Set(["tv"+skull.tmdb])}).length,0);
  assert.equal(franchiseContinuations(trackedFranchises(rows),rows,{...opts,policy:discoverPolicy({...discoverDefaults(),excluded:[16]})}).length,0);
  assert.equal(franchiseContinuations(trackedFranchises(rows),rows,{...opts,metadata:()=>({gids:[18],originalLanguage:"fr"})}).length,0);
  const legacy=[...rows,log({...skull,tmdb:0},{id:"legacy"})];
  assert.equal(franchiseContinuations(trackedFranchises(legacy),legacy,opts).length,0);
});

test("overlap deduplication prefers catalogue but respects a pinned custom franchise",()=>{
  const duplicate=normList({id:"custom",name:"Custom",franchise:true,items:[godzilla,kong],u:200});
  const rows=[log(godzilla)];
  assert.deepEqual(franchiseContinuations([duplicate,monster],rows,{asOf}).map(x=>x.l.id),[monster.id]);
  assert.deepEqual(franchiseContinuations([{...duplicate,pinned:true},monster],rows,{asOf}).map(x=>x.l.id),[duplicate.id]);
});

test("visible parent suppresses child collection even when the next title differs; unrelated shelves and disabled parent stay available",()=>{
  const coll=(id,parts,next)=>({id,name:"Collection "+id,status:"in-progress",total:2,watched:1,remaining:1,parts:parts.map(p=>({id:p})),next:{id:next,release:"released",watched:false}});
  const related=coll(1,[godzilla.tmdb,king.tmdb],king.tmdb), other=coll(2,[1000,1001],1001);
  assert.deepEqual(collectionContinuations([related,other],{representedFranchises:new Set([monster.id])}).map(c=>c.id),[2]);
  assert.deepEqual(collectionContinuations([related,other],{representedFranchises:new Set()}).map(c=>c.id),[1,2]);
  assert.deepEqual(collectionContinuations([related,other],{represented:new Set(["film1001"])}).map(c=>c.id),[1]);
  const candidates=[{id:kong.tmdb,kind:"film",title:kong.title,year:kong.year},{id:1001,kind:"film",title:"Other"},{id:kong.tmdb,kind:"tv",title:"Same number"}];
  assert.deepEqual(eligibleCandidates(candidates,[],new Set(),{seen:["film"+kong.tmdb,"film1001"]}).map(c=>c.kind),["tv"]);
});
