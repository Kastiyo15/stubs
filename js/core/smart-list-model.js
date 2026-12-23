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

function ruleSummary(r) {
  return [
    r.source === "watch" ? "Watchlist" : r.source === "diary" ? "Diary" : "",
    r.kind === "film" ? "Films" : r.kind === "tv" ? "TV shows" : "",
    r.genre,
    r.tag ? "Tag: " + r.tag : "",
    r.rating ? "Rated " + r.rating + "★ or higher" : "",
    r.length ? "Up to " + r.length + " min" : "",
    r.year ? "Released " + r.year : "",
    r.fav ? "Favourites only" : "",
  ].filter(Boolean).join(" · ") || "All diary and watchlist entries";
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

// Rewatches still count as matches, but never repeat the same cover.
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

export { matchingRows, ruleSummary, ruleIcon, listArtwork, matchesSearch, compareLists, copyName };
