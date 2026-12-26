// Runtime validation for the INF-1 v1 contracts. JSON schemas remain the interchange specification.
export const VERSION = '1.0.0';
export const CONTRACT_VERSION = 1;
export const isId = v => typeof v === 'string' && v.length <= 48 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(v);
export const isPlain = v => v !== null && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
export const text = (v,n) => typeof v === 'string' && v.length > 0 && [...v].length <= n;
export const bytes = v => new TextEncoder().encode(v).length;
export const finite = v => typeof v === 'number' && Number.isFinite(v);
export function shape(o, required, optional=[]) {
  return isPlain(o) && required.every(k => Object.hasOwn(o,k)) && Object.keys(o).every(k => required.includes(k) || optional.includes(k));
}
export function dateUtc(v) {
  if(typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(v)) return NaN;
  const n=Date.parse(v);
  // Reject normalized impossible dates (e.g. February 30).
  return Number.isFinite(n) && new Date(n).toISOString().slice(0,19) === v.slice(0,19) ? n : NaN;
}
export function parseBounded(raw,max) {
  if(typeof raw!=='string'|| bytes(raw)>max) return {ok:false,reason:'size-or-type'};
  try { return {ok:true,value:JSON.parse(raw)}; } catch { return {ok:false,reason:'invalid-json'}; }
}
export function validateManifest(m) {
  if(!shape(m,['contractVersion','id','name','description','version','entry','icon','category','capabilities','widgets'],['accent'])) return false;
  const c=m.capabilities, w=m.widgets;
  return m.contractVersion===1 && isId(m.id) && text(m.name,40) && text(m.description,120)
    && typeof m.version==='string' && /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(m.version)
    && ['./','index.html'].includes(m.entry) && isId(m.icon) && isId(m.category)
    && (!Object.hasOwn(m,'accent') || typeof m.accent==='string' && /^#[0-9a-f]{6}$/i.test(m.accent))
    && shape(c,['embedded','viewerProtocol','offline','localWidgets']) && Object.values(c).every(v=>typeof v==='boolean')
    && (!c.viewerProtocol||c.embedded) && Array.isArray(w) && w.length<=12 && w.every(isId) && new Set(w).size===w.length && c.localWidgets===(w.length>0);
}
export function resolveEntry(base,manifest,expectedId) {
  if(!validateManifest(manifest)||manifest.id!==expectedId) return null;
  try {
    const b=new URL(base);
    if(!(b.protocol==='https:' || b.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(b.hostname)) || b.username||b.password||b.search||b.hash||!b.pathname.endsWith('/')) return null;
    const u=new URL(manifest.entry,b);
    return u.origin===b.origin&&u.pathname.startsWith(b.pathname)?u.href:null;
  } catch {return null;}
}
export function validateViewerMessage(m) {
  const types={'myspace:init':[],'myspace:ready':[],'myspace:close':[],'myspace:widget-changed':['widgetId'],'myspace:navigate':['routeId']};
  if(!isPlain(m)||typeof m.type!=='string'||!Object.hasOwn(types,m.type)) return false;
  const extra=types[m.type];
  return shape(m,['contractVersion','type','appId','sessionId',...extra]) && m.contractVersion===1 && isId(m.appId)
    && typeof m.sessionId==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(m.sessionId)
    && extra.every(k=>isId(m[k])) && bytes(JSON.stringify(m))<=2048;
}
// Validate the transport context as well as the message. The caller owns session lifecycle.
export function checkViewerEvent(event,{origin,source,appId,sessionId,receiver,widgets=[],routes=[]}) {
  if(!source || typeof origin!=='string'|| !origin || origin==='null'||origin==='*'||event.origin!==origin||event.source!==source) return false;
  const m=event.data;
  if(!validateViewerMessage(m)||m.appId!==appId||m.sessionId!==sessionId)return false;
  if(receiver==='hub') return ['myspace:ready','myspace:close'].includes(m.type)||m.type==='myspace:widget-changed'&&widgets.includes(m.widgetId);
  if(receiver==='child') return m.type==='myspace:init'||m.type==='myspace:navigate'&&routes.includes(m.routeId);
  return false;
}
