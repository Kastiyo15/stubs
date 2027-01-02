// A read-only Diary projection. Never pass an episode row to a title editor,
// write it to the library, or count it as another watched title.
import { episodeHistory } from "./episode-dates.js";
import { diaryEntries, libraryRows, titleGroups } from "./library.js";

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
    const had = new Set();
    for (const { e, x, key } of dated.sort((a,b) => a.x.date.localeCompare(b.x.date) || a.x.s-b.x.s || a.x.n-b.x.n)) {
      out.push({ ...e, watched: x.date, rating: e.epr?.[key] || 0, review: e.eprev?.[key] || "",
        rewatch: had.has(key), episode: { season: x.s, number: x.n, date: x.date },
        diaryKey: JSON.stringify([e.id, x.s, x.n, x.date]) });
      had.add(key);
    }
  }
  return out;
}
let cache;
export function diaryRows(mode = "all") {
  const rows = libraryRows();
  if (cache?.rows !== rows) {
    const all = projectDiary(rows);
    cache = { rows, all, episodes: all.filter(e => !!e.episode), titles: all.filter(e => !e.episode) };
  }
  return cache[mode] || cache.all;
}
export const episodeLabel = e => e.episode ? "S" + e.episode.season + " E" + e.episode.number : "";
