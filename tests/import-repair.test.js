import test from "node:test";
import assert from "node:assert/strict";
import { parseCSV, fromLetterboxd } from "../js/core/letterboxd.js";
import { exactImportMatch, missingImportPatch } from "../js/core/import-match.js";
import { compareDiaryDates } from "../js/core/title-sort.js";
import { merge } from "../js/core/merge.js";

const csv = 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\r\n2026-11-29,8½,1963,https://boxd.it/example,1,,,2026-11-28\r\n2026-11-30,"Film, The",2000,,4.5,Yes,,2026-11-03';
test("Letterboxd CSV keeps Unicode fractions, quoted titles, watched date and rating", () => {
  const [a,b] = fromLetterboxd(parseCSV(csv));
  assert.equal(a.title,"8½"); assert.equal(a.watched,"2026-11-28"); assert.equal(a.rating,1);
  assert.equal(b.title,"Film, The"); assert.equal(b.watched,"2026-11-03"); assert.equal(b.rating,4.5); assert.equal(b.rewatch,true);
});
test("Diary sorting uses each viewing's date within a month, not latest summary or edit timestamp", () => {
  const rows = [{id:"b", watched:"2026-11-03", last:"2026-11-29", u:500}, {id:"a", watched:"2026-11-28", u:1}, {id:"c", watched:""}, {id:"d", watched:"2026-11-28",u:900}];
  assert.deepEqual(rows.slice().sort(compareDiaryDates("recent")).map(e=>e.id), ["a","d","b","c"]);
  assert.deepEqual(rows.slice().sort(compareDiaryDates("first")).map(e=>e.id), ["b","a","d","c"]);
});
const old = {id:"a",kind:"film",title:"8",year:1963,watched:"2026-11-28",rating:1,rewatch:false,review:"My review",tags:["Friend"],genres:["Drama"],u:10};
const result = {id:42,title:"8½",release_date:"1963-02-14"};
const detail = {tmdb:42,kind:"film",title:"8½",year:1963,po:"/poster.jpg",genres:["Comedy"],runtime:138,cast:["Actor"],castSource:"film/42"};
test("Only an exact unambiguous title/year match is accepted; legacy 8 searches for 8½", () => {
  assert.equal(exactImportMatch(old,[result]),result);
  assert.equal(exactImportMatch({...old,year:1964},[result]),null);
  assert.equal(exactImportMatch(old,[result,{...result,id:43}]),null);
  assert.equal(exactImportMatch(old,[{...result,title:"8",original_title:"Eight"}]),null);
  assert.equal(exactImportMatch({...old,title:"8½"},[{...result,title:"8 1/2"}]).id,42);
});
test("Repair fills blank metadata without touching personal fields and skips any stale or linked record", () => {
  const repaired = missingImportPatch(old,structuredClone(old),detail);
  assert.deepEqual(repaired,{...old,title:"8½",tmdb:42,po:"/poster.jpg",runtime:138,cast:["Actor"],castSource:"film/42"});
  for (const current of [null,{...old,tmdb:43},{...old,rating:5},{...old,u:11},{...old,title:"8½"}])
    assert.equal(missingImportPatch(old,current,detail),null);
  assert.equal(missingImportPatch(old,old,detail,"a"),null);
});
test("Sync favours manual edits and deletions after the repair base even when repair has a newer timestamp", () => {
  const repaired = {...old,tmdb:42,u:30,repairBase:10};
  const edited = {...old,tmdb:99,u:20};
  const data = (entries,tomb={})=>({entries,lists:[],tomb});
  assert.deepEqual(merge(data([repaired]),data([edited])).entries,[edited]);
  assert.deepEqual(merge(data([edited]),data([repaired])).entries,[edited]);
  assert.deepEqual(merge(data([repaired]),data([old])).entries,[repaired]);
  assert.deepEqual(merge(data([repaired]),data([],{a:20})).entries,[]);
});
