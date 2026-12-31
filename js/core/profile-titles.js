// The diary, the title list and the charts on a profile, worked out from the
// library on this device. The account does the same for a friend's page
// (supabase/migrations/202612280015_pro1.sql), so both read alike.
import { okDate, okRating } from "./validation.js";

export const SORTS = { newest: "Newest first", oldest: "Oldest first", rating: "Highest rated", title: "A to Z", release: "Newest release" };
export const STARS = [["", "Any rating"], ["5", "5 stars"], ["4", "4 stars and up"], ["3", "3 stars and up"], ["low", "Under 3 stars"]];
// What the choices on the page mean to stubs_person_titles.
export function titleFilter({ kind = "", year = "", stars = "", unseen = false, sort = "newest" } = {}) {
  return { sort, ...(kind && { kind }), ...(year && { year: String(year) }), ...(unseen && { unseen }), ...(stars === "low" ? { most: "2.5" } : stars && { least: stars }) };
}
const text = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const newest = (a, b) => text(b.watched || "", a.watched || "") || text(String(a.id), String(b.id));
const ORDERS = {
  oldest: (a, b) => text(a.watched || "9", b.watched || "9"), rating: (a, b) => (b.rating || 0) - (a.rating || 0),
  title: (a, b) => a.title.localeCompare(b.title), release: (a, b) => (Number(b.year) || 0) - (Number(a.year) || 0),
};
// rows: every viewing for a diary, or one row for each title.
export function pickTitles(rows, f = {}) {
  return rows.filter((e) => (!f.kind || e.kind === f.kind) && (!f.year || (e.watched || "").startsWith(f.year + "-")) &&
    (!f.least || e.rating >= Number(f.least)) && (!f.most || (e.rating > 0 && e.rating <= Number(f.most))))
    .sort((a, b) => ORDERS[f.sort]?.(a, b) || newest(a, b));
}
// titles: one row for each title, for the genres.
export function ownStats(viewings, titles, year = new Date().getFullYear()) {
  const months = Array(12).fill(0), ratings = Array(10).fill(0), years = new Set(), genres = new Map();
  let dated = 0;
  for (const e of viewings) {
    const day = okDate(e.watched), rating = okRating(e.rating);
    if (rating) ratings[Math.max(1, Math.min(10, Math.round(rating * 2))) - 1]++;
    if (!day) continue;
    dated++;
    years.add(Number(day.slice(0, 4)));
    if (Number(day.slice(0, 4)) === year) months[Number(day.slice(5, 7)) - 1]++;
  }
  for (const t of titles) for (const g of new Set(t.genres || [])) genres.set(g, (genres.get(g) || 0) + 1);
  return { dated, year, months, ratings, years: [...years].sort((a, b) => b - a), genres: [...genres].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, 4) };
}
