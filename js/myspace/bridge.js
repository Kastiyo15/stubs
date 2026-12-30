import { checkViewerEvent } from "./platform/contracts.js";
import { createWidgetPublisher, readWidget } from "./widgets/widgets.js";

// Same-origin, device-local integration. Never give the parent access to app state.
export function createMySpace({appId, widgets, readContents, dataKey, configKey, accountId}) {
  const consentKey = "myspace.app." + appId + ".widgets.v1";
  const hosted = location.protocol === "https:" || (location.protocol === "http:" && ["localhost","127.0.0.1","[::1]"].includes(location.hostname));
  const origin = hosted ? location.origin : null;
  const supported = hosted && !!navigator.locks?.request;
  let session = null, queued = false, status = "";
  const enabled = widgetId => { try { return localStorage.getItem(consentKey+"."+widgetId) === "yes"; } catch { return false; } };
  const anyEnabled = () => widgets.some(enabled);
  let account = accountId?.();
  const notify = widgetId => {
    if (session) window.parent.postMessage({contractVersion:1,type:"myspace:widget-changed",appId,sessionId:session,widgetId}, origin);
  };
  function paint() {
    const note = document.getElementById("myspace-widget-status");
    for(const widgetId of widgets) {
      const box = document.getElementById("myspace-widget-"+widgetId);
      if(box) { box.checked = enabled(widgetId); box.disabled = !supported && !box.checked; }
    }
    if (note) note.textContent = status || (!supported ? "Sharing requires HTTPS and a browser with Web Locks." : anyEnabled() ? "Sharing enabled on this device." : "Sharing is off.");
  }
  function refresh() {
    if (!supported || queued) return;
    queued = true;
    navigator.locks.request("myspace.widgets.v1." + appId, () => {
      queued = false;
      let contents = null;
      try {
        const consent = anyEnabled();
        if (consent) { try { contents = readContents(); } catch { contents = null; } }
        // This tab may not have the latest, so leave what is shared alone.
        if (contents === undefined) return paint();
        const now = Date.now();
        let failed = false;
        for (const widgetId of widgets) {
          const publisher = createWidgetPublisher({storage:localStorage,appId,widgetId});
          const content = contents?.[widgetId];
          const old = readWidget(localStorage,appId,widgetId,{enabled:true,allowPrivate:true,now});
          if (!enabled(widgetId) || !content) {
            const exists = localStorage.getItem(publisher.key) !== null;
            if (exists) { if (publisher.remove().ok) notify(widgetId); else failed = true; }
            continue;
          }
          if (old.ok && !old.stale && now-Date.parse(old.value.updatedAt)<3600000 && JSON.stringify(old.value.content)===JSON.stringify(content)) continue;
          const result = publisher.publish({contractVersion:1,appId,widgetId,updatedAt:new Date(now).toISOString(),expiresAt:new Date(now+86400000).toISOString(),privacy:"private",content},{enabled:true,allowPrivate:true,now});
          if (result.ok) { if (!result.unchanged) notify(widgetId); } else failed = true;
        }
        status = failed ? "Could not update every widget. Check browser storage." : consent ? contents ? "Sharing enabled on this device." : "Sharing enabled; no eligible saved data." : "Sharing is off.";
      } catch { status = "Widget storage is unavailable."; }
      paint();
    }).catch(() => { queued=false; status="Widget storage is unavailable."; paint(); });
  }
  async function change(widgetId, value) {
    if(!widgets.includes(widgetId)) return;
    if (value && !supported) { paint(); return; }
    try {
      const set = () => {
        if (value) localStorage.setItem(consentKey+"."+widgetId,"yes");
        else {
          localStorage.removeItem(consentKey+"."+widgetId);
          const p = createWidgetPublisher({storage:localStorage,appId,widgetId});
          if (!p.remove().ok) throw Error("Could not remove snapshot");
          notify(widgetId);
        }
      };
      if (supported) await navigator.locks.request("myspace.widgets.v1."+appId,set);
      else set();
      status = ""; refresh();
    } catch { status="Could not change widget sharing. Check browser storage."; }
    paint();
  }
  function accountChanged() {
    if(!accountId) return;
    const next = accountId();
    if(next===account) return;
    account=next;
    for(const id of widgets) change(id,false);
  }
  // Consent belongs to one library; opening another must ask again.
  const revoke = () => Promise.all(widgets.map(id => change(id,false)));
  if (origin && window.parent !== window) window.addEventListener("message", event => {
    const msg = event.data;
    if (msg?.type !== "myspace:init" || !checkViewerEvent(event,{origin,source:window.parent,appId,sessionId:msg.sessionId,receiver:"child"})) return;
    session = msg.sessionId;
    document.documentElement.classList.add("myspace-embedded");
    window.parent.postMessage({contractVersion:1,type:"myspace:ready",appId,sessionId:session},origin);
    refresh();
  });
  document.addEventListener("change", e => { if(e.target.id?.startsWith("myspace-widget-")) change(e.target.id.slice("myspace-widget-".length),e.target.checked); });
  document.addEventListener("visibilitychange", () => { if(!document.hidden) refresh(); });
  window.addEventListener("focus",refresh);
  window.addEventListener("storage",e => { if(e.key===configKey) accountChanged(); if(e.key===null || e.key===dataKey || e.key?.startsWith(consentKey+".")) { paint(); refresh(); } });
  refresh();
  return {enabled, supported, refresh, paint, accountChanged, revoke};
}
