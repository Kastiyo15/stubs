import test from "node:test";
import assert from "node:assert/strict";
import { friendHash, personHash, routeHash, parseRoute } from "../js/core/routes.js";
import { splitEntryDomains, joinEntryDomains, patchEntryDomain } from "../js/core/entry-domains.js";
import { buildLibraryDomains } from "../js/core/library-domains.js";
import { libraryDomains, norm } from "../js/core/library.js";
import { appState } from "../js/core/state.js";
import { readPreference, readPreferenceRaw, writePreference, writePreferenceRaw, splitConfiguration, joinConfiguration, preferenceProfile } from "../js/core/preference-store.js";
import { diaryJSON, readDiary } from "../js/core/diary-file.js";

test("Every main page has a reversible static-host route",()=>{
  for(const view of ["home","diary","watched","watch","discover","lists","stats","friends","profile","settings"])
    assert.deepEqual(parseRoute(routeHash(view)),{view});
  assert.equal(routeHash("watch"),"#/watchlist");
  for(const hash of ["", "#watched", "#/watched/left", "#/lists/custom/", "#/lists/custom/%zz", "#/lists/unknown/id", "#/constructor", "#/toString", "#/settings/foo"])
    assert.equal(parseRoute(hash),null);
});
test("Profile and list links are reversible, and nothing else is accepted",()=>{
  const person="0a1b2c3d-1111-4222-8333-abcdefabcdef";
  for(const id of ["people","activity","watchlists","challenges"]) assert.deepEqual(parseRoute(friendHash({kind:"tab",id})),{view:"friends",page:{kind:"tab",id}});
  for(const kind of ["compare","group","race"]) assert.deepEqual(parseRoute(friendHash({kind,id:person})),{view:"friends",page:{kind,id:person}});
  assert.deepEqual([friendHash(null),friendHash({kind:"person",id:person}),friendHash({kind:"list",id:person,list:"my/list"})],["#/friends",personHash(person),personHash(person,"my/list")]);
  for(const hash of ["#/friends/compare","#/friends/compare/max","#/friends/watchlists/"+person+"/x","#/friends/challenges/","#/friends/constructor"]) assert.equal(parseRoute(hash),null);
  for(const list of ["","l1","my/list #1 é"]) assert.deepEqual(parseRoute(personHash(person,list)),{view:"friends",person,list});
  for(const hash of ["#/friends/","#/friends/max","#/friends/"+person+"/","#/friends/"+person+"/%zz","#/friends/"+person+"/a/b","#/friends/"+person.toUpperCase(),"#/friends/"+person+"/"+"x".repeat(513),"#/profile/"+person])
    assert.equal(parseRoute(hash),null,hash);
});
test("Smart, custom and franchise routes preserve encoded IDs",()=>{
  for(const [detail,type] of [
    [{id:"my/list #1"},"smart"],[{id:"custom:abc",custom:true},"custom"],[{id:"mcu / saga",franchise:true,custom:true},"franchise"]
  ]) assert.deepEqual(parseRoute(routeHash("lists",detail)),{view:"lists",type,id:detail.id});
});
const old = {id:"old",kind:"tv",title:"Example",tmdb:7,watched:"2025-01-01",rating:5,review:"Earlier",fav:true,liked:true,status:"completed",eps:{1:[1,2]},sn:{1:2},epr:{"1.1":4},u:111, futureField:{keep:true}};
const latest = {id:"new",kind:"tv",title:"Example",tmdb:7,watched:"2026-12-01",rating:0,status:"watching",eps:{1:[1]},u:222};
test("Legacy entry domains are lossless, including unknown fields and TV history",()=>{
  const raw={...old,note:"Note",tagColors:{a:"#abc"},repairBase:100};
  const parts=splitEntryDomains(raw);
  assert.equal(parts.metadata.title,"Example");
  assert.equal(parts.titleState.fav,true);
  assert.equal(parts.viewing.review,"Earlier");
  assert.deepEqual(parts.progress.eps,{1:[1,2]});
  assert.deepEqual(parts.revision,{id:"old",u:111,repairBase:100});
  assert.deepEqual(parts.extra,{futureField:{keep:true}});
  const restored=joinEntryDomains(parts);
  assert.deepEqual(restored,raw);
  assert.deepEqual(readDiary(diaryJSON({entries:[restored],lists:[],tomb:{deleted:123}})),{entries:[raw],lists:[],tomb:{deleted:123}});
});
test("Domain-specific write cannot overwrite ratings, metadata, title membership or revision",()=>{
  const requested={title:"Bad",rating:1,fav:false,wl:true,u:999,eps:{1:[1,3]},status:"watching"};
  const result=patchEntryDomain(old,"progress",requested);
  assert.equal(result.rating,5);assert.equal(result.title,"Example");assert.equal(result.fav,true);assert.equal(result.u,111);
  assert.equal(result.status,"watching");assert.deepEqual(result.eps,{1:[1,3]});
  requested.eps[1].push(9);
  assert.deepEqual(result.eps,{1:[1,3]});assert.deepEqual(old.eps,{1:[1,2]});
  assert.throws(()=>patchEntryDomain(old,"revision",{u:0}),/Unknown/);
  assert.deepEqual(patchEntryDomain(old,"titleState",{fav:false,rating:1}),{...old,fav:false});
});
test("Title membership, dated logs, undated titles, and latest TV progress are distinct",()=>{
  const rows=[old,latest,{id:"saved",kind:"tv",title:"Example",tmdb:7,wl:true,u:300},{id:"undated",kind:"film",title:"Undated",u:1}].map(norm);
  const d=buildLibraryDomains(rows), k=d.key(rows[0]);
  assert.equal(d.titles.size,2);
  assert.equal(d.titles.get(k).favourite,true);
  assert.equal(d.titles.get(k).liked,true);
  assert.equal(d.titles.get(k).watched,true);
  assert.equal(d.titles.get(k).watchlisted,true);
  assert.deepEqual(d.history.get(k).viewings.map(e=>e.id),["new","old"]);
  assert.equal(d.history.get(d.key(rows[3])).viewings.length,0);
  assert.equal(d.history.get(d.key(rows[3])).undated.length,1);
  assert.equal(d.tvProgress.get(k).recordId,"new");
  assert.equal(d.tvProgress.get(k).current.status,"watching");
  assert.deepEqual(d.tvProgress.get(k).current.eps,{1:[1]});
  assert.equal(d.byId.get("old").rating,5);
  assert.equal(d.watchlist.get(k)[0].id,"saved");
});
test("Ambiguous legacy names remain distinct, and current progress is stable on same-date logs",()=>{
  const rows=[{...old,watched:"2026-12-01",u:111},latest,{...old,id:"other",tmdb:8},{...old,id:"legacy",tmdb:0}].map(norm);
  const d=buildLibraryDomains(rows);
  assert.equal(d.titles.size,3);
  assert.equal(d.tvProgress.get(d.key(rows[0])).recordId,"new");
  assert.notEqual(d.key(rows[3]),d.key(rows[0]));
});
test("Domain cache catches record replacement, in-place revision and deletion",()=>{
  const previous=appState.store;
  try {
    appState.store={entries:[old,latest],lists:[],tomb:{}};
    const a=libraryDomains();assert.equal(a,libraryDomains());
    appState.store.entries[1]={...latest,eps:{1:[2]},u:223};
    const b=libraryDomains();assert.notEqual(a,b);assert.deepEqual(b.tvProgress.get(b.key(norm(latest))).current.eps,{1:[2]});
    appState.store.entries.pop();assert.equal(libraryDomains().tvProgress.values().next().value.recordId,"old");
  } finally {appState.store=previous;}
});
test("Preference adapter preserves existing raw and JSON keys and isolates secrets",()=>{
  const m=new Map([["stubs:layout","poster"],["stubs:cfg",'{"token":"secret"}'],["stubs:v2",'{"entries":[1]}'],["stubs:draft-a",'{"private":1}'],["stubs:vote:1",'{"score":6}']]);
  const storage={get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
  assert.equal(readPreferenceRaw("layout",null,storage),"poster");
  assert.equal(writePreferenceRaw("motion","off",storage),true);
  assert.equal(writePreference("followedFranchises",["mcu"],storage),true);
  assert.equal(writePreference("services-GB",["service"],storage),true);
  assert.deepEqual(readPreference("followedFranchises",[],storage),["mcu"]);
  const config={region:"GB",home:true,token:"secret",tmdb:"another",repo:"mine/repo",path:"diary.json",omdb:"extra",future:1};
  assert.deepEqual(joinConfiguration(splitConfiguration(config)),config);
  assert.deepEqual(preferenceProfile(config,storage),{version:1,settings:{region:"GB",home:true},values:{layout:"poster",motion:"off",followedFranchises:["mcu"],"services-GB":["service"]}});
});
