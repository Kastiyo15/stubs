import "./recovery-contract.js";
import { activeLibrary } from "../core/library-scope.js";
import { storeWriteStatus } from "../core/storage.js";
import { appState, syncState } from "../core/state.js";
import { dirty, syncing, syncOn } from "../services/sync.js";
let reporter, recovery="unknown", exportRequestedAt=null;
const exportKey="myspace.app.stubs.last-export-request.v1";
function metadata(){
  return {sync:storeWriteStatus(false)?"attention":!syncOn()?(activeLibrary?"offline":"local"):syncState.failed?"attention":navigator.onLine===false?"offline":syncing?"syncing":dirty?"pending":syncState.message.startsWith("Synced at ")?"synced":"unknown",recovery,exportRequestedAt};
}
function paint(result){
  const box=document.getElementById("recovery-share"),note=document.getElementById("recovery-share-status");
  if(!box||!note||!reporter)return;
  box.checked=reporter.enabled();box.disabled=!reporter.supported&&!box.checked;
  note.textContent=result&&!result.ok?"Status unavailable. Check browser storage and Web Locks.":box.checked?"Status sharing enabled on this device.":"Status sharing is off.";
}
export function initRecovery(){
  if(location.protocol==="file:")return;
  reporter=globalThis.MySpaceRecoveryStatus.reporter("stubs");
  try{const raw=localStorage.getItem(exportKey);if(raw&&Number.isFinite(Date.parse(raw))&&Date.parse(raw)<=Date.now())exportRequestedAt=new Date(raw).toISOString();}catch{}
  document.addEventListener("change",e=>{if(e.target.id==="recovery-share")reporter.change(e.target.checked,metadata).then(paint);});
  window.addEventListener("focus",publishRecovery);
  window.addEventListener("storage",e=>{if(e.key===null||e.key===globalThis.MySpaceRecoveryStatus.pref("stubs")){paint();publishRecovery();}});
}
export function publishRecovery(){
  // A secondary/stale tab must not overwrite the active writer's last report.
  if(reporter&&!storeWriteStatus(false))reporter.refresh(metadata).then(paint);
}
export function noteRecovery(value){recovery=value;publishRecovery();}
export function noteExport(){exportRequestedAt=new Date().toISOString();try{localStorage.setItem(exportKey,exportRequestedAt);}catch{}publishRecovery();}
export function recoverySettingsHtml(){
  return '<section class="panel setsec"><h2>Backup &amp; sync overview</h2><p class="hint">Share only sync state, recovery-copy availability and last export request with MySpace on this device. No diary entries or credentials are shared.</p><label class="switch"><span>Share backup and sync status</span><input id="recovery-share" type="checkbox"'+(reporter?.enabled()?' checked':'')+(!reporter?.supported&&!reporter?.enabled()?' disabled':'')+'></label><p class="hint" id="recovery-share-status" role="status">'+(reporter?.enabled()?'Status sharing enabled on this device.':'Status sharing is off.')+'</p></section>';
}
