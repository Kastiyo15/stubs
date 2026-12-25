import { franchiseWatchOrder } from "./franchise-watch-order.js";
export { franchiseReleaseOrder } from "./franchise-watch-order.js";
import { catalogueArtwork } from "../services/franchise-artwork.js";
import { catalogueLibraryMatches } from "./franchise-catalogue.js";
import { matchesTitle } from "./title-search-text.js";
import { GNAME } from "./genre-ids.js";
import { today } from "./format.js";
import { keyer } from "./library.js";
import { normItem, normList, rawFranchises } from "./lists.js";
import { customTitles, smartIndex } from "./smart-list-model.js";

// User-curated franchises share list membership, but completion is defined
// per title (a logged film or a TV show marked completed). No viewing is made
// by adding a member. Existing library identity rules distinguish media types
// and link legacy titles only where the title/year match is unambiguous.
export function franchiseProgress(list, rows, asOf = today(), identityPool = []) {
  const index = list.catalogue ? smartIndex(catalogueLibraryMatches(list, rows), list.items) : smartIndex(rows, [...list.items,...identityPool]);
  const order = franchiseWatchOrder(list);
  const rank = new Map(order.items.map((item,i)=>[item,i]));
  const seen = new Set();
  const titles = customTitles(list, index).filter(e => !seen.has(e.identity) && seen.add(e.identity)).sort((a,b)=>rank.get(list.items[a.itemIndex])-rank.get(list.items[b.itemIndex])).map((e,i) => {
    const item = list.items[e.itemIndex];
    const upcoming = !e.seen && (item.releaseDate ? item.releaseDate > asOf : item.year > Number(asOf.slice(0,4)));
    const group = index.groups.get(e.identity);
    const art = list.catalogue ? catalogueArtwork(item) : {};
    return { ...e, ...(list.catalogue ? {po:e.po || art.po || "", bd:e.bd || art.bd || ""} : {}), tmdb:item.tmdb || e.tmdb || 0, year:item.year || e.year, genres:e.genres.length ? e.genres : (item.gids || []).map(id=>GNAME[id]).filter(Boolean), ...(!e.originalLanguage && item.originalLanguage ? {originalLanguage:item.originalLanguage} : {}), ...(item.gids ? {gids:item.gids} : {}), ...(typeof item.adult === "boolean" ? {adult:item.adult} : {}), rank:i+1, ...(e.kind === "tv" && group?.diary.length ? {id:group.diary[0].id} : {}), upcoming, releaseDate: item.releaseDate || "", watchlisted: !!group?.all.some(x => x.wl) };
  });
  const released = titles.filter(e => !e.upcoming);
  const complete = released.filter(e => e.completed);
  const next = released.find(e => !e.completed) || null;
  const rated = released.filter(e => e.seen && e.rating > 0);
  return {
    titles, orderMode:order.mode, total: released.length, completed: complete.length,
    started: released.filter(e => e.seen).length,
    remaining: released.length - complete.length,
    percent: released.length ? Math.round(100 * complete.length / released.length) : 0,
    upcoming: titles.length - released.length,
    next,
    status: released.length && complete.length === released.length ? "completed" :
      released.some(e => e.seen) ? "in-progress" : "not-started",
    averageRating: rated.length ? rated.reduce((sum,e) => sum + e.rating,0) / rated.length : null,
    addable: released.filter(e => !e.seen && !e.watchlisted),
  };
}

export function mergeFranchiseItems(list, additions, rows = []) {
  const candidates = additions.filter(e => e?.title).map(normItem).filter(e => e.title);
  const key = keyer([...rows, ...list.items, ...candidates]);
  const have = new Set(list.items.map(key)), items = list.items.slice();
  let added = 0, skipped = 0, full = 0;
  for (const e of candidates) {
    const k = key(e);
    if (have.has(k)) { skipped++; continue; }
    if (items.length >= 500) { full++; continue; }
    have.add(k); items.push(e); added++;
  }
  return { list: normList({ ...list, items }), added, skipped, full };
}

export function filterFranchises(lists, rows, { query = "", filter = "all", sort = "recent", asOf = today() } = {}) {
  const q = query.trim().toLocaleLowerCase("en-GB");
  const pool = lists.filter(l=>!l.catalogue).flatMap(l=>l.items);
  return lists.map(l => ({ l, progress: franchiseProgress(l, rows, asOf, pool) }))
    .filter(({l,progress:p}) => (filter === "all" || p.status === filter) &&
      (!q || [l.name,l.desc].some(v => String(v||"").toLocaleLowerCase("en-GB").includes(q)) || p.titles.some(e=>matchesTitle(e,q))))
    .sort((a,b) => {
      const name = (x,y) => x.l.name.localeCompare(y.l.name,"en-GB",{sensitivity:"base",numeric:true});
      const rank = ({progress:p}) => ({"in-progress":0,"not-started":1,completed:2})[p.status] ?? 3;
      const left = ({progress:p}) => p.total ? p.total-p.completed : Infinity;
      const rating = ({progress:p}) => p.averageRating ?? -1;
      return Number(!!b.l.pinned)-Number(!!a.l.pinned) ||
        (sort === "name" ? 0 : sort === "name-desc" ? name(b,a) : sort === "size" ? b.progress.titles.length-a.progress.titles.length :
          sort === "progress" ? b.progress.percent-a.progress.percent :
          sort === "rating" ? rating(b)-rating(a) :
          sort === "remaining" ? left(a)-left(b) :
          sort === "priority" ? rank(a)-rank(b) || b.progress.percent-a.progress.percent : b.l.u-a.l.u) ||
        name(a,b);
    });
}

export const collectionItems = c => (c.parts || []).map(p => normItem({ ...p, tmdb: p.id, kind: "film", releaseDate: p.date }));

// For app views that render only one franchise, use the same identity pool as
// the overview, membership links and Smart List rules.
export const franchiseProgressFor = (list,rows,asOf=today()) =>
  franchiseProgress(list,rows,asOf,rawFranchises().flatMap(l=>l.items));

// Strict positional moves preserve every item and never mutate their source.
export function moveFranchiseItem(items,from,to) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from<0 || to<0 ||
      from>=items.length || to>=items.length || from===to) return null;
  const next=items.slice();
  next.splice(to,0,next.splice(from,1)[0]);
  return next;
}
