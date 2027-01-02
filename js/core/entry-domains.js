// Domain boundaries for the legacy diary record. Keep the v3 wire format
// intact; no lossy migration, re-keying or rewriting a user's diary on upgrade.
// Unknown fields are retained so newer or older clients can coexist.
const fields = Object.freeze({
  metadata: ["title","kind","year","tmdb","imdb","lbTitle","lbYear","genres","cast","castSource","directors","countries","languages","originalLanguage","runtime","bd","po","focus","availableSeasons","ns"],
  titleState: ["wl","fav","note","prio","upnext"],
  viewing: ["watched","rating","liked","rewatch","review","tags","tagColors","scores","gp","added","place","via","company"],
  progress: ["status","ongoing","seasons","eps","sn","epr","epd","eprev","sr","srev"],
  revision: ["id","u","repairBase"],
});
const ownership = new Map(Object.entries(fields).flatMap(([domain,keys])=>keys.map(k=>[k,domain])));
export function entryDomain(record, domain) {
  if (!Object.hasOwn(fields,domain)) throw Error("Unknown domain");
  return Object.fromEntries(fields[domain].filter(k=>Object.hasOwn(record,k)).map(k=>[k,record[k]]));
}
export function splitEntryDomains(record) {
  const result = Object.fromEntries([...Object.keys(fields),"extra"].map(k=>[k,{}]));
  for (const [key,value] of Object.entries(record || {})) {
    // defineProperty also retains unknown own keys like "__proto__" as data.
    Object.defineProperty(result[ownership.get(key)||"extra"],key,{value,enumerable:true,writable:true,configurable:true});
  }
  return result;
}
export function joinEntryDomains(parts) {
  return {
    ...parts.extra,...parts.metadata,...parts.titleState,...parts.viewing,...parts.progress,...parts.revision,
  };
}
export function patchEntryDomain(record, domain, patch) {
  if (!Object.hasOwn(fields,domain) || domain==="revision") throw Error("Unknown editable domain");
  const changes = Object.fromEntries(Object.entries(patch || {}).filter(([key])=>ownership.get(key)===domain));
  return {...record,...structuredClone(changes)};
}
