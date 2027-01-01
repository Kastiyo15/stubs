import { PREFIX } from "./library-scope.js";
// User preferences are separate from diary, API credentials, caches, drafts
// and session filters. Keep the existing storage keys so upgrading is inert.
const rawKeys=new Set(["layout","wlayout","seenlayout","sort","wsort","seensort","lsort","collectionSort","franchiseSort",
  "gridColumns","watchColumns","watchedColumns","listDetailColumns","listColumns","motion","spoil","spoilstory","hidelevels","calendarmode"]);
const jsonKeys=new Set(["discoverPreferences","discoverKind","sections","hiddenCollections","followedFranchises",
  "smartLayout","customLayout","franchiseLayout","watchedPageSize","discoveryFeedback","nope","goals"]);
const rawPattern=/^(pageSize|watchSize):(grid|list|poster)$/;
const jsonPattern=/^(watchedPageSize|listPageSize):(grid|list|poster)$|^(listSort|franchiseOrder):.{1,512}$|^services-[A-Za-z]{2}$/;
const portable=key=>rawKeys.has(key)||jsonKeys.has(key)||rawPattern.test(key)||jsonPattern.test(key);
export const isJsonPreference=key=>jsonKeys.has(key)||jsonPattern.test(key);
export function readPreferenceRaw(key, fallback=null, storage) {
  try { return (storage??globalThis.localStorage)?.getItem(PREFIX+key) ?? fallback; } catch {return fallback;}
}
export function writePreferenceRaw(key,value,storage) {
  try {(storage??globalThis.localStorage).setItem(PREFIX+key,String(value));return true;}catch{return false;}
}
export function readPreference(key,fallback,storage) {
  try{return JSON.parse(readPreferenceRaw(key,null,storage))??fallback;}catch{return fallback;}
}
export function writePreference(key,value,storage) {
  try{return writePreferenceRaw(key,JSON.stringify(value),storage);}catch{return false;}
}
// The existing configuration blob remains compatible. This boundary keeps
// region/startup policy distinct from secrets and sync destination metadata.
export function splitConfiguration(config={}) {
  const {region,home,token,repo,path,tmdb,omdb,...extra}=config;
  return {preferences:{region,home},connection:{token,repo,path,tmdb,omdb},extra};
}
export function joinConfiguration(parts) {
  return {...parts.extra,...parts.connection,...parts.preferences};
}
// Portable read model for a later account service. Strict allowlist: never
// copy arbitrary stubs:* keys, cached metadata, credentials or in-flight drafts.
export function preferenceProfile(config={},storage) {
  const values={};
  try {
    storage ??= globalThis.localStorage;
    for(let i=0;i<storage.length;i++) {
      const full=storage.key(i);
      if(!full?.startsWith(PREFIX)) continue;
      const key=full.slice(PREFIX.length);
      if(!portable(key)) continue;
      const value=storage.getItem(full);
      if(typeof value!=="string"||value.length>200000) continue;
      if(isJsonPreference(key)) {
        try {values[key]=JSON.parse(value);}catch{}
      } else values[key]=value;
    }
  } catch {}
  const {preferences}=splitConfiguration(config);
  return {version:1,settings:preferences,values};
}
// Fill in preferences a library does not have yet, or replace them all on request. The same allowlist applies on
// the way in, so a stored profile can never write any other key.
export function applyPreferenceProfile(profile,prefix,storage=globalThis.localStorage,replace=false) {
  for(const [key,value] of Object.entries(profile?.values||{})) {
    if(!portable(key)||(!replace&&storage.getItem(prefix+key)!==null)) continue;
    const json=isJsonPreference(key), text=json?JSON.stringify(value):value;
    if(typeof text==="string"&&text.length<=200000) storage.setItem(prefix+key,text);
  }
}
