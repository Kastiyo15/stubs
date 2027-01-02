// A TV start is progress, not a dated whole-show viewing.
import { canBeWatchedOn, datesOf, setDates } from "./episode-dates.js";
import { okRating } from "./validation.js";
import { airedEp, epDone, epProgress, epToggle, fmtSeasons, parseSeasons } from "../features/progress.js";

export function freshTvProgress() {
  return { status: "watching", ongoing: true, seasons: "", eps: {}, sn: {}, epr: {}, epd: {}, sr: {}, srev: {} };
}

export function nextLogEpisode(entry, catalog) {
  if (catalog?.seasons?.length) {
    const next = epProgress({ ...entry, eps: entry.eps || {}, sn: entry.sn || {} }, catalog).next;
    return next ? { season: next.s, episode: next.e } : null;
  }
  const selected = parseSeasons(entry.seasons);
  let season = 1, episode = 1;
  while (selected.has(season) && season < 60) season++;
  while ((entry.eps?.[season] || []).includes(episode) && episode < 500) episode++;
  return { season, episode };
}

export function logTvEpisode(entry, request, catalog = null) {
  const season = Number(request.season), episode = Number(request.episode), date = request.date;
  if (!Number.isInteger(season) || season < 1 || season > 60 ||
      !Number.isInteger(episode) || episode < 1 || episode > 500)
    return { error: "Choose a valid season and episode number." };
  if (!canBeWatchedOn(date)) return { error: "Choose a viewing date that isn't in the future." };
  const known = catalog?.seasons?.find(s => s.n === season), item = known?.eps.find(x => x.e === episode);
  if ((known && !item) || (catalog?.seasons?.length && !known))
    return { error: "That episode isn't in the loaded episode list." };
  if (item && (!airedEp(item) || (item.d && item.d > date)))
    return { error: "That episode had not aired on this date." };
  const out = {
    ...entry, eps: structuredClone(entry.eps || {}), sn: { ...entry.sn },
    epr: { ...entry.epr }, epd: { ...entry.epd }, sel: parseSeasons(entry.seasons),
  };
  if (!epDone(out, out.sel, season, episode)) {
    if (known) epToggle(out, known, episode);
    else out.eps[season] = [...new Set([...(out.eps[season] || []), episode])].sort((a,b) => a-b);
  }
  setDates(out, season, episode, [...datesOf(out, season, episode), date]);
  const rating = okRating(request.rating);
  if (rating) out.epr[season + "." + episode] = rating;
  out.seasons = fmtSeasons(out.sel);
  delete out.sel;
  return { entry: out };
}
