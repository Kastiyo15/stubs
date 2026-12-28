// A synced baseline lets us distinguish independent edits from concurrent edits.
// Keep legacy merge semantics for initial syncs and metadata repairs; never
// silently select one of two different records with the same revision.
import { canonical, merge } from "./merge.js";

const same = (a,b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const fields = r => Object.fromEntries(Object.entries(r || {}).filter(([k]) => k !== "u" && k !== "repairBase"));
const rev = r => Number(r?.u) || 0;
const repair = r => Number.isFinite(r?.repairBase) && r.repairBase >= 0 && r.repairBase < rev(r);
const deleted = (store, id, row) => (store.tomb?.[id] || 0) > (repair(row) ? row.repairBase : rev(row));
const map = rows => new Map((rows || []).map(r => [r.id, r]));
const conflict = r => { throw new Error("Conflicting edits to “" + (r?.title || r?.name || "a record") + "”. Both copies are kept. Export both diaries before resolving."); };

export function mergeForSync(local, remote, baseline, now = Date.now()) {
  const result = merge(local, remote);
  for (const key of ["entries","lists"]) {
    const left = map(local[key]), right = map(remote[key]), base = map(baseline?.[key]);
    const merged = map(result[key]);
    for (const id of new Set([...left.keys(), ...right.keys(), ...base.keys()])) {
      const a = left.get(id), b = right.get(id), old = base.get(id);
      const da = deleted(local,id,a), db = deleted(remote,id,b);
      const aa = da ? undefined : a, bb = db ? undefined : b;
      if (aa && bb && rev(aa) === rev(bb) && !same(aa,bb) &&
          (!old || deleted(baseline,id,old) || repair(aa) || repair(bb))) conflict(aa);
      if (!baseline) continue;
      if (old && !deleted(baseline,id,old)) {
        const ca = !!aa && !same(fields(aa),fields(old));
        const cb = !!bb && !same(fields(bb),fields(old));
        // Missing without a tombstone is not a deletion.
        if (da && cb && !repair(bb)) conflict(bb);
        if (db && ca && !repair(aa)) conflict(aa);
        if (!aa || !bb || repair(aa) || repair(bb)) continue;
        if (ca !== cb) {
          const changed = ca ? aa : bb, other = ca ? bb : aa;
          // A clock-skewed changed record must not lose to an unchanged copy.
          merged.set(id,rev(changed) > rev(other) ? changed : {...changed,u:Math.max(now,rev(changed)+1,rev(other)+1)});
          continue;
        }
        if (!ca || !cb || same(fields(aa),fields(bb))) continue;
        const x = fields(aa), y = fields(bb), prev = fields(old), next = {...prev};
        for (const f of new Set([...Object.keys(x),...Object.keys(y),...Object.keys(prev)])) {
          const ac = !same(x[f],prev[f]), bc = !same(y[f],prev[f]);
          if (ac && bc && !same(x[f],y[f])) conflict(aa);
          if (ac || bc) {
            const v = ac ? x[f] : y[f];
            if (v === undefined) delete next[f]; else next[f] = v;
          }
        }
        merged.set(id,{...next,u:Math.max(now,rev(aa)+1,rev(bb)+1)});
      } else if (aa && bb && !same(fields(aa),fields(bb))) {
        // Both devices created the same identity independently since baseline.
        conflict(aa);
      }
    }
    result[key] = [...merged.values()];
  }
  return result;
}
