// Preview only: the caller decides which entries to update.
import { completedSeasonProgress, fmtSeasons, parseSeasons } from "./progress.js";

export function planCompletedSeasons(entries, catalogOf = () => null) {
  const candidates = [], unknown = [];
  for (const e of entries) {
    if (e.kind !== "tv" || e.wl || e.status !== "completed") continue;
    const current = parseSeasons(e.seasons);
    const data = catalogOf(e);
    const done = completedSeasonProgress(e, data);
    const added = [...parseSeasons(done.seasons)].filter(n => !current.has(n));
    if (!added.length) {
      if (!current.size && !e.ns && !e.availableSeasons?.length && !data?.seasons?.length) unknown.push(e);
      continue;
    }
    // An existing episode/season history may be deliberate. Never select
    // it by default and do not change already watched seasons or dates.
    const explicit = !!(current.size || Object.keys(e.eps || {}).length ||
      Object.keys(e.sn || {}).length || Object.keys(e.epd || {}).length);
    const sn = { ...e.sn };
    for (const n of added) if (done.sn[n]) sn[n] = done.sn[n];
    candidates.push({ id: e.id, title: e.title, year: e.year, watched: e.watched,
      revision: e.u, added, explicit, patch: { seasons: fmtSeasons(new Set([...current, ...added])), sn } });
  }
  return { candidates, unknown };
}
