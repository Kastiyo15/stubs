import { cleanName, today } from "./format.js";
import { keyer, latestRated, newestFirst, titleKey } from "./library.js";
import { candidateTitle, fromResult } from "./title-candidates.js";
import { okDate, safeImg } from "./validation.js";

const exactName = (value, name) => String(value || "").trim().toLowerCase() === String(name || "").trim().toLowerCase();
const directorJobs = new Set(["Director", "Creator", "Series Creator"]);
const ownCredit = (e, name, field) => (e[field] || []).some(n => exactName(n, name));

// Build one catalogue across TMDB and locally credited titles. The shared identity
// key includes every candidate, so an ambiguous legacy title/year is never attached
// to two different TMDB IDs.
function personFilmography(credits, library, name, field, date = today()) {
  const rows = field === "directors" ? credits?.crew || [] : credits?.cast || [];
  const candidates = new Map();
  for (const r of rows) {
    if (!["movie", "tv"].includes(r.media_type) || r.adult ||
        (field === "directors" && !directorJobs.has(r.job)) ||
        (field === "cast" && /^(self|himself|herself|themselves)(\s|$|[-–—])/i.test(String(r.character || "").trim()))) continue;
    const c = fromResult(r, r.media_type === "tv" ? "tv" : "film");
    if (!Number.isSafeInteger(c.id) || c.id <= 0 || !c.title) continue;
    c.date = okDate(c.date);
    const k = c.kind + "|" + c.id;
    const label = cleanName(field === "cast" ? r.character : r.job);
    const prior = candidates.get(k);
    if (prior) {
      if (label && !prior.roles.includes(label)) prior.roles.push(label);
      if (!prior.po) prior.po = c.po;
      if (!prior.date) { prior.date = c.date; prior.year = c.year; }
      prior.pop = Math.max(prior.pop, c.pop);
    } else candidates.set(k, { ...c, roles: label ? [label] : [] });
  }

  const remote = [...candidates.values()];
  const converted = remote.map(candidateTitle);
  const identity = keyer(library.concat(converted));
  const groups = new Map();
  for (const e of library) {
    const k = identity(e);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  for (const group of groups.values()) group.sort(newestFirst);
  const result = new Map();
  const legacyKeys = new Set(library.filter(e => !e.tmdb).map(titleKey));
  const item = (key, c, group, remoteCredit = false) => {
    const logged = group.filter(e => !e.wl);
    const record = latestRated(logged) || group[0] || null;
    const upcoming = !!okDate(c.date) && c.date > date;
    return {
      ...c, key, record, remoteCredit, upcoming,
      status: logged.length ? "logged" : record ? "watchlist" : upcoming ? "upcoming" : "unwatched",
      po: c.po || safeImg(record?.po), year: c.year || record?.year || 0, rating: logged.length ? record.rating : 0,
    };
  };
  remote.forEach((c, i) => {
    const key = identity(converted[i]), group = groups.get(key) || [];
    const row = item(key, c, group, true);
    // The existing shared watchlist action conservatively rejects legacy matches.
    // Expose the conflict rather than directing the user to possibly wrong records.
    row.ambiguous = !group.length && legacyKeys.has(titleKey(converted[i]));
    result.set(key, row);
  });
  for (const [key, group] of groups) {
    if (result.has(key) || !group.some(e => ownCredit(e, name, field))) continue;
    const e = latestRated(group.filter(x => !x.wl)) || group[0];
    result.set(key, item(key, {
      id: e.tmdb || 0, kind: e.kind, title: e.title, year: e.year, po: e.po,
      date: "", pop: 0, roles: [], genres: e.genres || [],
    }, group));
  }
  return [...result.values()];
}

function filterFilmography(rows, { status = "all", kind = "all", sort = "popular" } = {}) {
  const relevant = rows.filter(c => (kind === "all" || c.kind === kind) &&
    (status === "all" || (status === "upcoming" ? c.upcoming : status === "unwatched" ? c.status !== "logged" && !c.upcoming : c.status === status)));
  const title = (a,b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key);
  const compare = {
    popular: (a,b) => b.pop - a.pop || title(a,b),
    newest: (a,b) => (b.year || 0) - (a.year || 0) || (b.date || "").localeCompare(a.date || "") || title(a,b),
    oldest: (a,b) => (a.year || Infinity) - (b.year || Infinity) || (a.date || "").localeCompare(b.date || "") || title(a,b),
    title,
    rated: (a,b) => b.rating - a.rating || title(a,b),
  }[sort] || title;
  return relevant.sort(compare);
}

function personInsights(titles, filmography) {
  const ratings = Array(10).fill(0);
  let repeats = 0, favourites = 0;
  for (const e of titles) {
    repeats += Math.max(0, (e.views || 1) - 1);
    if (e.fav) favourites++;
    const bucket = Math.round(e.rating * 2) - 1;
    if (e.rating > 0 && bucket >= 0 && bucket < ratings.length) ratings[bucket]++;
  }
  return { repeats, favourites, watchlist: filmography.filter(e => e.status === "watchlist").length, ratings };
}

export { personFilmography, filterFilmography, personInsights };
