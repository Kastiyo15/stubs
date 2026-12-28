import { canonical } from "./merge.js";
const same = (a,b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const content = r => Object.fromEntries(Object.entries(r || {}).filter(([k])=>k!=="u"&&k!=="repairBase"));

// Restore the backed-up contents as fresh edits, not obsolete revisions.
// Later records are explicitly deleted so an older synced copy cannot resurrect
// them, while unchanged records keep their revisions and all unrelated tombs stay.
export function restoreSnapshot(current, backup, now=Date.now()) {
  const out = {entries:[],lists:[],tomb:{...current.tomb}};
  for(const collection of ["entries","lists"]) {
    const live = new Map(current[collection].map(r=>[r.id,r]));
    const ids = new Set(backup[collection].map(r=>r.id));
    for(const row of backup[collection]) {
      const previous=live.get(row.id);
      if(previous && same(content(previous),content(row))) out[collection].push(previous);
      else {
        const next=structuredClone(row);
        delete next.repairBase;
        next.u=Math.max(now,(Number(row.u)||0)+1,(Number(previous?.u)||0)+1,(Number(out.tomb[row.id])||0)+1);
        out[collection].push(next);
      }
      delete out.tomb[row.id];
    }
    for(const [id,row] of live) if(!ids.has(id)) out.tomb[id]=Math.max(now,(Number(row.u)||0)+1,(Number(out.tomb[id])||0)+1);
  }
  return out;
}
