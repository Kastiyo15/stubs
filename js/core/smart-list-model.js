import { keyer } from "./library.js";

function matchingRows(rule, data) {
  return data
    .filter(
      (e) =>
        (!rule.source || (rule.source === "watch") === e.wl) &&
        (!rule.kind || e.kind === rule.kind) &&
        (!rule.genre || e.genres.includes(rule.genre)) &&
        (!rule.tag || e.tags.includes(rule.tag)) &&
        (!rule.rating || e.rating >= +rule.rating) &&
        (!rule.length || (e.runtime > 0 && e.runtime <= +rule.length)) &&
        (!rule.fav || e.fav) &&
        (!rule.year || e.year === +rule.year),
    )
    .sort((a, b) => b.watched.localeCompare(a.watched));
}

// Use the same identity rules as the diary, including TMDB IDs, and build
// history once for all Smart Lists. No stored entry is changed.
function smartIndex(data) {
  const key = keyer(data), groups = new Map();
  for (const e of data) {
    const k = key(e);
    if (!groups.has(k)) groups.set(k, { all: [], diary: [] });
    const group = groups.get(k);
    group.all.push(e);
    if (!e.wl) group.diary.push(e);
  }
  for (const group of groups.values()) {
    group.diary.sort((a, b) => b.watched.localeCompare(a.watched) || (b.u || 0) - (a.u || 0));
    group.all.sort((a, b) => b.watched.localeCompare(a.watched) || (b.added || 0) - (a.added || 0));
  }
  return { data, key, groups };
}

function smartTitles(rule, index) {
  // Rules must all match the same underlying entry, as before. Collapse
  // those matches to titles, then calculate lifetime stats from the diary.
  const hits = new Map();
  for (const e of matchingRows(rule, index.data)) {
    const k = index.key(e);
    if (!hits.has(k)) hits.set(k, []);
    hits.get(k).push(e);
  }
  return [...hits].map(([key, matches]) => {
    const { all, diary } = index.groups.get(key);
    const matchedDiary = matches.filter((e) => !e.wl);
    const rep = matchedDiary[0] || matches[0];
    const rated = matchedDiary.find((e) => e.rating > 0) || diary.find((e) => e.rating > 0);
    const earliest = diary.reduce((first, e) => e.watched || first, "");
    const fallback = (field) => rep[field] || all.find((e) => e[field])?.[field] || "";
    return {
      ...rep,
      key,
      po: fallback("po"),
      bd: fallback("bd"),
      runtime: Number(fallback("runtime")) || 0,
      year: Number(fallback("year")) || 0,
      rating: rated?.rating || rep.rating || 0,
      views: diary.length,
      seen: diary.length > 0,
      firstSeen: earliest,
      status: diary[0]?.status || "",
      fav: diary.some((e) => e.fav),
      liked: diary.some((e) => e.liked),
      genres: [...new Set(all.flatMap((e) => e.genres))],
      tags: [...new Set(all.flatMap((e) => e.tags))],
    };
  });
}

function filterSmartTitles(rows, query, filter, sort) {
  const q = query.trim().toLowerCase();
  const list = rows.filter((e) => {
    if ((filter === "watched" && !e.seen) || (filter === "unwatched" && e.seen)) return false;
    return !q || [e.title, e.year, ...e.genres, ...e.tags].join(" ").toLowerCase().includes(q);
  });
  const title = (a, b) => a.title.localeCompare(b.title) || a.year - b.year || a.key.localeCompare(b.key);
  const nonzero = (n) => n || Infinity;
  return list.sort((a, b) => {
    let cmp = 0;
    if (sort === "rating") cmp = b.rating - a.rating;
    if (sort === "views") cmp = b.views - a.views;
    if (sort === "year") cmp = b.year - a.year;
    if (sort === "runtime") cmp = nonzero(a.runtime) - nonzero(b.runtime);
    if (sort === "first") cmp = (a.firstSeen || "9999").localeCompare(b.firstSeen || "9999");
    return cmp || title(a, b);
  });
}

function ruleParts(r) {
  return [
    r.source === "watch" ? "Watchlist" : r.source === "diary" ? "Diary" : "",
    r.kind === "film" ? "Films" : r.kind === "tv" ? "TV shows" : "",
    r.genre,
    r.tag ? "Tag: " + r.tag : "",
    r.rating ? "Rated " + r.rating + "★ or higher" : "",
    r.length ? "Up to " + r.length + " min" : "",
    r.year ? "Released " + r.year : "",
    r.fav ? "Favourites only" : "",
  ].filter(Boolean);
}

function ruleSummary(r) {
  return ruleParts(r).join(" · ") || "All diary and watchlist entries";
}

function ruleIcon(r) {
  if (r.fav) return "heart";
  if (r.rating) return "star";
  if (r.length) return "clock";
  if (r.kind === "film") return "film";
  if (r.kind === "tv") return "tv";
  if (r.tag) return "tag";
  if (r.source === "watch") return "bookmark";
  return "filter";
}

// Cover selection is unique even if an artwork path is shared.
function listArtwork(rows) {
  const key = keyer(rows), seen = new Set(), paths = new Set(), covers = [];
  for (const e of rows) {
    const path = e.po || e.bd;
    if (!path || seen.has(key(e)) || paths.has(path)) continue;
    seen.add(key(e));
    paths.add(path);
    covers.push(e);
    if (covers.length === 3) break;
  }
  if (covers.length === 1 && covers[0].bd)
    return [{ path: covers[0].bd, backdrop: true }];
  return covers.map((e) => ({ path: e.po || e.bd, backdrop: !e.po }));
}

function matchesSearch(l, rows, query) {
  if (!query) return true;
  return [l.name, ruleSummary(l.rule), ...rows.map((e) => e.title)]
    .some((v) => v.toLowerCase().includes(query));
}

function compareLists(a, b, sort) {
  // Pinned smart lists always come first within the smart-list section.
  const pinned = Number(!!b.l.pinned) - Number(!!a.l.pinned);
  if (pinned) return pinned;
  if (sort === "name") return a.l.name.localeCompare(b.l.name);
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

export { matchingRows, smartIndex, smartTitles, filterSmartTitles, ruleParts, ruleSummary, ruleIcon, listArtwork, matchesSearch, compareLists, copyName };
