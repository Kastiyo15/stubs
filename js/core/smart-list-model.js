import { franchiseRuleIndex, franchiseRuleMatches, usesFranchiseRules } from "./franchise-integration.js";
import { availableFranchises } from "./franchise-library.js";
import { collectionRuleMatches } from "./collection-integration.js";
import { collectionRuleIndex } from "../services/collections.js";
import { countryName, locationSummary, matchesCountry, matchesOriginalLanguage, matchesRecordedLanguage, originalLanguageLabel, recordedLanguageName } from "./title-location.js";
import { isCompleted, keyer, latestRated, newestFirst } from "./library.js";
import { titleSearchText, matchesTitle } from "./title-search-text.js";
import { STATUS } from "./validation.js";
import { compareTitles } from "./title-sort.js";

function matchingRows(rule, data, key = keyer(data), locations, collections, franchises) {
  if (rule.collectionStatus && !collections) collections = collectionRuleIndex(data);
  if (usesFranchiseRules(rule)) {
    if (!franchises) franchises = franchiseRuleIndex(availableFranchises(data),data);
    key=franchises.key;
  }
  const locationRule = rule.country || rule.language || rule.originalLanguage;
  if (locationRule && !locations) locations = locationIndex(data, key);
  const locationMatches = e => {
    if (!locationRule) return true;
    const meta = locations.get(key(e)) || e;
    return (!rule.country || matchesCountry(meta, rule.country)) &&
      (!rule.language || matchesRecordedLanguage(meta, rule.language)) &&
      (!rule.originalLanguage || matchesOriginalLanguage(meta, rule.originalLanguage));
  };
  // Favourite is title-wide; likes and ratings belong to individual viewings.
  const favourites = rule.fav ? new Set(data.filter((e) => !e.wl && e.fav).map(key)) : null;
  return data
    .filter(
      (e) =>
        (!rule.source || (rule.source === "watch") === e.wl) &&
        (!rule.kind || e.kind === rule.kind) &&
        (!rule.genre || e.genres.includes(rule.genre)) &&
        locationMatches(e) &&
        collectionRuleMatches(e, rule.collectionStatus, collections) &&
        franchiseRuleMatches(e,rule,franchises) &&
        (!rule.tag || e.tags.includes(rule.tag)) &&
        (!rule.rating || e.rating >= +rule.rating) &&
        (!rule.length || (e.runtime > 0 && e.runtime <= +rule.length)) &&
        (!favourites || favourites.has(key(e))) &&
        (!rule.year || e.year === +rule.year) &&
        (!rule.decade || (e.year >= +rule.decade && e.year < +rule.decade + 10)) &&
        (!rule.liked || e.liked) &&
        (!rule.watchedYear || (!e.wl && e.watched.startsWith(String(rule.watchedYear) + "-"))),
    )
    .sort((a, b) => newestFirst(a, b));
}

// Country and language describe a title, not an individual viewing.
function locationIndex(data, key) {
  const groups = new Map();
  for (const e of data) {
    const k = key(e);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  return new Map([...groups].map(([k, rows]) => {
    const sorted = rows.slice().sort(newestFirst);
    const rep = latestRated(sorted.filter(e => !e.wl)) || sorted[0];
    return [k, locationSummary(sorted, rep)];
  }));
}

// Use the same identity rules as the diary, including TMDB IDs, and build
// history once for all Smart Lists. No stored entry is changed.
function smartIndex(data, items = []) {
  const key = keyer(data.concat(items)), groups = new Map();
  for (const e of data) {
    const k = key(e);
    if (!groups.has(k)) groups.set(k, { all: [], diary: [] });
    const group = groups.get(k);
    group.all.push(e);
    if (!e.wl) group.diary.push(e);
  }
  for (const group of groups.values()) {
    group.diary.sort(newestFirst);
    group.all.sort(newestFirst);
  }
  const locations = new Map([...groups].map(([k, g]) => [k, locationSummary(g.all, latestRated(g.diary) || g.all[0])]));
  return { data, key, groups, locations };
}

// Summarise the entire diary history, whether the title belongs to a smart
// or handpicked list. The representative remains an actual library record.
function titleHistory(rep, group) {
  const { all, diary } = group;
  const fallback = (field) => rep[field] || all.find((e) => e[field])?.[field] || "";
  return {
    ...rep,
    ...locationSummary(all, rep),
    searchText: all.map(titleSearchText).join(" "),
    last: diary[0]?.watched || "",
    po: fallback("po"),
    bd: fallback("bd"),
    runtime: Number(fallback("runtime")) || 0,
    year: Number(fallback("year")) || 0,
    rating: rep.wl ? 0 : rep.rating || 0,
    views: diary.filter(e=>e.watched).length,
    seen: diary.length > 0,
    completed: !!diary.length && isCompleted(diary[0]),
    firstSeen: diary.reduce((first, e) => e.watched || first, ""),
    status: diary[0]?.status || "",
    fav: diary.some((e) => e.fav),
    liked: diary.some((e) => e.liked),
    cast: [...new Set(all.flatMap(e=>e.cast||[]))],
    directors: [...new Set(all.flatMap(e=>e.directors||[]))],
    genres: [...new Set(all.flatMap((e) => e.genres))],
    tags: [...new Set(all.flatMap((e) => e.tags))],
  };
}

function smartTitles(rule, index) {
  // The original rules still all match one underlying entry. History-based
  // rules apply to the whole title, never just the matching log.
  const hits = new Map();
  if (rule.collectionStatus && !index.collections) index.collections = collectionRuleIndex(index.data);
  let history=index;
  if (usesFranchiseRules(rule)) {
    if(!index.franchises) index.franchises=franchiseRuleIndex(availableFranchises(index.data),index.data);
    if(!index.franchiseHistory) index.franchiseHistory=smartIndex(index.data,index.franchises.items||[]);
    history=index.franchiseHistory;
  }
  for (const e of matchingRows(rule, index.data, history.key, history.locations, index.collections,index.franchises)) {
    const k = history.key(e);
    if (!hits.has(k)) hits.set(k, []);
    hits.get(k).push(e);
  }
  return [...hits].map(([key, matches]) => {
    const matchedDiary = matches.filter((e) => !e.wl);
    return { ...titleHistory(latestRated(matchedDiary) || matches[0], history.groups.get(key)), ...history.locations?.get(key), key };
  }).filter((e) =>
    (!rule.seen || e.seen === (rule.seen === "yes")) &&
    (!rule.viewCount || e.views >= +rule.viewCount) &&
    (!rule.tvStatus || (e.kind === "tv" && e.status === rule.tvStatus)) &&
    (!rule.completion || (e.seen && e.completed === (rule.completion === "yes")))
  );
}

function customTitles(list, index) {
  const occurrences = new Map();
  return list.items.map((item, i) => {
    const identity = index.key(item);
    const group = index.groups.get(identity) || { all: [], diary: [] };
    const rep = latestRated(group.diary) || group.all[0];
    const history = titleHistory(rep || item, group);
    // Preserve handpicked membership and rank, even for imported duplicates
    // or titles that have never existed in the diary/watchlist.
    const occurrence = occurrences.get(identity) || 0;
    occurrences.set(identity, occurrence + 1);
    return {
      ...history, id: rep?.id || "", key: identity + "|item:" + occurrence,
      identity, itemIndex: i, rank: list.ranked ? i + 1 : 0,
      title: item.title, kind: item.kind, po: item.po || history.po,
    };
  });
}

function filterSmartTitles(rows, query, filter, sort, score) {
  const q = query.trim().toLowerCase();
  const list = rows.filter((e) => {
    if ((filter === "watched" && !e.seen) || (filter === "unwatched" && e.seen) ||
      (filter === "completed" && !e.completed) || (filter === "unfinished" && (!e.seen || e.completed))) return false;
    return !q || matchesTitle(e, q);
  });
  if (sort === "manual") return list;
  const title = (a, b) => a.title.localeCompare(b.title) || a.year - b.year || a.key.localeCompare(b.key);
  const order = compareTitles(sort, score);
  return list.sort((a, b) => order(a, b) || title(a, b));
}

function ruleParts(r) {
  return [
    r.source === "watch" ? "Watchlist" : r.source === "diary" ? "Diary" : "",
    r.kind === "film" ? "Films" : r.kind === "tv" ? "TV shows" : "",
    r.genre,
    ({ any: "In a film collection", "in-progress": "Collection in progress", completed: "Completed collection", "not-started": "Unstarted collection" })[r.collectionStatus] || "",
    r.franchiseId ? "Franchise: " + (availableFranchises([]).find(l=>l.id===String(r.franchiseId))?.name || "Unavailable franchise") : "",
    ({any:"In a franchise","in-progress":"Franchise in progress",completed:"Completed franchise","not-started":"Unstarted franchise"})[r.franchiseStatus] || "",
    ({completed:"Completed franchise title",remaining:"Remaining franchise title",next:"Next in watch order",upcoming:"Upcoming franchise title"})[r.franchiseTitleStatus] || "",
    r.country ? "Country: " + (r.country === "unknown" ? "Unknown" : countryName(r.country)) : "",
    r.originalLanguage ? "Original language: " + originalLanguageLabel(r.originalLanguage) : "",
    r.language ? "Language tag: " + recordedLanguageName(r.language) : "",
    r.tag ? "Tag: " + r.tag : "",
    r.rating ? "Rated " + r.rating + "★ or higher" : "",
    r.length ? "Up to " + r.length + " min" : "",
    r.year ? "Released " + r.year : "",
    r.fav ? "Favourites only" : "",
    r.liked ? "Liked viewings" : "",
    r.decade ? r.decade + "s releases" : "",
    r.watchedYear ? "Logged in " + r.watchedYear : "",
    r.seen === "yes" ? "Logged" : r.seen === "no" ? "Not logged" : "",
    r.completion === "yes" ? "Completed" : r.completion === "no" ? "Unfinished" : "",
    r.viewCount ? r.viewCount + "+ diary logs" : "",
    r.tvStatus ? STATUS[r.tvStatus] || r.tvStatus : "",
  ].filter(Boolean);
}

function ruleSummary(r) {
  return ruleParts(r).join(" · ") || "All diary and watchlist entries";
}

function ruleIcon(r) {
  if (r.fav || r.liked) return "heart";
  if (r.rating) return "star";
  if (r.length) return "clock";
  if (r.kind === "film" || r.collectionStatus) return "film";
  if (usesFranchiseRules(r)) return "list";
  if (r.kind === "tv" || r.tvStatus) return "tv";
  if (r.tag) return "tag";
  if (r.source === "watch") return "bookmark";
  return "filter";
}

// Cover selection is unique even if an artwork path is shared.
function listArtwork(rows, most = 3) {
  const key = keyer(rows), seen = new Set(), paths = new Set(), covers = [];
  for (const e of rows) {
    const path = e.po || e.bd;
    if (!path || seen.has(key(e)) || paths.has(path)) continue;
    seen.add(key(e));
    paths.add(path);
    covers.push(e);
    if (covers.length === most) break;
  }
  if (covers.length === 1 && covers[0].bd)
    return [{ path: covers[0].bd, backdrop: true }];
  return covers.map((e) => ({ path: e.po || e.bd, backdrop: !e.po }));
}

// How much of a list has been watched, and what its rated titles average.
function listFacts(rows) {
  const seen = rows.filter((e) => e.seen), rated = seen.filter((e) => e.rating > 0);
  return { size: rows.length, watched: seen.length, average: rated.length ? rated.reduce((sum, e) => sum + e.rating, 0) / rated.length : null };
}

function matchesSearch(l, rows, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  return [l.name, l.rule ? ruleSummary(l.rule) : l.desc || ""]
    .some((v) => v.toLowerCase().includes(q)) || rows.some((e) => matchesTitle(e, q));
}

function compareLists(a, b, sort) {
  // Pinned smart lists always come first within the smart-list section.
  const pinned = Number(!!b.l.pinned) - Number(!!a.l.pinned);
  if (pinned) return pinned;
  if (sort === "name") return a.l.name.localeCompare(b.l.name);
  if (sort === "name-desc") return b.l.name.localeCompare(a.l.name);
  if (sort === "size" && a.size !== b.size) return b.size - a.size;
  if (sort === "progress" && a.progress !== b.progress) return b.progress - a.progress;
  return b.l.u - a.l.u || a.l.name.localeCompare(b.l.name);
}

function copyName(name, lists) {
  const used = new Set(lists.map((l) => l.name.toLowerCase()));
  let n = 1, candidate;
  do {
    const suffix = n === 1 ? " (copy)" : " (copy " + n + ")";
    candidate = name.slice(0, 80 - suffix.length) + suffix;
    n++;
  } while (used.has(candidate.toLowerCase()));
  return candidate;
}

export { matchingRows, smartIndex, smartTitles, customTitles, filterSmartTitles, ruleParts, ruleSummary, ruleIcon, listArtwork, listFacts, matchesSearch, compareLists, copyName };
