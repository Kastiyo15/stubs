import test from "node:test";
import assert from "node:assert/strict";
import { norm, diaryEntries, watchedTitles } from "../js/core/library.js";
import { projectDiary } from "../js/core/episode-diary.js";
import { freshTvProgress, logTvEpisode, removeEpisodeViewing } from "../js/core/tv-log.js";
import { patchEntryDomain } from "../js/core/entry-domains.js";
import { diaryJSON, readDiary } from "../js/core/diary-file.js";
const show = (extra={}) => norm({ id:"show", kind:"tv", title:"Example", ...freshTvProgress(), rating:4, review:"Whole show", ...extra });
const log = (e, extra={}) => logTvEpisode(e,{season:1,episode:1,date:"2025-01-02",rating:3.5,review:"Pilot review",...extra}).entry;
test("Episode reviews are separate from show reviews and survive normalization, backup and progress patch",()=>{
  const original = show(), result=log(original);
  assert.equal(result.eprev["1.1"],"Pilot review");
  assert.equal(result.review,"Whole show"); assert.equal(result.rating,4);
  const saved=patchEntryDomain(original,"progress",result);
  assert.equal(norm(saved).eprev["1.1"],"Pilot review");
  assert.equal(readDiary(diaryJSON({entries:[saved],lists:[],tomb:{}})).entries[0].eprev["1.1"],"Pilot review");
  const edited=log(result,{recordDate:false,review:"Updated",rating:2.5});
  assert.deepEqual(edited.epd,result.epd);
  assert.equal(edited.eprev["1.1"],"Updated");
  assert.equal(log(edited,{recordDate:false,review:""}).eprev["1.1"],undefined);
});
test("Diary includes dated episodes even with no title viewing, with own rating and review",()=>{
  const row=log(show()), list=projectDiary([row]);
  assert.equal(list.length,1); assert.equal(list[0].watched,"2025-01-02");
  assert.equal(list[0].rating,3.5); assert.equal(list[0].review,"Pilot review");
  assert.equal(list[0].id,row.id);
  assert.deepEqual(list[0].episode,{season:1,number:1,date:"2025-01-02"});
  assert.equal(diaryEntries([row]).length,0); assert.equal(watchedTitles([row]).length,1);
  assert.equal(projectDiary([row],"titles").length,0); assert.equal(projectDiary([row],"episodes").length,1);
});
test("Whole-show date and episode events remain distinct; repeats on different days are retained",()=>{
  const row=log(log(show({watched:"2025-01-02"})),{date:"2025-01-03"});
  const list=projectDiary([row]);
  assert.equal(list.length,3);
  assert.equal(list.filter(x=>x.episode && x.rewatch).length,1);
  assert.equal(projectDiary([row],"titles")[0].review,"Whole show");
});
test("Duplicates across records use actual date owner; watchlist and undated episodes are excluded",()=>{
  const row=log(show()), copy=show({id:"copy",added:100,eps:{1:[1,2]},epd:{"1.1":"2025-01-03"}});
  const twin=show({id:"twin",added:1,eps:{1:[1]},epd:{"1.1":"2025-01-02"}});
  const watched=projectDiary([row,copy,twin,show({id:"wl",wl:true,eps:{1:[1]},epd:{"1.1":"2025-01-04"}})]);
  assert.equal(watched.length,2);
  assert.equal(watched.find(x=>x.watched==="2025-01-03").id,"copy");
});
test("Editing a dated viewing replaces only the selected date; removal keeps watched progress and review",()=>{
  const row=log(log(show()),{date:"2025-01-03"});
  const edited=log(row,{previousDate:"2025-01-02",date:"2025-01-04"});
  assert.equal(edited.epd["1.1"],"2025-01-03 2025-01-04");
  assert.ok(logTvEpisode(row,{season:1,episode:1,previousDate:"2025-01-02",date:"2025-01-03"}).error);
  const removed=removeEpisodeViewing(edited,1,1,"2025-01-03");
  assert.equal(removed.epd["1.1"],"2025-01-04");
  assert.deepEqual(removed.eps,row.eps); assert.deepEqual(removed.eprev,row.eprev);
  assert.equal(removeEpisodeViewing(removed,1,1,"2025-01-03"),null);
});
test("Older shows need no migration; invalid episode review values are discarded",()=>{
  const row=show({eprev:{"1.1":"  hello  ","invalid":"bad","1.2":123}});
  assert.deepEqual(row.eprev,{"1.1":"hello"});
  assert.deepEqual(show().eprev,{});
});
