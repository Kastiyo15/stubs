import test from "node:test";
import assert from "node:assert/strict";
import { norm, diaryEntries, watchedTitles } from "../js/core/library.js";
import { smartIndex, smartTitles } from "../js/core/smart-list-model.js";
const row = (id, fields) => norm({id,kind:"film",title:"First Film",year:2020,tmdb:1,...fields});
test("Watched shows each unique movie or show once, while Diary keeps only dated viewings",()=>{
  const all=[
    row("history",{watched:"",po:"/poster.jpg"}),
    row("log-one",{watched:"2025-01-01",rating:4}),
    row("log-two",{watched:"2026-01-01"}),
    row("unlogged",{tmdb:2,title:"Other Film",watched:""}),
    row("tv",{kind:"tv",title:"Show",watched:""}),
    row("watchlist",{tmdb:3,title:"Unwatched",wl:true,watched:""}),
  ];
  const snapshot=structuredClone(all);
  assert.deepEqual(diaryEntries(all).map(e=>e.id),["log-one","log-two"]);
  const titles=watchedTitles(all);
  assert.equal(titles.length,3);
  const first=titles.find(e=>e.kind==="film"&&e.tmdb===1);
  assert.equal(first.views,2);
  assert.equal(first.last,"2026-01-01");
  assert.equal(first.rating,4);
  assert.equal(first.po,"/poster.jpg");
  assert.equal(titles.find(e=>e.id==="unlogged").views,0);
  assert.equal(titles.find(e=>e.id==="tv").views,0);
  assert.equal(smartTitles({},smartIndex(all)).find(e=>e.id==="unlogged").seen,true);
  assert.deepEqual(all,snapshot);
});
test("Adding a genuine date to an existing watched title creates a diary log without another record",()=>{
  const a=row("history",{watched:"",rating:3.5});
  const updated={...a,watched:"2026-12-27"};
  assert.equal(diaryEntries([a]).length,0);
  assert.equal(diaryEntries([updated]).length,1);
  assert.equal(watchedTitles([updated]).length,1);
  assert.equal(watchedTitles([updated])[0].rating,3.5);
});
