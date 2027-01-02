import { epProgress } from "../features/progress.js";
// Shows being watched now, the most recently watched first. An episode counts on
// the day it was watched, so ticking one moves its show up without a new viewing.
import { episodeHistory } from "./episode-dates.js";
import { okDate } from "./validation.js";

const later = (a, b) => (a > b ? a : b);
// The newest date among a show's viewings and their dated episodes, or "".
export const lastWatched = (viewings) => viewings.reduce((last, e) => later(later(last, okDate(e.watched) || ""), episodeHistory(e)[0]?.date || ""), "");

// -> [{ row, last }]. Shows last watched on the same day go by the latest change.
export const hasNewEpisodes = (row, catalog) => row.status === "caught" && !!catalog?.seasons?.length && !!epProgress({ ...row, eps: row.eps || {}, sn: row.sn || {} }, catalog).next;

export function watchingNow({ tvProgress, history }, catalogue = () => null) {
  return [...tvProgress].filter(([, p]) => p.row.status === "watching" || hasNewEpisodes(p.row, catalogue(p.row)))
    .map(([key, p]) => ({ row: p.row, last: lastWatched([...history.get(key).undated, ...history.get(key).viewings]) }))
    .sort((a, b) => b.last.localeCompare(a.last) || (b.row.u || 0) - (a.row.u || 0) || a.row.title.localeCompare(b.row.title));
}
