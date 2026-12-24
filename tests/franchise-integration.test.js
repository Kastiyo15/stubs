import test from "node:test";
import assert from "node:assert/strict";
import { franchiseMembership, franchiseContinuations, franchiseContinuationCandidates, franchiseStats, needsContinuationMetadata, continuationMetadata } from "../js/core/franchise-integration.js";
import { franchiseProgress } from "../js/core/franchise-model.js";
import { collectionContinuations } from "../js/core/collection-integration.js";
import { discoverDefaults, discoverPolicy } from "../js/core/discover-preferences.js";
import { normList, normItem } from "../js/core/lists.js";
import { norm } from "../js/core/library.js";
const asOf="2026-12-24";
const item=(title,tmdb,extra={})=>({title,tmdb,kind:"film",year:2020,releaseDate:"2020-01-01",originalLanguage:"en",gids:[28],...extra});
const entry=(id,title,tmdb,extra={})=>norm({...item(title,tmdb),id,watched:"2022-01-01",rating:4,...extra});
const list=(id,items,extra={})=>normList({id,name:id,franchise:true,items,...extra});
const first=item("First",1), second=item("Second",2), show=item("Show",2,{kind:"tv",gids:[18]});
const start=entry("seen","First",1);
const prefs=discoverPolicy(discoverDefaults());
const next=(lists,rows,opts={})=>franchiseContinuations(lists,rows,{asOf,...opts});
test("Membership links preserve film/TV namespaces and show every franchise with position and progress",()=>{
  const lists=[list("Series A",[first,second]),list("Series B",[second,first]),list("TV",[show])];
  const links=franchiseMembership(second,lists,[start],asOf);
  assert.deepEqual(links.map(x=>[x.l.id,x.member.rank,x.progress.completed]),[["Series A",2,1],["Series B",1,1]]);
  assert.deepEqual(franchiseMembership(show,lists,[start],asOf).map(x=>x.l.id),["TV"]);
});
test("Unlinked titles resolve only when the title/year has an unambiguous ID across franchises",()=>{
  const a=item("Same",3), b=item("Same",4), legacy=item("Same",0);
  assert.equal(franchiseMembership(legacy,[list("A",[a]),list("B",[b])],[],asOf).length,0);
  assert.equal(franchiseMembership(legacy,[list("A",[a])],[],asOf).length,1);
  assert.equal(franchiseMembership(a,[list("Old",[legacy]),list("Other",[b])],[],asOf).length,0);
});
test("Home continues the actual first incomplete member; no duplicate suggestions across overlapping franchises",()=>{
  const a=list("A",[first,second,show],{pinned:true}),b=list("B",[first,second]),c=list("TV",[first,show]);
  const result=next([b,c,a],[start]);
  assert.deepEqual(result.map(x=>[x.l.id,x.next.kind,x.next.tmdb]),[["A","film",2],["TV","tv",2]]);
  const watching=entry("watching","Show",2,{kind:"tv",status:"watching"});
  assert.equal(next([c],[start,watching])[0].next.status,"watching");
  assert.deepEqual(next([c],[start,watching],{discover:true,policy:prefs}),[]);
  assert.deepEqual(next([a],[start,entry("wl","Second",2,{wl:true})],{discover:true,policy:prefs}),[]);
  assert.deepEqual(next([a],[start],{discover:true,policy:prefs,kind:"tv"}),[]);
});
test("Discover honors media type, dismissal, language and genre filters without skipping to later titles",()=>{
  const a=list("A",[first,second,show]),b=list("B",[first,show]);
  assert.deepEqual(next([a,b],[start],{discover:true,policy:prefs}).map(x=>x.next.kind),["film","tv"]);
  assert.deepEqual(next([a,b],[start],{discover:true,policy:prefs,excluded:new Set(["film2"])}).map(x=>x.next.kind),["tv"]);
  assert.deepEqual(next([a,b],[start],{discover:true,policy:prefs,kind:"tv"}).map(x=>x.next.kind),["tv"]);
  const foreign=list("Foreign",[first,item("French",7,{originalLanguage:"fr"}),second]);
  assert.equal(next([foreign],[start],{discover:true,policy:discoverPolicy({...discoverDefaults(),language:"english"})}).length,0);
  const talk=list("Talk",[first,item("Talk show",5,{kind:"tv",gids:[10767]}),show]);
  assert.equal(next([talk],[start],{discover:true,policy:prefs}).length,0);
  const adult=list("Adult",[first,item("Adult",8,{adult:true})]);
  assert.equal(next([adult],[start],{discover:true,policy:prefs}).length,0);
});
test("Missing genre/date metadata is conservatively resolved; future titles do not surface",()=>{
  const old=list("Old",[first,{title:"Old series",tmdb:6,year:2020,kind:"tv"}]);
  assert.equal(franchiseContinuationCandidates([old],[start],{discover:true,asOf}).length,1);
  assert.equal(next([old],[start],{discover:true,policy:prefs}).length,0);
  assert.equal(needsContinuationMetadata(old.items[1],prefs,asOf),true);
  assert.equal(next([old],[start],{discover:true,policy:prefs,metadata:()=>({gids:[18],originalLanguage:"en",releaseDate:"2020-01-01"})}).length,1);
  assert.equal(next([old],[start],{discover:true,policy:prefs,metadata:()=>({gids:[10767],releaseDate:"2020-01-01"})}).length,0);
  assert.equal(next([old],[start],{discover:true,policy:prefs,metadata:()=>({gids:[18],releaseDate:"2030-01-01"})}).length,0);
  const future=list("Future",[first,item("Future title",9,{releaseDate:"",year:2035}),second]);
  assert.equal(franchiseProgress(future,[start],asOf).upcoming,1);
  assert.equal(next([future],[start])[0].next.title,"Second");
  const m=normItem({title:"TV",genre_ids:[10767,10767,0],adult:false});
  assert.deepEqual(m.gids,[10767]); assert.equal(m.adult,false);
});
test("Collection shelf suppresses only the duplicate next film, retaining later unrelated collections",()=>{
  const model=(id,n)=>({id,name:"Collection "+id,status:"in-progress",total:2,watched:1,remaining:1,parts:[{}],next:{id:n,release:"released",watched:false}});
  assert.deepEqual(collectionContinuations([model(1,2),model(2,3)],{represented:new Set(["film2"])}).map(c=>c.id),[2]);
  assert.equal(collectionContinuations([model(1,2)],{represented:new Set(["tv2"])}).length,1);
});
test("Franchise stats count lists, not logs; ratings use actual rated diary entries",()=>{
  const lists=[list("Complete",[first]),list("Progress",[first,show]),list("Unstarted",[second]),list("Empty",[])];
  const s=franchiseStats(lists,[start,entry("rewatch","First",1,{watched:"2020-01-01",rating:5})],asOf);
  assert.deepEqual([s.tracked,s.completed,s.inProgress,s.notStarted],[4,1,1,2]);
  assert.deepEqual(s.best.map(x=>x.progress.averageRating),[4,4]);
});
