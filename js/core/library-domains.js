import { keyer, newestFirst, isCompleted } from "./title-identity.js";
import { okDate } from "./validation.js";
import { entryDomain } from "./entry-domains.js";

// Projection over normalized legacy rows. Title state, history and TV progress
// have independent indexes and record identities; none is inferred from the
// highest-rated viewing. Historical progress stays with its own viewing.
export function buildLibraryDomains(records, identityPool=records) {
  const key = keyer(identityPool===records ? records : identityPool.concat(records));
  const groups=new Map(), byId=new Map(), titles=new Map(), history=new Map(), watchlist=new Map(), tvProgress=new Map();
  const viewings=[], watched=[], saved=[];
  for (const row of records) {
    const id=String(row.id), k=key(row);
    byId.set(id,row);
    if (!groups.has(k)) groups.set(k,[]);
    groups.get(k).push(row);
    if(row.wl) saved.push(row);
    else {
      watched.push(row);
      if(okDate(row.watched)) viewings.push(row);
    }
  }
  for(const [k, rows] of groups) {
    const logs=rows.filter(r=>!r.wl).sort(newestFirst);
    const members=rows.filter(r=>r.wl).sort((a,b)=>(b.added||0)-(a.added||0)||newestFirst(a,b));
    const dated=logs.filter(r=>okDate(r.watched));
    const latest=logs[0], representative=latest||members[0];
    const metadata=entryDomain(representative,"metadata");
    titles.set(k,{key:k, metadata, watched:!!latest, watchlisted:!!members.length,
      favourite:logs.some(r=>r.fav), liked:logs.some(r=>r.liked),
      completed:!!latest&&isCompleted(latest), latestId:latest?.id||null,
      recordIds:rows.map(r=>r.id)});
    history.set(k,{viewings:dated,undated:logs.filter(r=>!okDate(r.watched)),latest});
    if(members.length) watchlist.set(k,members);
    if(latest?.kind==="tv") tvProgress.set(k,{
      recordId:latest.id, current:entryDomain(latest,"progress"), row:latest,
    });
  }
  return {key,byId,titles,history,watchlist,tvProgress,viewings,watched,saved};
}
