import test from "node:test";
import assert from "node:assert/strict";
import { collectionContinuations, collectionStats, collectionRuleMatches } from "../js/core/collection-integration.js";
import { collectionProgress, normalizeCollection } from "../js/core/collection-model.js";
import { discoverPolicy, discoverDefaults } from "../js/core/discover-preferences.js";
import { norm } from "../js/core/library.js";
import { smartIndex, smartTitles, ruleSummary } from "../js/core/smart-list-model.js";
import { ruleFields } from "../js/core/smart-rule-builder.js";
import { collectionForMovie, collectionRuleIndex } from "../js/services/collections.js";
import { createCollectionCache } from "../js/services/collection-cache.js";

const one = { id: 77, name: "One", parts: [
  { id: 11, title: "First", release_date: "2015-01-01", genre_ids: [28], original_language:"en" },
  { id: 12, title: "Second", release_date: "2016-01-01", genre_ids: [16], original_language:"fr" },
  { id: 13, title: "Third", release_date: "2017-01-01", genre_ids: [28], original_language:"en" },
  { id: 14, title: "Future", release_date: "2038-01-01" },
]};
const two = { id: 78, name: "Two", parts: [
  { id: 21, title: "One", release_date: "2015-01-01", original_language:"en" },
  { id: 22, title: "Two", release_date: "2016-01-01", original_language:"en" }
]};
const e = (id, tmdb, extra = {}) => norm({ id, tmdb, title: "Film " + tmdb, kind:"film", watched:"2020-01-01", ...extra });
const rows = [e("first",11,{ rating:4 }),e("tv",12,{kind:"tv"}),e("one",21,{rating:5}),e("two",22,{rating:4})];
const progress = (r = rows) => [one,two].map(c => collectionProgress(normalizeCollection(c),r,"2026-12-24"));
const map = () => new Map();
test("Continuations show only next released unwatched member, skip completed/hidden collections", () => {
  assert.deepEqual(collectionContinuations(progress()).map(c=>c.next.id),[12]);
  assert.deepEqual(collectionContinuations(progress(), {hidden:new Set([77])}),[]);
  assert.deepEqual(collectionContinuations(progress(), {discover:true, excluded:new Set(["film12"])}),[]);
  assert.deepEqual(collectionContinuations(progress([...rows,e("saved",12,{wl:true})])).map(c=>c.next.id),[12]);
  assert.deepEqual(collectionContinuations(progress([...rows,e("saved",12,{wl:true})]),{discover:true}),[]);
  assert.deepEqual(collectionContinuations(progress([...rows,e("logged",12)]),{discover:true}).map(c=>c.next.id),[13]);
});
test("Discover respects original language and genre exclusions rather than skipping ahead", () => {
  const prefs = discoverDefaults();
  assert.equal(collectionContinuations(progress(),{discover:true,policy:discoverPolicy({...prefs, language:"english"})}).length,0);
  assert.equal(collectionContinuations(progress(),{discover:true,policy:discoverPolicy({...prefs,excluded:[16]})}).length,0);
  assert.equal(collectionContinuations(progress(),{discover:true,policy:discoverPolicy({...prefs,language:"all"})})[0].next.id,12);
});
test("Collection statistics are unique and distinguish pending releases; hidden collections excluded", () => {
  const s = collectionStats([...progress(),{id:79,name:"Pending",parts:null}]);
  assert.deepEqual([s.tracked,s.completed,s.inProgress,s.notStarted,s.pending],[3,1,1,0,1]);
  assert.deepEqual(s.best.map(c=>c.id),[78,77]);
  assert.equal(collectionStats(progress(),new Set([78])).completed,0);
  const futureOnly = collectionProgress(normalizeCollection({id:80,name:"Future",parts:[{id:1,title:"Future",release_date:"2038-01-01"}]}),[],"2026-12-24");
  assert.equal(collectionStats([futureOnly]).notStarted,1);
});
test("Strict membership access supports untracked references, and never treats TV or the unlinked as collection films", () => {
  const m=map(),cache=createCollectionCache({storage:()=>({getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)})});
  cache.observe("/movie/11",{id:11,belongs_to_collection:one});
  assert.equal(collectionForMovie(11,[],cache).parts,null);
  cache.observe("/collection/77",one);
  assert.equal(collectionForMovie(12,rows,cache).id,77);
  assert.equal(collectionForMovie(999,rows,cache),null);
  const index=collectionRuleIndex([...rows,e("saved",12,{wl:true}),e("legacy",0)],cache);
  assert.equal(collectionRuleMatches(e("tv",12,{kind:"tv"}),"any",index),false);
  assert.equal(collectionRuleMatches(e("legacy",0),"any",index),false);
  assert.equal(collectionRuleMatches(e("first",11),"in-progress",index),true);
  assert.equal(collectionRuleMatches(e("first",11),"completed",index),false);
  const idx=smartIndex([...rows,e("saved",12,{wl:true})]); idx.collections=index;
  assert.deepEqual(smartTitles({source:"watch",collectionStatus:"in-progress"},idx).map(x=>x.id),["saved"]);
  assert.match(ruleSummary({collectionStatus:"in-progress"}),/Collection in progress/);
  assert.ok(ruleFields(rows).collectionStatus.choices.some(([v])=>v==="completed"));
});
