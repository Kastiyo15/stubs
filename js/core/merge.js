// On equal timestamps keep the first copy. A deletion must be newer to win.
function merge(first, second) {
  const tomb = Object.assign({}, first.tomb);
  for (const id in second.tomb) tomb[id] = Math.max(tomb[id] || 0, second.tomb[id]);

  function mergeRecords(left = [], right = []) {
    const latest = new Map();
    for (const record of (left || []).concat(right || [])) {
      if (!record?.id) continue;
      const previous = latest.get(record.id);
      if (!previous || timestamp(record) > timestamp(previous)) latest.set(record.id, record);
    }
    return [...latest.values()].filter((record) => !(tomb[record.id] > timestamp(record)));
  }

  return {
    entries: mergeRecords(first.entries, second.entries),
    lists: mergeRecords(first.lists, second.lists),
    tomb,
  };
}

const timestamp = (record) => Number(record.u) || 0;
const revision = (record) => record.id + ":" + timestamp(record);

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

export { merge, sig };
