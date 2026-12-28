import test from "node:test";
import assert from "node:assert/strict";
import { mergeForSync } from "../js/core/sync-conflicts.js";
import { sig } from "../js/core/merge.js";
import { isImportDuplicate } from "../js/core/import-identity.js";
import { restoreSnapshot } from "../js/core/restore-snapshot.js";
import { matchesFilter, filterOptions } from "../js/core/title-filters.js";
import { norm, watchedTitles } from "../js/core/library.js";
import { customTitles, smartIndex } from "../js/core/smart-list-model.js";

const record={id:"a",title:"Example",rating:3,review:"Original",u:100};
const store=(r=record,tomb={},lists=[])=>({entries:r?[r]:[],lists,tomb});

test("Equal timestamps with different content stop initial sync; signatures detect differences",()=>{
  const a=store({...record,review:"One"}),b=store({...record,review:"Two"});
  assert.notEqual(sig(a),sig(b));
  assert.throws(()=>mergeForSync(a,b,null),/Conflicting edits/);
  assert.equal(a.entries[0].review,"One");
  assert.equal(b.entries[0].review,"Two");
  assert.equal(sig(store({...record})),sig(store({review:"Original",rating:3,title:"Example",id:"a",u:100})));
});
test("Known synced baseline combines independent fields and uses a fresh revision",()=>{
  const a=store({...record,review:"New review",u:120});
  const b=store({...record,rating:4,u:130});
  const merged=mergeForSync(a,b,store(),140);
  assert.deepEqual(merged.entries,[{...record,review:"New review",rating:4,u:140}]);
  assert.equal(a.entries[0].rating,3);
  assert.equal(b.entries[0].review,"Original");
  assert.deepEqual(mergeForSync(a,store({...b.entries[0],u:120}),store(),140).entries,merged.entries);
});
test("Known baseline refuses ambiguous changes to the same field and deletion versus edit",()=>{
  const a=store({...record,review:"One",u:110}),b=store({...record,review:"Two",u:120});
  assert.throws(()=>mergeForSync(a,b,store()),/Conflicting edits/);
  assert.throws(()=>mergeForSync(store(null,{a:115}),b,store()),/Conflicting edits/);
  assert.deepEqual(mergeForSync(store(null,{a:115}),store(),store()).entries,[]);
});
test("Known baseline protects an edited record against an unchanged copy with a higher clock",()=>{
  const a=store({...record,rating:5,u:99}),b=store();
  assert.deepEqual(mergeForSync(a,b,store(),101).entries,[{...a.entries[0],u:101}]);
});
test("Repair does not replace a concurrent manual edit",()=>{
  const repaired=store({...record,title:"Corrected",repairBase:100,u:130});
  const edited=store({...record,review:"Manual",u:110});
  assert.equal(mergeForSync(edited,repaired,store()).entries[0].review,"Manual");
});
test("Native backup imports keep separate dated viewing IDs; other membership dedup remains",()=>{
  const old={...record,kind:"film",watched:"2026-01-01",wl:false};
  const key=e=>[e.title,e.watched,e.wl].join("|");
  const seen=new Set([key(old)]), ids=new Set(["a"]);
  assert.equal(isImportDuplicate({...old,id:"b"},ids,seen,key,true),false);
  assert.equal(isImportDuplicate(old,ids,seen,key,true),true);
  assert.equal(isImportDuplicate({...old,id:"b"},ids,seen,key,false),true);
  for(const e of [{...old,id:"b",wl:true,watched:""},{...old,id:"b",watched:""}]) {
    assert.equal(isImportDuplicate(e,ids,new Set([key(e)]),key,true),true);
  }
});
test("Restore changes prior review versions, revives deleted IDs, and tombstones later items",()=>{
  const deleted={id:"gone",title:"Gone",u:1};
  const later={id:"later",title:"Later",u:201};
  const current=store({...record,review:"Changed",u:200},{gone:202},[{id:"l",name:"Later list",u:250}]);
  current.entries.push(later);
  const backup=store();
  backup.entries.push(deleted);
  const result=restoreSnapshot(current,backup,210);
  assert.equal(result.entries[0].review,"Original");
  assert.equal(result.entries[0].u,210);
  assert.equal(result.entries[1].id,"gone");
  assert.equal(result.tomb.gone,undefined);
  assert.equal(result.tomb.later,210);
  assert.equal(result.tomb.l,251);
  assert.equal(current.entries.length,2);
  assert.equal(current.tomb.gone,202);
});
test("Watched filters work on unique title summaries; latest TV status is independent of rating",()=>{
  const older=norm({id:"old",kind:"tv",title:"Show",tmdb:1,watched:"2025-01-01",status:"completed",rating:4,liked:true,fav:true,tags:["Old tag"]});
  const newer=norm({id:"new",kind:"tv",title:"Show",tmdb:1,watched:"2026-01-01",status:"watching",rating:0,tags:["New tag"]});
  const [row]=watchedTitles([older,newer]);
  assert.equal(row.id,"old");
  assert.equal(matchesFilter(row,"rating","4"),true);
  assert.equal(matchesFilter(row,"liked","yes"),true);
  assert.equal(matchesFilter(row,"fav","yes"),true);
  assert.equal(matchesFilter(row,"status","watching"),true);
  assert.equal(matchesFilter(row,"status","completed"),false);
  assert.equal(matchesFilter(row,"tags","New tag"),true);
  assert.ok(filterOptions("rating",[]).some(([v])=>v==="un"));
});
test("List filters can find credits from multiple viewings",()=>{
  const a=norm({id:"a",kind:"film",title:"Example",tmdb:1,watched:"2025-01-01",cast:["Actor A"],directors:["Director A"],rating:5});
  const b=norm({id:"b",kind:"film",title:"Example",tmdb:1,watched:"2026-01-01",cast:["Actor B"],directors:["Director B"]});
  const [row]=customTitles({items:[{kind:"film",title:"Example",tmdb:1}]},smartIndex([a,b]));
  assert.equal(matchesFilter(row,"cast","Actor B"),true);
  assert.equal(matchesFilter(row,"directors","Director B"),true);
});
