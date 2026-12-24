import test from "node:test";
import assert from "node:assert/strict";
import { normList, normItem, rawLists, rawFranchises, handpickedLists } from "../js/core/lists.js";
import { norm } from "../js/core/library.js";
import { appState } from "../js/core/state.js";
import { franchiseProgress, franchiseReleaseOrder, mergeFranchiseItems, filterFranchises, collectionItems } from "../js/core/franchise-model.js";
import { normalizeCollection } from "../js/core/collection-model.js";
const item = (title, tmdb, extra={}) => ({title,tmdb,kind:"film",year:2020,...extra});
const entry = (id,title,tmdb,extra={})=>norm({...item(title,tmdb),id,watched:"2025-01-01",...extra});
const franchise = (items,extra={})=>normList({id:"f",name:"Universe",franchise:true,items,...extra});
const today="2026-12-24";
test("Franchises persist in list storage, are ranked, and preserve typed IDs without conflating remakes",()=>{
  const f=franchise([item("Pilot",1),item("Pilot",1),item("Pilot",2),item("Pilot",1,{kind:"tv"}),item("Next",3,{release_date:"2030-01-01"})]);
  assert.equal(f.items.length,4);
  assert.equal(f.ranked,true);
  assert.equal(f.items[3].releaseDate,"2030-01-01");
  assert.deepEqual(normList(JSON.parse(JSON.stringify(f))),f);
  assert.equal(franchise([],{rule:{kind:"film"}}).franchise,undefined);
  const prev=appState.store;
  try {
    appState.store={lists:[f,normList({id:"c",name:"Custom",items:[]}),normList({id:"s",name:"Smart",rule:{kind:"film"}})]};
    assert.deepEqual(rawFranchises().map(x=>x.id),["f"]);
    assert.deepEqual(rawLists().map(x=>x.id),["c"]);
    assert.deepEqual(handpickedLists().map(x=>x.id),["f","c"]);
  } finally {appState.store=prev;}
});
test("Progress uses unique watched films, latest TV status, watchlist and known upcoming dates",()=>{
  const f=franchise([item("One",1),item("Show",2,{kind:"tv"}),item("Saved",3),item("Future",4,{releaseDate:"2035-01-01"}),item("Unknown",5)]);
  const rows=[entry("a","One",1,{rating:4}),entry("b","One",1,{rating:5,watched:"2024-01-01"}),
    entry("tv-old","Show",2,{kind:"tv",status:"completed",rating:5,watched:"2024-01-01"}),
    entry("tv-new","Show",2,{kind:"tv",status:"watching",rating:0}),
    entry("wl","Saved",3,{wl:true,watched:""})];
  let p=franchiseProgress(f,rows,today);
  assert.deepEqual([p.total,p.completed,p.remaining,p.upcoming,p.percent,p.started],[4,1,3,1,25,2]);
  assert.deepEqual([p.next.title,p.next.id,p.next.status,p.averageRating],["Show","tv-new","watching",4.5]);
  assert.deepEqual(p.addable.map(e=>e.tmdb),[5]);
  assert.equal(p.titles[2].watchlisted,true);
  rows[3]={...rows[3],status:"caught"};
  assert.equal(franchiseProgress(f,rows,today).completed,1);
  rows[3]={...rows[3],status:"completed"};
  p=franchiseProgress(f,rows,today);
  assert.equal(p.completed,2);
  assert.equal(p.next.title,"Saved");
  assert.equal(franchiseProgress(franchise([item("One",1)]),rows,today).status,"completed");
});
test("Adding collections preserves watch order and IDs, doesn't duplicate existing films or same-ID TV",()=>{
  const c=normalizeCollection({id:77,name:"Films",parts:[{id:2,title:"Second",release_date:"2020-02-01"},{id:1,title:"First",release_date:"2020-01-01"}]});
  assert.deepEqual(collectionItems(c).map(e=>[e.tmdb,e.releaseDate]),[[1,"2020-01-01"],[2,"2020-02-01"]]);
  const list=franchise([item("Second",2,{kind:"tv"}),item("First",1)]);
  const out=mergeFranchiseItems(list,collectionItems(c));
  assert.deepEqual([out.added,out.skipped,out.full],[1,1,0]);
  assert.deepEqual(out.list.items.map(e=>[e.kind,e.tmdb]),[["tv",2],["film",1],["film",2]]);
  assert.equal(list.items.length,2);
  const full=franchise(Array.from({length:500},(_,i)=>item("Film "+i,i+1)));
  assert.equal(mergeFranchiseItems(full,[item("Extra",501)]).full,1);
});
test("Unambiguous legacy links count once; explicitly linked titles and TV remain distinct",()=>{
  const f=franchise([item("Pilot",0),item("Alias",1),item("Pilot",1,{kind:"tv"})]);
  const rows=[entry("a","Pilot",1),entry("tv","Pilot",1,{kind:"tv",status:"completed"})];
  const p=franchiseProgress(f,rows,today);
  assert.equal(p.total,2); assert.equal(p.completed,2);
  assert.deepEqual(p.titles.map(e=>e.rank),[1,2]);
  const ambiguous=franchise([item("Pilot",0),item("Pilot",1),item("Pilot",2)]);
  assert.equal(franchiseProgress(ambiguous,rows,today).total,3);
});
test("Overview filters include names, descriptions and members; pinned first, release ordering does not mutate",()=>{
  const a=franchise([item("Z",5,{year:2019}),item("A",6,{releaseDate:"2018-01-01"}),item("B",7,{year:0})],{id:"a",name:"Alpha"});
  const b=franchise([],{id:"b",name:"Beta",pinned:true,desc:"Adventure"});
  assert.deepEqual(franchiseReleaseOrder(a.items).map(e=>e.title),["A","Z","B"]);
  assert.deepEqual(a.items.map(e=>e.title),["Z","A","B"]);
  assert.deepEqual(filterFranchises([a,b],[],{sort:"name",asOf:today}).map(x=>x.l.id),["b","a"]);
  assert.deepEqual(filterFranchises([a,b],[],{query:"adventure",asOf:today}).map(x=>x.l.id),["b"]);
  assert.equal(filterFranchises([a,b],[],{filter:"completed",asOf:today}).length,0);
});
