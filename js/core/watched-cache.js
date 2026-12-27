import { norm, watchedTitles } from "./library.js";

// Writes replace records (including deferred imports); keep a snapshot of
// references rather than just array identity or a timestamp to catch each edit.
export function recordSnapshot(rows) {
  return rows.map(row=>({row,u:row.u}));
}
export function sameRecords(rows, snapshot) {
  return rows.length === snapshot.length && rows.every((row,i)=>row===snapshot[i].row && row.u===snapshot[i].u);
}
export function createWatchedCache(build = rows => watchedTitles(rows.map(norm))) {
  let before = [], pool = null;
  return rows => {
    if (pool && sameRecords(rows,before)) return pool;
    pool = build(rows);
    before = recordSnapshot(rows);
    return pool;
  };
}

// Only a small set of choices is rendered in the people filter, even when a
// library contains tens of thousands of credited actors.
export function createFilterChoiceSearch(options) {
  const indexed = options.map(([value,label])=>({value,label,key:label.toLowerCase()}));
  return (query, limit=40) => {
    const q=String(query||"").trim().toLowerCase();
    const matches=[];
    let count=0;
    for(const row of indexed) {
      if(q&&!row.key.includes(q)) continue;
      count++;
      if(matches.length<limit) matches.push([row.value,row.label]);
    }
    return {matches,count};
  };
}
