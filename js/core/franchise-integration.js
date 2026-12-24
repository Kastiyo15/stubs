import { applicableExclusions, candidateAllowed, discoveryPriority } from "./discover-preferences.js";
import { catalogueKey } from "./franchise-catalogue.js";
import { today } from "./format.js";
import { keyer } from "./library.js";
import { filterFranchises } from "./franchise-model.js";

// Membership uses a single identity pool across franchises and diary to
// avoid interpreting an ambiguous legacy title as two different linked films.
export function franchiseMembership(title, lists, rows, asOf = today()) {
  if (!title?.title) return [];
  const key = keyer([...rows,...lists.filter(l=>!l.catalogue).flatMap(l=>l.items),title]), identity = key(title), exact = catalogueKey(title);
  return filterFranchises(lists,rows,{asOf}).flatMap(({l,progress}) => {
    const member = progress.titles.find(e => l.catalogue ? !!exact && catalogueKey(l.items[e.itemIndex]) === exact : key(l.items[e.itemIndex]) === identity);
    return member ? [{l,progress,member}] : [];
  });
}

export const continuationKey = e => e?.tmdb > 0 ? e.kind + e.tmdb : "";

// Only the first incomplete released member of an in-progress franchise can
// be suggested. Discover additionally excludes already logged/saved titles.
export function franchiseContinuationCandidates(lists, rows, { kind = "both", excluded = new Set(), discover = false, asOf = today() } = {}) {
  // A legacy import is not catalogue progress, but don't recommend it
  // as a new title if standard library identity can already resolve it.
  const key = keyer([...rows,...lists.flatMap(l=>l.items)]), mine = new Set(rows.map(key));
  return filterFranchises(lists, rows, {filter:"in-progress", asOf}).filter(({progress:p}) => {
    const e = p.next;
    return e && (kind === "both" || e.kind === kind) && (!discover ||
      (!!continuationKey(e) && !e.seen && !e.watchlisted && !mine.has(key(e)) && !excluded.has(continuationKey(e)) && !e.adult));
  });
}

// No network is required by the model. Fresh metadata may be supplied by the
// caller for older saved items. Unknown hard-filter attributes cannot qualify.
export function continuationMetadata(e, metadata = {}) {
  return {
    ...e, ...metadata, kind:e.kind, tmdb:e.tmdb,
    releaseDate:metadata.releaseDate || e.releaseDate || "",
    originalLanguage:metadata.originalLanguage || e.originalLanguage || "",
    gids:Array.isArray(metadata.gids) ? metadata.gids : e.gids,
    adult:metadata.adult ?? e.adult,
  };
}

export function needsContinuationMetadata(e, policy, asOf = today()) {
  return (!e.releaseDate && (!e.year || e.year >= Number(asOf.slice(0,4)))) ||
    (policy?.language === "english" && !e.originalLanguage) ||
    (policy && applicableExclusions(policy,e.kind).length > 0 && !e.gids?.length);
}

export function franchiseContinuations(lists, rows, opts = {}) {
  const {discover = false, policy = null, metadata = () => ({}), asOf = today(), limit = 6} = opts;
  const options = franchiseContinuationCandidates(lists, rows, opts);
  const eligible = options.map(row=>({...row,next:continuationMetadata(row.progress.next,metadata(row.progress.next))}))
    .filter(({next:e}) => !discover || (!e.adult &&
      (e.releaseDate ? e.releaseDate <= asOf : e.year > 0 && e.year < Number(asOf.slice(0,4))) &&
      (!policy || (!needsContinuationMetadata(e,policy,asOf) && candidateAllowed(e,policy)))));
  if (discover && policy) eligible.sort((a,b)=>discoveryPriority(b.next,policy)-discoveryPriority(a.next,policy));
  // Unambiguous legacy membership can deduplicate a display suggestion
  // without becoming catalogue progress. Prefer the catalogue for an exact
  // overlap unless the user explicitly pinned a custom franchise.
  const identity = keyer([...rows,...lists.flatMap(l=>l.items)]), shown = new Map();
  for (const row of eligible) {
    const k = identity(row.next), prior = shown.get(k);
    if (!prior || (!prior.l.pinned && row.l.catalogue && !prior.l.catalogue)) shown.set(k,row);
  }
  return [...shown.values()].slice(0,limit);
}

export function franchiseStats(lists,rows,asOf=today()) {
  const all = filterFranchises(lists,rows,{asOf});
  return {
    tracked:all.length,
    completed:all.filter(x=>x.progress.status==="completed").length,
    inProgress:all.filter(x=>x.progress.status==="in-progress").length,
    notStarted:all.filter(x=>x.progress.status==="not-started").length,
    best:all.filter(x=>x.progress.averageRating!=null).sort((a,b)=>b.progress.averageRating-a.progress.averageRating ||
      b.progress.completed-a.progress.completed || a.l.name.localeCompare(b.l.name)).slice(0,3),
  };
}

// Index memberships once for all franchise-based Smart Lists in a render.
// Conditions must refer to the SAME franchise membership, not different
// franchises that happen to contain the same title.
export function franchiseRuleIndex(lists,rows,asOf=today()) {
  // Catalogue matching is strictly typed-ID based. Do not add catalogue
  // items to the legacy identity pool: that would silently link unlinked logs.
  const items=lists.filter(l=>!l.catalogue).flatMap(l=>l.items),key=keyer([...rows,...items]), byTitle=new Map(), exactByTitle=new Map();
  for (const {l,progress:p} of filterFranchises(lists,rows,{asOf})) {
    for (const e of p.titles) {
      const k=l.catalogue ? catalogueKey(l.items[e.itemIndex]) : key(l.items[e.itemIndex]);
      if (!k) continue;
      const map=l.catalogue ? exactByTitle : byTitle;
      if (!map.has(k)) map.set(k,[]);
      map.get(k).push({id:l.id,status:p.status,completed:e.completed,
        remaining:!e.completed&&!e.upcoming,upcoming:e.upcoming,
        next:p.next?.itemIndex===e.itemIndex});
    }
  }
  return {key,byTitle,exactByTitle,items};
}
export const usesFranchiseRules = r => !!(r.franchiseId || r.franchiseStatus || r.franchiseTitleStatus);
export function franchiseRuleMatches(e,rule,index) {
  if (!usesFranchiseRules(rule)) return true;
  return !!index && [...(index.byTitle.get(index.key(e)) || []), ...(index.exactByTitle?.get(catalogueKey(e)) || [])].some(m =>
    (!rule.franchiseId || m.id===String(rule.franchiseId)) &&
    (!rule.franchiseStatus || rule.franchiseStatus==="any" || m.status===rule.franchiseStatus) &&
    (!rule.franchiseTitleStatus || ["completed","remaining","upcoming","next"].includes(rule.franchiseTitleStatus) && m[rule.franchiseTitleStatus]));
}
