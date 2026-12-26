// Recovery status v1: strictly metadata-only, no private record access, no free-text fields.
(function(root){
'use strict';
const STATES=['local','pending','syncing','synced','offline','attention','unknown'];
const RECOVERY=['available','none','unknown','error'];
const idOk=id=>typeof id==='string'&&/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)&&id.length<=48;
const key=id=>'myspace.shared.recovery.v1.'+id;
const pref=id=>'myspace.app.'+id+'.recovery-sharing.v1';
const dateOk=(s,now)=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s&&Date.parse(s)<=now+300000;
function valid(v,id,now=Date.now()){
 if(!v||typeof v!=='object'||Array.isArray(v)||!idOk(id)||Object.keys(v).sort().join(',')!=='appId,contractVersion,exportRequestedAt,recovery,reportedAt,sync'||v.appId!==id||v.contractVersion!==1||!STATES.includes(v.sync)||!RECOVERY.includes(v.recovery)||!dateOk(v.reportedAt,now))return false;
 return v.exportRequestedAt===null||dateOk(v.exportRequestedAt,now)&&Date.parse(v.exportRequestedAt)<=Date.parse(v.reportedAt);
}
function read(storage,id,now=Date.now()){
 if(!idOk(id))return {ok:false,reason:'invalid'};
 try{const raw=storage.getItem(key(id));if(raw===null)return {ok:false,reason:'missing'};
 if(raw.length>1024)return {ok:false,reason:'invalid'};const v=JSON.parse(raw);if(!valid(v,id,now))return {ok:false,reason:'invalid'};
 const age=now-Date.parse(v.reportedAt);return {ok:true,value:v,stale:age>(['syncing','pending'].includes(v.sync)?300000:86400000)};
 }catch{return {ok:false,reason:'unavailable'};}
}
function reporter(id,{storage=()=>root.localStorage,locks=root.navigator?.locks,now=()=>Date.now()}={}){
 if(!idOk(id))throw Error('Invalid app ID');
 const supported=!!locks?.request,enabled=()=>{try{return storage().getItem(pref(id))==='yes';}catch{return false;}};
 const run=fn=>supported?locks.request('myspace-recovery-v1-'+id,fn).catch(()=>({ok:false})):Promise.resolve({ok:false});
 function write(data){
  const s=storage();
  if(!enabled()){if(s.getItem(key(id))!==null)s.removeItem(key(id));return {ok:true};}
  const time=now(),v={contractVersion:1,appId:id,reportedAt:new Date(time).toISOString(),sync:data.sync,recovery:data.recovery,exportRequestedAt:data.exportRequestedAt??null};
  if(!valid(v,id,time))return {ok:false};
  const old=read(s,id,time);
  if(old.ok){
   if(Date.parse(old.value.reportedAt)>time)return {ok:false};
   if(old.value.sync===v.sync&&old.value.recovery===v.recovery&&old.value.exportRequestedAt===v.exportRequestedAt&&time-Date.parse(old.value.reportedAt)<60000)return {ok:true};
  }
  s.setItem(key(id),JSON.stringify(v));return {ok:true};
 }
 const refresh=get=>run(()=>{try{return write(get());}catch{return {ok:false};}});
 async function change(value,get){
  if(value&&!supported)return {ok:false};
  const op=()=>{try{const s=storage();if(!value){s.removeItem(pref(id));s.removeItem(key(id));return {ok:true};}s.setItem(pref(id),'yes');return write(get());}catch{return {ok:false};}};
  return supported?run(op):op();
 }
 return {supported,enabled,refresh,change};
}
root.MySpaceRecoveryStatus=Object.freeze({key,pref,valid,read,reporter});
})(globalThis);
