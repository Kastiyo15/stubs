import { searchText } from "./discover-search-ranking.js";
import { tally, watchedTitles } from "./library.js";
import { normalizeCollectionRef } from "./collection-model.js";

export const selectedScore = value => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? String(Math.min(10, Math.round(n * 2) / 2)) : "";
};

// Rank distinct watched titles, not repeated diary viewings. A small prior
// prevents single-film cameos from outranking consistently well-rated people.
export function topPickerPeople(rows, field, limit = 10) {
  const titles = watchedTitles(rows).map(e => ({...e, [field]:field === "cast" ? e.cast.slice(0,8) : e[field]}));
  const stats = tally(titles, field);
  const rated = titles.filter(e=>e.rating>0);
  const prior = rated.length ? rated.reduce((sum,e)=>sum+e.rating,0)/rated.length : 0;
  return stats.map(p=>({...p,weight:(p.sum+2*prior)/(p.r+2)}))
    .sort((a,b)=>Number(b.r>0)-Number(a.r>0)||b.weight-a.weight||b.r-a.r||b.n-a.n||a.name.localeCompare(b.name))
    .slice(0,limit).map(p=>({name:p.name,meta:p.r ? (p.sum/p.r).toFixed(1)+"★ · "+p.r+(p.r===1?" rated title":" rated titles") : p.n+" watched"}));
}
export function groupMatches(group, query) {
  const q = searchText(query);
  return !q || [group.name,...(group.items||group.parts||[]).map(c=>c.title)].some(s=>searchText(s).includes(q));
}
export function collectionChoice(row) {
  if (row?.adult) return null;
  const ref=normalizeCollectionRef(row);
  return ref?.name ? {...ref,groupType:"collection"} : null;
}
export const groupKey = group => (group.groupType === "collection" ? "c:" : "f:")+group.id;
export function combineGroups(local, remote, query, limit=10) {
  const by = new Map();
  for (const c of [...local.filter(g=>groupMatches(g,query)),...remote]) {
    if (!c?.name) continue;
    const key = groupKey(c);
    if (!by.has(key)) by.set(key,c);
    else if (!by.get(key).po && c.po) by.set(key,{...by.get(key),po:c.po});
  }
  const q=searchText(query), rank=c=>!q?0:searchText(c.name)===q?3:searchText(c.name).startsWith(q)?2:searchText(c.name).includes(q)?1:0;
  return [...by.values()].sort((a,b)=>rank(b)-rank(a)).slice(0,limit);
}
