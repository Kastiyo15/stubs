// Identity is stable across individual viewings, watchlist members and TV
// snapshots. Unlinked records only join a unique linked title/year match.
export const titleKey = e => e.kind + "|" + e.title.trim().toLowerCase() + "|" + (e.year || 0);
export function keyer(list) {
  const m = new Map();
  for (const e of list) if (e.tmdb) {
    const k=titleKey(e);
    if (!m.has(k)) m.set(k,new Set());
    m.get(k).add(e.tmdb);
  }
  return e => {
    const ids=m.get(titleKey(e)), id=e.tmdb||(ids?.size===1?[...ids][0]:0);
    return id ? e.kind+"|#"+id : titleKey(e);
  };
}
export function newestFirst(a,b) {
  return b.watched.localeCompare(a.watched)||(b.added||0)-(a.added||0)||
    (b.u||0)-(a.u||0)||String(a.id).localeCompare(String(b.id));
}
export const isCompleted=e=>!e.wl&&(e.kind==="film"||e.status==="completed");

const plainName = (t) => t.kind + "|" + String(t.title || "").trim().toLowerCase() + "|" + (Number(t.year) || "");
// Answers "have I seen this?" for any number of titles after one look through
// the library. A show still being watched counts as not seen.
export function seenCheck(library) {
  const seen = new Set();
  for (const e of library) if (!e.wl && e.status !== "watching") { seen.add(plainName(e)); if (e.tmdb) seen.add(e.kind + "#" + e.tmdb); }
  return (t) => (t.tmdb ? seen.has(t.kind + "#" + t.tmdb) : false) || seen.has(plainName(t));
}
