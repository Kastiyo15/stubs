// On equal timestamps keep the first copy. A deletion must be newer to win.
function merge(first, second) {
  const tomb = Object.assign({}, first.tomb);
  for (const id in second.tomb) tomb[id] = Math.max(tomb[id] || 0, second.tomb[id]);

  function mergeRecords(left = [], right = [], entries = false) {
    const latest = new Map();
    for (const record of (left || []).concat(right || [])) {
      if (!record?.id) continue;
      const previous = latest.get(record.id);
      if (!previous || prefer(record, previous, entries)) latest.set(record.id, record);
    }
    return [...latest.values()].filter((record) => !(tomb[record.id] > (entries && isRepair(record) ? record.repairBase : timestamp(record))));
  }

  return {
    entries: mergeRecords(first.entries, second.entries, true),
    lists: mergeRecords(first.lists, second.lists),
    tomb,
  };
}

const timestamp = (record) => Number(record.u) || 0;
// A metadata-only repair cannot supersede a manual edit or deletion received
// from another device after the revision on which that repair was based.
const isRepair = r => Number.isFinite(r.repairBase) && r.repairBase >= 0 && r.repairBase < timestamp(r);
function prefer(a, b, entries) {
  if (entries && isRepair(a) !== isRepair(b)) {
    const repaired = isRepair(a) ? a : b, manual = repaired === a ? b : a;
    if (timestamp(manual) > repaired.repairBase) return manual === a;
  }
  return timestamp(a) > timestamp(b);
}
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  return value;
}
const revision = (record) => JSON.stringify(canonical(record));

// Record order is irrelevant when deciding whether another sync is needed.
function sig(data) {
  return JSON.stringify([
    data.entries.map(revision).sort(),
    (data.lists || []).map(revision).sort(),
    Object.keys(data.tomb)
      .sort()
      .map((id) => id + ":" + data.tomb[id]),
  ]);
}

export { canonical, merge, sig };
