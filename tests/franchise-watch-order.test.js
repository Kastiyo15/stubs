import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { franchiseCatalogue, catalogueKey } from "../js/core/franchise-catalogue.js";
import { franchiseTimelines } from "../js/core/franchise-timelines.js";
import { availableWatchOrders, franchiseWatchOrder, setFranchiseWatchMode, saveCatalogueWatchOrder } from "../js/core/franchise-watch-order.js";
import { franchiseProgress, filterFranchises } from "../js/core/franchise-model.js";
import { franchiseContinuations, franchiseRuleIndex } from "../js/core/franchise-integration.js";
import { norm } from "../js/core/library.js";

const list = slug => franchiseCatalogue.find(l=>l.id==="catalogue:"+slug);
const monster = list("monsterverse"), wizard = list("wizarding-world");
const date = "2026-12-24";
let memory;
beforeEach(()=>{
  memory = new Map();
  globalThis.localStorage = {getItem:k=>memory.get(k) ?? null,setItem:(k,v)=>memory.set(k,v)};
});
afterEach(()=>{delete globalThis.localStorage;});
const keys = items => items.map(catalogueKey);
const row = (item,extra={}) => norm({...item,id:"entry"+item.tmdb,watched:"2024-01-01",...extra});

test("each catalogue timeline is a complete typed-ID permutation of the release catalogue",()=>{
  for (const l of franchiseCatalogue) {
    assert.deepEqual(availableWatchOrders(l),["release","timeline","custom"]);
    const timeline = franchiseTimelines[l.id];
    assert.ok(timeline.note);
    assert.deepEqual([...timeline.keys].sort(),keys(l.items).sort());
    assert.equal(franchiseWatchOrder(l).mode,"release");
    const ordered = franchiseWatchOrder(l,{mode:"timeline"});
    assert.deepEqual(keys(ordered.items),timeline.keys);
  }
  assert.equal(franchiseWatchOrder(monster,{mode:"timeline"}).items[0].tmdb,293167);
  assert.equal(franchiseWatchOrder(wizard,{mode:"timeline"}).items[0].tmdb,259316);
  assert.equal(franchiseWatchOrder(list("star-wars"),{mode:"timeline"}).items[0].tmdb,114479);
  assert.equal(franchiseWatchOrder(list("mcu"),{mode:"timeline"}).items[0].tmdb,241388);
});

test("mode selection keeps completion, changes rank and next, and preserves item indices for actions",()=>{
  const rows=[row(monster.items[0]),row(monster.items[3],{wl:true})];
  const release=franchiseProgress(monster,rows,date);
  assert.equal(release.next.tmdb,293167);
  assert.ok(setFranchiseWatchMode(monster,"timeline"));
  const timeline=franchiseProgress(monster,rows,date);
  assert.equal(timeline.orderMode,"timeline");
  assert.equal(timeline.next.tmdb,293167);
  assert.deepEqual(timeline.titles.map(e=>e.tmdb),[293167,117678,124905,202411,373571,399566,823464]);
  assert.equal(timeline.titles[0].rank,1);
  assert.equal(monster.items[timeline.titles[0].itemIndex].tmdb,293167);
  assert.deepEqual([timeline.completed,timeline.total,timeline.addable.length],[release.completed,release.total,release.addable.length]);
  assert.ok(setFranchiseWatchMode(wizard,"timeline"));
  assert.equal(franchiseProgress(wizard,[],date).next.tmdb,259316);
  assert.ok(setFranchiseWatchMode(wizard,"release"));
  assert.equal(franchiseProgress(wizard,[],date).next.tmdb,671);
  assert.equal(franchiseProgress(monster,rows,date).orderMode,"timeline");
});

test("custom catalogue order persists through mode changes without replacing membership",()=>{
  const original=keys(monster.items), draft=[...monster.items].reverse();
  assert.ok(saveCatalogueWatchOrder(monster,draft));
  assert.equal(franchiseProgress(monster,[],date).next.tmdb,823464);
  assert.deepEqual(keys(franchiseWatchOrder(monster).items),keys(draft));
  assert.equal(franchiseProgress(monster,[],date).titles[0].itemIndex,6);
  assert.equal(filterFranchises([monster],[],{asOf:date})[0].progress.next.tmdb,823464);
  assert.ok(setFranchiseWatchMode(monster,"timeline"));
  assert.ok(setFranchiseWatchMode(monster,"custom"));
  assert.deepEqual(keys(franchiseWatchOrder(monster).items),keys(draft));
  assert.deepEqual(keys(monster.items),original);
  assert.equal(saveCatalogueWatchOrder(monster,draft.slice(1)),false);
  assert.equal(saveCatalogueWatchOrder(monster,[draft[0],...draft.slice(0,-1)]),false);
});

test("stale preferences and future catalogue additions cannot lose or duplicate a title",()=>{
  const added={...monster.items[0],tmdb:99999999,releaseDate:"2030-01-01",year:2030,title:"Future film"};
  const l={...monster,items:[...monster.items,added]};
  const items=franchiseWatchOrder(l,{mode:"custom",custom:["film:823464","film:823464","tv:124905","film:99999998"]}).items;
  assert.equal(items.length,l.items.length);
  assert.equal(new Set(keys(items)).size,l.items.length);
  assert.equal(items[0].tmdb,823464);
  assert.equal(items.at(-1).tmdb,added.tmdb);
  assert.equal(franchiseWatchOrder(l,{mode:"timeline"}).items.at(-1).tmdb,added.tmdb);
  assert.ok(saveCatalogueWatchOrder(l,[added,...monster.items]));
  const progress=franchiseProgress(l,[],date);
  assert.equal(progress.next.tmdb,124905);
  assert.equal(progress.upcoming,1);
  assert.equal(progress.total,7);
  assert.equal(progress.titles[0].upcoming,true);
  assert.equal(progress.addable.some(e=>e.tmdb===added.tmdb),false);
  assert.equal(franchiseWatchOrder(l,{mode:"nope"}).mode,"release");
});

test("existing custom franchise manual order is preserved; release order and existing continuation/rules use the same selection",()=>{
  const items=[monster.items[3],monster.items[0],monster.items[1]];
  const l={id:"existing",name:"Custom",franchise:true,ranked:true,items};
  const rows=[row(items[1])];
  assert.deepEqual(availableWatchOrders(l),["release","custom"]);
  assert.equal(franchiseProgress(l,rows,date).next.tmdb,items[0].tmdb);
  assert.equal(setFranchiseWatchMode(l,"timeline"),false);
  assert.ok(setFranchiseWatchMode(l,"release"));
  const p=franchiseProgress(l,rows,date);
  assert.equal(p.next.tmdb,items[2].tmdb);
  assert.equal(franchiseContinuations([l],rows,{asOf:date})[0].next.tmdb,items[2].tmdb);
  const idx=franchiseRuleIndex([l],rows,date);
  assert.ok(idx.byTitle.get(idx.key(items[2]))[0].next);
  assert.ok(setFranchiseWatchMode(l,"custom"));
  assert.equal(franchiseProgress(l,rows,date).next.tmdb,items[0].tmdb);
  assert.deepEqual(l.items,items);
});

test("storage errors fail safely without modifying catalogue or custom lists",()=>{
  globalThis.localStorage.setItem=()=>{throw Error("quota");};
  assert.equal(setFranchiseWatchMode(wizard,"timeline"),false);
  assert.equal(saveCatalogueWatchOrder(wizard,[...wizard.items].reverse()),false);
  assert.equal(franchiseWatchOrder(wizard).mode,"release");
});
