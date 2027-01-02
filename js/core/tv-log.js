// A TV start is progress, not a dated whole-show viewing.
import { canBeWatchedOn, datesOf, setDates } from "./episode-dates.js";
import { okDate, okRating } from "./validation.js";
import { contiguousEpisodes, airedEp, epDone, epProgress, epToggle, fmtSeasons, parseSeasons } from "../features/progress.js";

export function freshTvProgress() {
  return { status: "watching", ongoing: true, seasons: "", eps: {}, sn: {}, epr: {}, epd: {}, eprev: {}, sr: {}, srev: {} };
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
  const alreadyWatched = epDone({ ...entry, eps: entry.eps || {} }, parseSeasons(entry.seasons), season, episode);
  const dated = request.recordDate !== false, previous = request.previousDate;
  if (previous && (!alreadyWatched || !datesOf(entry, season, episode).includes(previous))) return { error: "This viewing date no longer exists." };
  if (!dated && !alreadyWatched) return { error: "A new episode needs a viewing date." };
  if (previous && dated && previous !== date && datesOf(entry, season, episode).includes(date)) return { error: "This episode already has a viewing on that date." };
  if (dated && !canBeWatchedOn(date)) return { error: "Choose a viewing date that isn't in the future." };
  const known = catalog?.seasons?.find(s => s.n === season), item = known?.eps.find(x => x.e === episode);
  if (!alreadyWatched && ((known && !item) || (catalog?.seasons?.length && !known)))
    return { error: "That episode isn't in the loaded episode list." };
  if (item && (!alreadyWatched || (dated && date !== previous)) && (!airedEp(item) || (dated && okDate(item.d) && item.d > date)))
    return { error: "That episode had not aired on this date." };
  const out = {
    ...entry, eps: structuredClone(entry.eps || {}), sn: { ...entry.sn },
    epr: { ...entry.epr }, epd: { ...entry.epd }, eprev: { ...entry.eprev }, sel: parseSeasons(entry.seasons),
  };
  if (!epDone(out, out.sel, season, episode)) {
    if (known && !catalog?.partial) epToggle(out, known, episode);
    else out.eps[season] = [...new Set([...(out.eps[season] || []), episode])].sort((a,b) => a-b);
  }
  if (dated) setDates(out, season, episode, [...datesOf(out, season, episode).filter(d => d !== previous), date]);
  const rating = okRating(request.rating);
  if (rating) out.epr[season + "." + episode] = rating;
  else if (request.replaceRating) delete out.epr[season + "." + episode];
  if (typeof request.review === "string") {
    const review = request.review.trim().slice(0, 2000).toWellFormed(), key = season + "." + episode;
    if (review) out.eprev[key] = review; else delete out.eprev[key];
  }
  if (!alreadyWatched && out.status === "caught") { out.status = "watching"; out.ongoing = true; }
  out.seasons = fmtSeasons(out.sel);
  delete out.sel;
  return { entry: reconcileTvSeasons(out, catalog) };
}

// A catalogue can be incomplete (failed lookups, old metadata, announced
// seasons). Never infer a finished series from an incomplete list.
export function tvCompletion(entry, catalog) {
  if (!catalog?.seasons?.length || catalog.partial) return null;
  const listed = new Set(catalog.seasons.filter(s => s.eps?.length).map(s => s.n));
  const known = entry.availableSeasons?.length ? entry.availableSeasons :
    Array.from({ length: Math.min(60, Math.max(0, Number(entry.ns) || 0)) }, (_, i) => i + 1);
  if (known.some(n => !listed.has(n)) || catalog.seasons.some(s => !s.eps?.length || !contiguousEpisodes(s.eps))) return null;
  const pr = epProgress({ ...entry, eps: entry.eps || {}, sn: entry.sn || {} }, catalog);
  if (!pr.t || pr.next || pr.w !== pr.t) return null;
  const upcoming = catalog.seasons.some(s => s.eps.some(x => !airedEp(x)));
  return { watched: pr.w, upcoming, recommended: catalog.ended && !upcoming ? "completed" : "caught" };
}

// Compact explicitly watched episodes when an entire known season is covered.
// A partially aired season remains a partial season, even if caught up today.
export function reconcileTvSeasons(entry, catalog) {
  if (!catalog?.seasons?.length || catalog.partial) return entry;
  const out = { ...entry, eps: structuredClone(entry.eps || {}), sn: { ...entry.sn } };
  const sel = parseSeasons(entry.seasons);
  for (const season of catalog.seasons) {
    const episodes = season.eps || [];
    if (!episodes.length || !contiguousEpisodes(episodes) || !episodes.every(x => airedEp(x) && epDone(out, sel, season.n, x.e))) continue;
    const last = Math.max(...episodes.map(x => x.e));
    // Never advance an old season's frozen boundary past actually watched episodes.
    const limit = Math.max(Number(out.sn[season.n]) || 0, last);
    sel.add(season.n);
    out.sn[season.n] = limit;
    const extra = (out.eps[season.n] || []).filter(n => n > limit);
    if (extra.length) out.eps[season.n] = extra; else delete out.eps[season.n];
  }
  out.seasons = fmtSeasons(sel);
  return out;
}

// Removing a viewing date is not the same as marking an episode unwatched.
export function removeEpisodeViewing(entry, season, episode, date) {
  const dates = datesOf(entry, season, episode);
  if (!dates.includes(date)) return null;
  const out = { ...entry };
  setDates(out, season, episode, dates.filter(d => d !== date));
  return out;
}
