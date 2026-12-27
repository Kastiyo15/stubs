import test from "node:test";
import assert from "node:assert/strict";
import { topPickerPeople, selectedScore, collectionChoice, combineGroups, groupMatches, groupKey } from "../js/core/picker-search.js";
import { norm } from "../js/core/library.js";
import { matchesTonightFilters } from "../js/core/picker-filters.js";

test("minimum score slider's zero is any, 0.5 increments remain numeric thresholds",()=>{
  assert.equal(selectedScore(0),"");
  assert.equal(selectedScore("7.5"),"7.5");
  assert.equal(selectedScore(10),"10");
  assert.equal(selectedScore(NaN),"");
  const c={kind:"film",id:1,year:2020};
  const opts={today:"2026-12-27"};
  assert.equal(matchesTonightFilters(c,{kind:"both",score:selectedScore(0)},opts),true);
  assert.equal(matchesTonightFilters(c,{kind:"both",score:selectedScore(7.5)},{...opts,score:7.4}),false);
  assert.equal(matchesTonightFilters(c,{kind:"both",score:selectedScore(7.5)},{...opts,score:7.5}),true);
});
test("top people use distinct watched titles, ignore watchlist, and favour consistently rated credits",()=>{
  const record=(id,title,rating,cast,extra={})=>norm({id,title,rating,cast,kind:"film",year:2010,watched:"2026-01-01",...extra});
  const rows=[record("a","First",5,["Favourite"]),record("a2","First",5,["Favourite"],{watched:"2026-02-01"}),record("b","Second",4.5,["Favourite"]),record("c","Third",2,["Other"]),record("d","Unwatched",5,["Not yet"],{wl:true})];
  const top=topPickerPeople(rows,"cast");
  assert.equal(top[0].name,"Favourite");
  assert.match(top[0].meta,/2 rated titles/);
  assert.ok(!top.some(p=>p.name==="Not yet"));
});
test("collection suggestions merge external TMDB collections with untracked catalogue franchises without conflating IDs",()=>{
  const known={id:10,name:"Space Collection",parts:[{id:20,title:"Star Voyage"}],groupType:"collection"};
  const franchise={id:"catalogue:space",name:"Space Universe",items:[{title:"Star Voyage"}],groupType:"franchise",tracked:false};
  const remote=collectionChoice({id:10,name:"Space Collection",poster_path:"/poster.jpg"});
  const other=collectionChoice({id:11,name:"Star Voyage Collection",poster_path:"/another.jpg"});
  const results=combineGroups([known,franchise],[remote,other],"Star Voyage");
  assert.equal(results.length,3);
  assert.equal(results[0].id,11);
  assert.equal(results.find(g=>g.id===10).parts[0].title,"Star Voyage");
  assert.equal(results.find(g=>g.id===10).po,"/poster.jpg");
  assert.ok(groupMatches(franchise,"star voyage"));
  assert.equal(groupKey(franchise),"f:catalogue:space");
  assert.equal(groupKey(other),"c:11");
  assert.equal(collectionChoice({id:0,name:"Invalid"}),null);
});
