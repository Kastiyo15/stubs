import test from "node:test";
import assert from "node:assert/strict";
import { franchiseCatalogue, catalogueKey, catalogueLibraryMatches, catalogueParent, catalogueState } from "../js/core/franchise-catalogue.js";
import { franchiseProgress, filterFranchises } from "../js/core/franchise-model.js";
import { norm } from "../js/core/library.js";
import { collectionSnapshot, collectionForMovie, collectionRuleIndex, scanCollectionMetadata } from "../js/services/collections.js";
import { createCollectionCache } from "../js/services/collection-cache.js";
import { filterCollections } from "../js/core/collection-overview.js";

const date="2026-12-24", monster=franchiseCatalogue.find(l=>l.id==="catalogue:monsterverse");
const row=(id,tmdb,extra={})=>norm({id,tmdb,title:"Alias",kind:"film",year:2014,watched:"2024-02-01",...extra});
const part=(id,date="2014-05-16")=>({id,title:"Movie "+id,release_date:date});
const ref=(id,parts)=>({id,name:"Collection "+id,parts});
const setup=()=>{
  const m=new Map();
  return createCollectionCache({storage:()=>({getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)})});
};
test("catalogue IDs are unique, typed, sorted by release and stable across renders",()=>{
  assert.equal(franchiseCatalogue.length,6);
  assert.equal(new Set(franchiseCatalogue.map(l=>l.id)).size,6);
  for (const l of franchiseCatalogue) {
    assert.ok(l.catalogue && l.franchise && l.ranked && l.id.startsWith("catalogue:"));
    assert.equal(new Set(l.items.map(catalogueKey)).size,l.items.length);
    assert.ok(l.items.every(e=>catalogueKey(e) && e.year && /^\d{4}-\d\d-\d\d$/.test(e.releaseDate)));
    assert.deepEqual(l.items.map(e=>e.releaseDate),l.items.map(e=>e.releaseDate).sort());
  }
  assert.deepEqual(monster.items.filter(e=>e.kind==="film").map(e=>e.tmdb),[124905,293167,373571,399566,823464]);
  const wizard=franchiseCatalogue.find(l=>l.id==="catalogue:wizarding-world");
  assert.equal(wizard.items.length,11);
});
test("diary and watchlist automatically discover catalogue franchises using typed IDs, not title guesses",()=>{
  const custom={id:"custom",items:[]};
  const rows=[row("logged",124905),row("saved",202411,{kind:"tv",wl:true}),row("numeric-collision",293167,{kind:"tv"}),row("unlinked",0,{title:"Godzilla",year:2014})];
  assert.deepEqual(catalogueLibraryMatches(monster,rows).map(e=>e.id),["logged","saved"]);
  const s=catalogueState([custom],rows,["catalogue:star-wars"]);
  assert.deepEqual(s.tracked.map(l=>l.id),["custom","catalogue:monsterverse","catalogue:star-wars"]);
  assert.equal(s.browse.length,4);
  assert.equal(s.tracked[1].matched,true);
  assert.equal(s.tracked[2].followed,true);
  assert.equal(catalogueState([],[],[]).browse.length,6);
  assert.equal(catalogueState([],[],[monster.id]).tracked.length,1);
  assert.equal(catalogueState([],rows,[]).tracked.length,1);
  assert.equal(catalogueState([],[],["unavailable"]).tracked.length,0);
});
test("catalogue progress handles rewatches, TV status and watchlist, and ignores unlinked and conflicting IDs",()=>{
  const rows=[row("first",124905),row("again",124905),row("saved",293167,{wl:true}),row("tv",202411,{kind:"tv",status:"watching"}),row("legacy",0,{title:"Godzilla: King of the Monsters",year:2019}),row("wrong",823464,{kind:"tv"})];
  let p=franchiseProgress(monster,rows,date);
  assert.deepEqual([p.total,p.completed,p.started,p.remaining],[7,1,2,6]);
  assert.equal(p.next.tmdb,293167);
  assert.equal(p.next.watchlisted,true);
  assert.equal(p.addable.length,4);
  p=franchiseProgress(monster,[...rows,row("done",202411,{kind:"tv",status:"completed",watched:"2024-03-01"})],date);
  assert.equal(p.completed,2);
  assert.equal(filterFranchises([monster],rows,{query:"Kong: Skull Island",asOf:date}).length,1);
});
test("only true multi-film collections are listed, even when just one film is watched",async()=>{
  const cache=setup(), single=ref(71,[part(124905)]), series=ref(72,[part(293167),part(399566),part(823464,"2030-01-01")]), pending={id:73,name:"Pending"};
  cache.observe("/collection/71",single); cache.observe("/collection/72",series);
  cache.observe("/movie/1234",{id:1234,belongs_to_collection:pending});
  const rows=[row("single",124905),row("series",293167),row("pending",1234)];
  const snap=collectionSnapshot(rows,cache);
  assert.deepEqual(snap.collections.map(c=>c.id),[72,73]);
  assert.equal(snap.found,2); assert.equal(snap.excluded,1); assert.equal(snap.ready,1);
  assert.equal(snap.collections[0].parts.length,3); assert.equal(snap.collections[0].watched,1);
  assert.equal(collectionForMovie(124905,rows,cache),null);
  assert.equal(collectionRuleIndex(rows,cache).has(124905),false);
  await scanCollectionMetadata(rows,{cache,request:async()=>ref(73,[part(1234)]),pause:async()=>{}});
  assert.deepEqual(collectionSnapshot(rows,cache).collections.map(c=>c.id),[72]);
});
test("shared universe grouping requires all known films, and parent name is searchable",()=>{
  const godzilla={id:1,name:"Godzilla Collection",parts:[{id:124905},{id:373571}]};
  const crossover={id:2,name:"Godzilla x Kong Collection",parts:[{id:399566},{id:823464}]};
  assert.equal(catalogueParent(godzilla).id,monster.id);
  assert.equal(catalogueParent(crossover).id,monster.id);
  assert.equal(catalogueParent({parts:[{id:124905},{id:11}]}),null);
  assert.equal(catalogueParent({parts:[{id:124905}]}),null);
  assert.equal(catalogueParent({parts:null}),null);
  assert.equal(filterCollections([godzilla,crossover],{query:"monsterverse"}).length,2);
  assert.equal(filterCollections([godzilla,crossover],{query:"monsterverse",hidden:new Set([1])}).length,1);
});
