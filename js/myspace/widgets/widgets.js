import {isId,shape,text,finite,dateUtc,parseBounded,bytes} from '../platform/contracts.js';
export function widgetKey(appId,widgetId) {
  if(!isId(appId)||!isId(widgetId))throw new TypeError('Invalid widget ID');
  return `myspace.shared.widget.v1.${appId}.${widgetId}`;
}
const stat=v=>shape(v,['label','value'])&&text(v.label,40)&&text(v.value,32);
const recent=v=>shape(v,['label','title'],['rating'])&&text(v.label,30)&&text(v.title,60)&&(!Object.hasOwn(v,'rating')||text(v.rating,8));
export function validateSnapshot(v,{appId,widgetId,now=Date.now()}={}) {
  if(!shape(v,['contractVersion','appId','widgetId','updatedAt','expiresAt','privacy','content'])||v.contractVersion!==1||!isId(v.appId)||!isId(v.widgetId)||!['public-safe','private'].includes(v.privacy)||appId!==undefined&&v.appId!==appId||widgetId!==undefined&&v.widgetId!==widgetId)return false;
  const u=dateUtc(v.updatedAt),e=dateUtc(v.expiresAt),c=v.content;
  if(!Number.isFinite(u)||!Number.isFinite(e)||u>now+300000||e<=u||!shape(c,[],['headline','progress','stats','trend','recent','note'])||!Object.keys(c).length)return false;
  return Object.entries(c).every(([k,x])=>({
    headline:stat,
    progress:v=>shape(v,['label','percent'])&&text(v.label,40)&&finite(v.percent)&&v.percent>=0&&v.percent<=100,
    stats:v=>Array.isArray(v)&&v.length>=1&&v.length<=3&&v.every(stat),
    trend:v=>Array.isArray(v)&&v.length>=2&&v.length<=60&&v.every(n=>finite(n)&&Math.abs(n)<=1e12),
    recent,
    note:v=>text(v,80)
  })[k](x)) && bytes(JSON.stringify(v))<=8192;
}
export function readWidget(storage,appId,widgetId,{enabled=false,allowPrivate=false,now=Date.now()}={}) {
  if(!enabled)return {ok:false,reason:'disabled'};
  try{
    const raw=storage.getItem(widgetKey(appId,widgetId));if(raw===null)return {ok:false,reason:'missing'};
    const r=parseBounded(raw,8192);
    if(!r.ok||!validateSnapshot(r.value,{appId,widgetId,now}))return {ok:false,reason:'invalid'};
    if(r.value.privacy==='private'&&!allowPrivate)return {ok:false,reason:'private-disabled'};
    return {ok:true,value:r.value,stale:dateUtc(r.value.expiresAt)<=now};
  }catch{return {ok:false,reason:'storage-unavailable'};}
}
// Producer instance is bound to declared IDs. Opt-in must be provided explicitly per write.
export function createWidgetPublisher({storage,appId,widgetId}) {
  const key=widgetKey(appId,widgetId);
  function remove(){try{storage.removeItem(key);return {ok:true};}catch{return {ok:false,reason:'remove-failed'};}}
  function publish(snapshot,{enabled=false,allowPrivate=false,now=Date.now()}={}){
    if(!enabled || snapshot?.privacy==='private'&&!allowPrivate){const r=remove();return r.ok?{ok:false,reason:'disabled'}:r;}
    if(!validateSnapshot(snapshot,{appId,widgetId,now}))return {ok:false,reason:'invalid'};
    try {
      const raw=JSON.stringify(snapshot),previous=readWidget(storage,appId,widgetId,{enabled:true,allowPrivate:true,now});
      if(previous.ok){
        const old=dateUtc(previous.value.updatedAt),next=dateUtc(snapshot.updatedAt);
        if(next<old||next===old&&JSON.stringify(previous.value)!==raw)return {ok:false,reason:'older-or-conflict'};
        if(next===old)return {ok:true,unchanged:true};
      }
      storage.setItem(key,raw);return {ok:true};
    }catch(e){return {ok:false,reason:e?.name==='QuotaExceededError'?'quota':'write-failed'};}
  }
  return Object.freeze({key,publish,remove});
}
