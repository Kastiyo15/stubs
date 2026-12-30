import test from "node:test";
import assert from "node:assert/strict";
import { parseCSV } from "../js/core/letterboxd.js";
import { exactImportMatch, fromLetterboxd } from "./support/letterboxd.js";
import { missingImportPatch } from "../js/core/import-match.js";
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

test("Watched CSV is distinct from diary CSV; marked-watched dates are not viewing dates", async () => {
  const { isWatchedHistory } = await import("./support/letterboxd.js");
  const watchedRows = parseCSV("Date,Name,Year,Letterboxd URI\n2025-01-05,Predator,1987,https://boxd.it/2b84\n2026-11-29,8½,1963,https://boxd.it/a");
  assert.equal(isWatchedHistory(watchedRows), true);
  assert.equal(isWatchedHistory(parseCSV(csv)), false);
  const entries = fromLetterboxd(watchedRows);
  assert.equal(entries.length, 2);
  assert.ok(entries.every(e => e.watched === ""));
  assert.equal(entries[1].title, "8½");
});

test("Watch history deduplicates against existing titles regardless of viewing date and preserves them", async () => {
  const { newWatchedHistory } = await import("../js/core/letterboxd.js");
  const existing = [
    {...old, title: "8", year: 1963, tmdb: 123},
    {...old, id: "b", title: "La La Land", year: 2016, tmdb: 456},
    {...old, id: "c", title: "Obsession", year: 2026, tmdb: 789},
    {...old, id: "d", title: "Predator", year: 1987, wl: true},
  ];
  const backup = structuredClone(existing);
  const incoming = [
    {...old, id: "e", title: "8½", year: 1963, watched: ""},
    {...old, id: "f", title: "LALALAnd", year: 2016, watched: ""},
    {...old, id: "g", title: "Obsession", year: 2025, watched: ""},
    {...old, id: "h", title: "Predator", year: 1987, watched: ""},
    {...old, id: "i", title: "Predator", year: 1987, watched: ""},
  ];
  const out = newWatchedHistory(incoming, existing);
  assert.deepEqual(out.add.map(x => x.id), ["g","h"]);
  assert.deepEqual([...out.possible], ["g"]);
  assert.equal(out.skipped.length, 3);
  assert.deepEqual(existing, backup);
  assert.equal(newWatchedHistory(incoming, [...existing, ...out.add]).add.length, 0);
});

test("Normalised titles and aliases link only if the release year and identity agree", () => {
  const entry = {...old, title: "LALALAnd", year: 2016};
  const result = {id: 42, title: "La La Land", release_date: "2016-12-01"};
  assert.equal(exactImportMatch(entry,[result]),result);
  assert.equal(exactImportMatch(entry,[{...result, title:"Different title", original_title:"La La Land"}]).id,42);
  assert.equal(exactImportMatch(entry,[{...result,release_date:"2017-01-01"}]),null);
  assert.equal(exactImportMatch(entry,[result,{...result,id:43}]),null);
});
