import test from 'node:test';
import assert from 'node:assert/strict';
import { widgetContents } from '../js/myspace/stubs.js';
import { createMySpace } from '../js/myspace/bridge.js';
import { validateManifest, validateViewerMessage } from '../js/myspace/platform/contracts.js';
import { readFile } from 'node:fs/promises';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
const mock=()=>{
 const events={}, docEvents={}, sent=[], classes=new Set();
 const parent={postMessage:(m,o)=>sent.push([m,o])};
 globalThis.window={parent,addEventListener:(k,f)=>events[k]=f};
 globalThis.document={addEventListener:(k,f)=>docEvents[k]=f,documentElement:{dataset:{},classList:{add:k=>classes.add(k)}},getElementById:()=>null};
 globalThis.matchMedia=()=>({matches:false,addEventListener(){}});
 globalThis.location={protocol:'https:',hostname:'test.example',origin:'https://test.example'};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:async(name,cb)=>cb({name})}}});
 globalThis.localStorage=storage();
 return {events,docEvents,sent,classes,parent};
};
test('Stubs manifest and bounded diary summaries',async()=>{
 const m=JSON.parse(await readFile(new URL('../app.json',import.meta.url)));
 assert(validateManifest(m));
 const c=widgetContents([{wl:false,watched:'2026-01-01',title:'T'.repeat(70),review:'SECRET'},{wl:true,title:'Queue'}],2026);
 assert.equal(c['annual-progress'].headline.value,'1');assert.equal(c.watchlist.headline.value,'1');assert.equal(c['recently-watched'].recent.title.length,60);assert(!JSON.stringify(c).includes('SECRET'));
});
test('bridge requires exact source and origin; opt-in and removal',async()=>{
 const {events,docEvents,sent,classes,parent}=mock();
 const i=createMySpace({appId:'stubs',widgets:['watchlist'],readContents:()=>({watchlist:{headline:{label:'Watchlist',value:'4'}}}),dataKey:'stubs:v2'});
 await tick();const key='myspace.shared.widget.v1.stubs.watchlist';assert.equal(localStorage.getItem(key),null);
 const data={contractVersion:1,type:'myspace:init',appId:'stubs',sessionId:'12345678-1234-4234-8234-123456789abc'};
 events.message({data,source:parent,origin:'https://wrong.example'});events.message({data,source:{},origin:location.origin});assert.equal(sent.length,0);assert(!classes.has('myspace-embedded'));
 events.message({data,source:parent,origin:location.origin});assert.equal(sent[0][0].type,'myspace:ready');assert(validateViewerMessage(sent[0][0]));assert(classes.has('myspace-embedded'));
 docEvents.change({target:{id:'myspace-widget-watchlist',checked:true}});await tick();
 assert.equal(JSON.parse(localStorage.getItem(key)).privacy,'private');assert.equal(i.enabled("watchlist"),true);
 docEvents.change({target:{id:'myspace-widget-watchlist',checked:false}});await tick();assert.equal(localStorage.getItem(key),null);assert.equal(i.enabled("watchlist"),false);
});
test('Stubs stale baseline and second writer cannot persist',async()=>{
 const {events}=mock();let allow=false;
 navigator.locks.request=async(name,opts,cb)=>cb(allow?{}:null);
 const orig=JSON.stringify({entries:[],lists:[],tomb:{}});localStorage.setItem('stubs:v2',orig);
 const s=await import('../js/core/storage.js');const {appState}=await import('../js/core/state.js');
 // toast only touches DOM when persist rejects; provide a minimal toast target.
 document.querySelector=()=>({classList:{add(){},remove(){}},textContent:'',hidden:false});
 appState.store=s.loadStore();s.initStoreCoordination(()=>{},()=>{});await tick();assert(!s.canWriteStore());
 allow=true;events.focus();await tick();assert(s.canWriteStore());assert(s.persist());
 localStorage.setItem('stubs:v2',JSON.stringify({entries:[{id:'new'}],lists:[],tomb:{}}));
 assert(!s.canWriteStore());assert.match(s.storeWriteStatus(),/another tab/);events.pagehide();
});
