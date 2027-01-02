// A read-only Diary projection. Never pass an episode row to a title editor,
// write it to the library, or count it as another watched title.
import { episodeHistory } from "./episode-dates.js";
import { diaryEntries, keyer, libraryRows, titleGroups } from "./library.js";
import { episodeText } from "./recent-activity.js";
import { compareDiaryDates } from "./title-sort.js";

export function projectDiary(rows, mode = "all") {
  const library = rows.filter(e => !e.wl);
  const out = mode === "episodes" ? [] : diaryEntries(library);
  if (mode === "titles") return out;
  for (const group of titleGroups(library.filter(e => e.kind === "tv"), library).values()) {
    const seen = new Set(), dated = [];
    // Groups are ordered newest first; keep the actual record owning the date.
    for (const e of group) for (const x of episodeHistory(e)) {
      const key = x.s + "." + x.n, identity = key + " " + x.date;
      if (seen.has(identity)) continue;
      seen.add(identity);
      dated.push({ e, x, key });
    }
    const show = group[0].id;
    const had = new Set();
    for (const { e, x, key } of dated.sort((a,b) => a.x.date.localeCompare(b.x.date) || a.x.s-b.x.s || a.x.n-b.x.n)) {
      out.push({ ...e, watched: x.date, rating: e.epr?.[key] || 0, review: e.eprev?.[key] || "",
        rewatch: had.has(key), episode: { season: x.s, number: x.n, date: x.date }, dayKey: show + " " + x.date,
        diaryKey: JSON.stringify([e.id, x.s, x.n, x.date]) });
      had.add(key);
    }
  }
  return out;
}
// One row for a show's episodes on one day, in place of its first. A day with a single
// episode keeps its own row. The rating is their average, used only for sorting.
export function groupDays(rows) {
  const days = new Map(), out = [];
  for (const row of rows) {
    const day = row.episode && days.get(row.dayKey);
    if (day) { day.push(row); continue; }
    if (row.episode) days.set(row.dayKey, [row]);
    out.push(row);
  }
  return out.map(row => {
    const day = row.episode && days.get(row.dayKey);
    if (!day || day.length === 1) return row;
    const episodes = day.sort((a, b) => a.episode.season - b.episode.season || a.episode.number - b.episode.number), rated = episodes.filter(x => x.rating);
    const { episode, rewatch, ...show } = episodes[0];
    return { ...show, episodes, diaryKey: "day " + row.dayKey, rewatch: false, review: "", rating: rated.length ? rated.reduce((n, x) => n + x.rating, 0) / rated.length : 0 };
  });
}
// Each title once, by the last thing watched: a film, a whole show or a day of episodes.
export function recentTitles() {
  const seen = new Set(), key = keyer(libraryRows());
  return groupDays(diaryRows()).sort(compareDiaryDates("recent")).filter(e => !seen.has(key(e)) && seen.add(key(e)));
}
export const viewingsIn = rows => rows.reduce((n, e) => n + (e.episodes?.length || 1), 0);
let cache;
export function diaryRows(mode = "all") {
  const rows = libraryRows();
  if (cache?.rows !== rows) {
    const all = projectDiary(rows);
    cache = { rows, all, episodes: all.filter(e => !!e.episode), titles: all.filter(e => !e.episode) };
  }
  return cache[mode] || cache.all;
}
export const episodeLabel = e => e.episodes ? episodeText(e.episodes.map(x => ({ s: x.episode.season, n: x.episode.number }))) : e.episode ? "S" + e.episode.season + " E" + e.episode.number : "";
