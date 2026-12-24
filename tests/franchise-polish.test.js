import test from "node:test";
import assert from "node:assert/strict";
import { norm } from "../js/core/library.js";
import { normList } from "../js/core/lists.js";
import { franchiseProgress, filterFranchises, moveFranchiseItem, franchiseReleaseOrder } from "../js/core/franchise-model.js";
import { franchiseRuleIndex, franchiseRuleMatches } from "../js/core/franchise-integration.js";
import { smartIndex, smartTitles, matchingRows, ruleSummary, ruleIcon } from "../js/core/smart-list-model.js";
import { ruleFields, activeRules, availableFields, buildRule, smartTemplates } from "../js/core/smart-rule-builder.js";
import { appState } from "../js/core/state.js";
const today="2026-12-24";
const it=(title,tmdb,extra={})=>({title,tmdb,kind:"film",year:2020,...extra});
const log=(id,title,tmdb,extra={})=>norm({...it(title,tmdb),id,watched:"2025-01-01",rating:4,...extra});
const f=(id,items,extra={})=>normList({id,name:id,franchise:true,items,...extra});
const one=it("One",1),two=it("Two",2),show=it("Two",2,{kind:"tv"}),future=it("Future",3,{releaseDate:"2030-01-01"});
const lists=[f("A",[one,two,show,future]),f("B",[two]),f("C",[one])];
const data=[log("one","One",1),log("two","Two",2,{wl:true,watched:"",rating:0}),log("tv","Two",2,{kind:"tv",status:"watching"}),log("future","Future",3,{wl:true,watched:"",rating:0}),log("elsewhere","Other",10)];
const index=()=>{const i=smartIndex(data);i.franchises=franchiseRuleIndex(lists,data,today);return i;};
const ids=(rule,i=index())=>smartTitles(rule,i).map(e=>e.id).sort();

test("Franchise smart rules match typed membership and intersect with existing rules",()=>{
  assert.deepEqual(ids({franchiseStatus:"any"}),["future","one","tv","two"]);
  assert.deepEqual(ids({franchiseId:"A",kind:"tv"}),["tv"]);
  assert.deepEqual(ids({franchiseId:"A",source:"watch",franchiseTitleStatus:"remaining"}),["two"]);
  assert.deepEqual(ids({franchiseTitleStatus:"upcoming"}),["future"]);
  assert.deepEqual(ids({franchiseId:"A",franchiseTitleStatus:"completed"}),["one"]);
  assert.deepEqual(ids({franchiseId:"A",franchiseTitleStatus:"next"}),["two"]);
  assert.deepEqual(ids({franchiseId:"missing"}),[]);
  assert.deepEqual(ids({franchiseTitleStatus:"unknown"}),[]);
  assert.deepEqual(ids({franchiseId:"A",franchiseStatus:"not-started"}),[]);
});
test("All franchise predicates must match the very same membership",()=>{
  const i=index();
  assert.deepEqual(ids({franchiseStatus:"completed",franchiseTitleStatus:"next"},i),[]);
  assert.deepEqual(ids({franchiseId:"B",franchiseTitleStatus:"next",franchiseStatus:"not-started"},i),["two"]);
  assert.deepEqual(ids({franchiseId:"A",franchiseStatus:"in-progress",franchiseTitleStatus:"next"},i),["two"]);
});
test("Smart rules update with order and completion and never manufacture library entries",()=>{
  const changed=[f("A",[one,show,two,future])];
  const i=smartIndex(data);i.franchises=franchiseRuleIndex(changed,data,today);
  assert.deepEqual(ids({franchiseId:"A",franchiseTitleStatus:"next"},i),["tv"]);
  const done=data.map(e=>e.id==="tv"?{...e,status:"completed"}:e);
  const j=smartIndex(done);j.franchises=franchiseRuleIndex(changed,done,today);
  assert.deepEqual(ids({franchiseId:"A",franchiseTitleStatus:"next"},j),["two"]);
  const unlogged=smartIndex([data[0]]);unlogged.franchises=franchiseRuleIndex(changed,[data[0]],today);
  assert.deepEqual(ids({franchiseTitleStatus:"next"},unlogged),[]);
});
test("Ambiguous legacy remakes use consistent global identity across progress and Smart List history",()=>{
  const legacy=it("Same",0), linked=it("Same",11), other=it("Same",12);
  const fs=[f("Legacy",[legacy]),f("Linked",[linked]),f("Other",[other])];
  const rows=[log("old","Same",0),log("linked","Same",11,{watched:"2025-02-01",rating:5})];
  const p=filterFranchises(fs,rows,{asOf:today});
  assert.equal(p.find(x=>x.l.id==="Other").progress.completed,0);
  const idx=smartIndex(rows);idx.franchises=franchiseRuleIndex(fs,rows,today);
  assert.deepEqual(smartTitles({franchiseId:"Linked"},idx).map(e=>[e.id,e.views,e.rating]),[["linked",1,5]]);
  assert.deepEqual(smartTitles({franchiseId:"Legacy"},idx).map(e=>[e.id,e.views]),[["old",1]]);
});
test("Named rule values survive rename, deletion, serialization and builder round trip",()=>{
  const previous=appState.store;
  try {
    appState.store={lists};
    const saved={franchiseId:"A",franchiseTitleStatus:"next",source:"watch"};
    const fields=ruleFields(data,saved);
    assert.deepEqual(fields.franchiseId.choices.filter(x=>!x[0].startsWith("catalogue:")).map(x=>x[0]),["A","B","C"]);
    const rule=buildRule(fields,activeRules(fields,saved),saved);
    assert.equal(rule.franchiseId,"A");assert.equal(rule.franchiseTitleStatus,"next");
    appState.store={lists:lists.map(l=>l.id==="A"?{...l,name:"Renamed"}:l)};
    assert.match(ruleSummary(rule),/Franchise: Renamed.*Next in watch order/);
    appState.store={lists:[]};
    assert.match(ruleSummary(rule),/Unavailable franchise/);
    const removed=ruleFields(data,saved);
    assert.deepEqual(removed.franchiseId.choices.filter(x=>!x[0].startsWith("catalogue:")),[["A","Unavailable franchise"]]);
    assert.ok(!availableFields(ruleFields([],{},[]),[]).includes("franchiseId"));
    assert.ok(smartTemplates().some(t=>t.rule.franchiseTitleStatus==="next"));
    assert.equal(ruleIcon(saved),"list");
    assert.deepEqual(smartTitles(rule,smartIndex(data)),[]);
  } finally {appState.store=previous;}
});
test("Manual order moves validate indices, preserve identity and original array; release sort stays separate",()=>{
  const items=[one,two,show,future];
  const moved=moveFranchiseItem(items,0,3);
  assert.deepEqual(moved,[two,show,future,one]);
  assert.deepEqual(items,[one,two,show,future]);
  assert.deepEqual(moveFranchiseItem(moved,3,0),items);
  for (const [a,b] of [[-1,2],[0,4],[1,1],[1.5,2],[1,NaN]]) assert.equal(moveFranchiseItem(items,a,b),null);
  assert.equal(franchiseProgress(f("Moved",moved),data,today).next.title,"Two");
  assert.deepEqual(franchiseReleaseOrder(items),items);
});

// Removing a focused position input can dispatch change in the middle of
// the original Enter handler. It must not move a second title or replace undo.
test("Exact position commits only once when repaint synchronously fires change",async()=>{
  globalThis.matchMedia=()=>({matches:true,addEventListener(){}});
  globalThis.document={documentElement:{dataset:{}}};
  const {bindFranchiseOrder}=await import("../js/components/franchise-order.js");
  delete globalThis.matchMedia; delete globalThis.document;
  const handlers={};
  const row={dataset:{frPos:"3"}};
  const input={isConnected:true,value:"2",max:"4",matches:s=>s==="[data-fr-position]",closest:s=>s==="[data-fr-position]"?input:s==="[data-fr-pos]"?row:null};
  const container={addEventListener:(name,fn)=>{(handlers[name]??=[]).push(fn);},querySelector:()=>null};
  const fire=(name,event)=>handlers[name].forEach(fn=>fn(event));
  const moves=[];
  bindFranchiseOrder(container,{token:()=>String(moves.length),move:(from,to,token)=>{
    moves.push([from,to,token]);
    if(moves.length===1) fire("change",{target:input});
    input.isConnected=false;
    return true;
  }});
  fire("keydown",{key:"Enter",target:input,preventDefault:()=>{}});
  assert.deepEqual(moves,[[3,1,"0"]]);
});
