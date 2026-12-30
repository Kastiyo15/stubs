import { createMySpace } from "./bridge.js";
import { LS, CFG } from "../core/constants.js";
export const widgets = ["annual-progress","watchlist","recently-watched"];
export function widgetContents(entries, year = new Date().getFullYear()) {
  const logged = entries.filter(e => e && e.wl === false);
  const recent = logged.filter(e => typeof e.watched === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.watched) && typeof e.title === "string" && e.title.trim()).sort((a,b)=>b.watched.localeCompare(a.watched))[0];
  return {
    "annual-progress": {headline:{label:"Logs this year",value:String(logged.filter(e=>typeof e.watched==="string" && e.watched.startsWith(year+"-")).length)}},
    "watchlist": {headline:{label:"Watchlist",value:String(entries.filter(e=>e?.wl===true).length)}},
    ...(recent ? {"recently-watched":{recent:{label:"Recently watched",title:[...recent.title.trim()].slice(0,60).join("")}}} : {})
  };
}
let integration;
// `savedEntries` gives the saved diary: null when there is none, undefined when unsure.
export function initMySpace(savedEntries) {
  integration = createMySpace({appId:"stubs",widgets,dataKey:LS,configKey:CFG,accountId:()=>{try{const c=JSON.parse(localStorage.getItem(CFG)||"{}");return JSON.stringify([c.repo||"",c.path||"",!!c.token]);}catch{return ""; }},readContents:()=>{
    const entries=savedEntries(); return entries ? widgetContents(entries) : entries;
  }});
}
export function refreshMySpace(){integration?.refresh();}
export function mySpaceAccountChanged(){integration?.accountChanged();}
export function revokeWidgets(){return integration?.revoke();}
export function widgetSettingsHtml(){
  const labels={"annual-progress":"Annual log count","watchlist":"Watchlist count","recently-watched":"Most recently watched title"};
  const toggles=widgets.map(id=>'<label class="switch"><span>'+labels[id]+'</span><input id="myspace-widget-'+id+'" type="checkbox"'+(integration?.enabled(id)?' checked':'')+(!integration?.supported&&!integration?.enabled(id)?' disabled':'')+'></label>').join("");
  return '<section class="panel setsec"><h2>MySpace widgets</h2><p class="hint">Choose which diary summaries to share on this device. Off by default. MySpace also requires private-widget consent. Other same-origin pages can read shared snapshots.</p>'+toggles+'<p class="hint" id="myspace-widget-status" role="status">'+(integration?.supported?'Device-local only.':'Sharing requires HTTPS and Web Locks.')+'</p></section>';
}
