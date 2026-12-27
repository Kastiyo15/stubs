import test from "node:test";
import assert from "node:assert/strict";
import { createWatchedCache, createFilterChoiceSearch, recordSnapshot, sameRecords } from "../js/core/watched-cache.js";

test("Watched summaries are reused across filter changes and invalidated for every record edit/import/deletion",()=>{
  let builds=0;
  const cache=createWatchedCache(rows=>{builds++;return rows.slice()});
  const original={id:"a",u:1}, rows=[original];
  const first=cache(rows);
  for(let i=0;i<100;i++) assert.strictEqual(cache(rows),first);
  assert.equal(builds,1);
  rows[0]={...original,rating:5};
  assert.notStrictEqual(cache(rows),first);
  assert.equal(builds,2);
  rows.push({id:"b",u:1});
  cache(rows); assert.equal(builds,3);
  rows[0].u=2;
  cache(rows); assert.equal(builds,4);
  rows.pop();cache(rows);assert.equal(builds,5);
  const fresh=[{...rows[0]}];cache(fresh);assert.equal(builds,6);
  assert.ok(sameRecords(fresh,recordSnapshot(fresh)));
});
test("A very large actor list renders only a bounded slice but searches every actor",()=>{
  const choices=Array.from({length:24000},(_,i)=>["Actor "+i,"Actor "+i]);
  choices.push(["Zed Actor","Zed Actor"]);
  const search=createFilterChoiceSearch(choices);
  assert.equal(search("").count,24001);
  assert.equal(search("").matches.length,40);
  assert.deepEqual(search("  ZED  ").matches,[["Zed Actor","Zed Actor"]]);
  assert.equal(search("missing").count,0);
  assert.ok(search("Actor 1").count>40);
});
