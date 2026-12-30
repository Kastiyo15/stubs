import test from "node:test";
import assert from "node:assert/strict";
import { norm } from "../js/core/library.js";
import { stageCleanup } from "../js/core/import-cleanup.js";
import { parseCSV, newWatchedHistory } from "../js/core/letterboxd.js";
import { fromLetterboxd } from "./support/letterboxd.js";

const original = norm({ id:"original", title:"Obsession", year:2026, tmdb:123, kind:"film", watched:"2026-07-05", rating:4, u:10 });
const duplicate = norm({ id:"duplicate", title:"Obsession", year:2025, kind:"film", watched:"2026-07-06", u:20 });
const newcomer = norm({ id:"newcomer", title:"Another movie", year:2025, kind:"film", watched:"2026-07-06", u:20 });
const plan = {
  app:"stubs-import-cleanup",version:1,
  remove:[{before:duplicate,keep:[{id:original.id,tmdb:123,kind:"film"}]}],
  update:[{before:original,sourceTitle:"Obsession",sourceYear:2025,undate:false},
          {before:newcomer,sourceTitle:newcomer.title,sourceYear:newcomer.year,undate:true}],
};
const store = {entries:[original,duplicate,newcomer]};
test("local cleanup stages only known duplicates, retains ratings and clears only new history dates", () => {
  const r = stageCleanup(plan,store);
  assert.deepEqual(r.remove,[duplicate]);
  assert.equal(r.update.length,2);
  assert.deepEqual(r.update[0].next,{...original,lbTitle:"Obsession",lbYear:2025});
  assert.equal(r.update[1].next.watched,"");
  assert.equal(store.entries.length,3);
});
test("cleanup skips newer manual changes and does not delete the only remaining copy", () => {
  const changed = {...duplicate,rating:5,u:21};
  assert.equal(stageCleanup(plan,{entries:[original,changed,newcomer]}).remove.length,0);
  assert.equal(stageCleanup(plan,{entries:[duplicate,newcomer]}).remove.length,0);
  assert.equal(stageCleanup(plan,store,duplicate.id).remove.length,0);
  const changedOriginal = {...original,review:"New review",u:21};
  const r = stageCleanup(plan,{entries:[changedOriginal,duplicate,newcomer]});
  assert.equal(r.remove.length,1);
  assert.equal(r.update.some(x=>x.before.id===original.id),false);
});
test("repeat cleanup is a no-op; original Letterboxd identity survives year, title and media-kind edits", () => {
  const r=stageCleanup(plan,store);
  const cleaned={entries:r.update.map(x=>x.next)};
  assert.equal(stageCleanup(plan,cleaned).remove.length,0);
  assert.equal(stageCleanup(plan,cleaned).update.length,0);
  const entries=fromLetterboxd(parseCSV("Date,Name,Year,Letterboxd URI\n2026-07-06,Obsession,2025,https://boxd.it/example"));
  const fixed={...entries[0],title:"Different title",year:2026,kind:"tv",tmdb:44};
  assert.equal(newWatchedHistory(entries,[fixed]).add.length,0);
  assert.equal(newWatchedHistory(entries,cleaned.entries).add.length,0);
});
