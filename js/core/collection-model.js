import { GNAME } from "./genre-ids.js";
import { knownLocation, locationFromResult } from "./title-location.js";
// Collections are a TMDB movie-only concept. Never match a film by title or
// infer membership from a TV ID (the namespaces can overlap).
import { canonGenre, cleanName, today } from "./format.js";
import { latestRated, newestFirst } from "./library.js";
import { okDate, okRating, okYear, safeImg } from "./validation.js";

export function collectionId(value) {
  if (typeof value !== "number" && !(typeof value === "string" && /^\d+$/.test(value))) return 0;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

export function normalizeCollectionRef(data) {
  if (!data || !collectionId(data.id)) return null;
  return {
    id: collectionId(data.id),
    name: cleanName(data.name),
    po: safeImg(data.poster_path ?? data.po),
    backdrop: safeImg(data.backdrop_path ?? data.backdrop),
  };
}

export function normalizeCollection(data) {
  const ref = normalizeCollectionRef(data);
  if (!ref || !ref.name || !Array.isArray(data.parts)) return null;
  const parts = new Map();
  for (const row of data.parts) {
    if (!row || (row.media_type && row.media_type !== "movie") || (row.kind && row.kind !== "film")) continue;
    const id = collectionId(row.id), title = cleanName(row.title || row.name);
    if (!id || !title || parts.has(id)) continue;
    const date = okDate(row.release_date ?? row.date);
    parts.set(id, {
      id, title, kind: "film", date, year: okYear(date.slice(0, 4)),
      po: safeImg(row.poster_path ?? row.po),
      backdrop: safeImg(row.backdrop_path ?? row.backdrop),
      genres: [...new Set((Array.isArray(row.genres) ? row.genres : (Array.isArray(row.genre_ids) ? row.genre_ids.map(id => GNAME[id]).filter(Boolean) : []))
        .map(g => canonGenre(typeof g === "string" ? g : g?.name)).filter(Boolean))],
      gids: [...new Set((Array.isArray(row.genre_ids) ? row.genre_ids : Array.isArray(row.gids) ? row.gids : []).map(Number).filter(n => Number.isSafeInteger(n) && n > 0))],
      adult: !!row.adult,
      ...locationFromResult(row), ...knownLocation(row),
      ov: String(row.overview ?? row.ov ?? "").trim().slice(0, 2500),
      va: Math.max(0, Math.min(10, Number(row.vote_average ?? row.va) || 0)),
    });
  }
  return {
    ...ref,
    overview: String(data.overview || "").trim().slice(0, 5000),
    parts: [...parts.values()].sort((a, b) =>
      (a.date || "9999").localeCompare(b.date || "9999") || a.title.localeCompare(b.title) || a.id - b.id),
  };
}

export function linkedMovieIds(rows) {
  return [...new Set(rows.filter(e => e.kind === "film").map(e => collectionId(e.tmdb)).filter(Boolean))];
}

// Diary entries remain the source of truth. Rewatches count only once, and
// the latest rated viewing matches Stubs' existing title-level rating rule.
export function collectionIndex(rows) {
  const byFilm = new Map();
  for (const row of rows) {
    if (row.kind !== "film") continue;
    const id = collectionId(row.tmdb);
    if (!id) continue;
    if (!byFilm.has(id)) byFilm.set(id, { views: [], watchlisted: false });
    const local = byFilm.get(id);
    if (row.wl) {
      local.watchlisted = true;
      if (!local.watchlistEntry || newestFirst({ ...row, watched: row.watched || "" }, { ...local.watchlistEntry, watched: local.watchlistEntry.watched || "" }) < 0)
        local.watchlistEntry = row;
    }
    else local.views.push(row);
  }
  for (const local of byFilm.values()) {
    local.views.sort((a, b) => newestFirst({ ...a, watched: a.watched || "" }, { ...b, watched: b.watched || "" }));
    local.watched = local.views.length > 0;
    local.ratedEntry = latestRated(local.views);
    local.rating = local.ratedEntry ? okRating(local.ratedEntry.rating) : 0;
    local.record = local.ratedEntry || local.watchlistEntry || null;
  }
  return byFilm;
}

export function collectionProgress(collection, rows, asOf = today()) {
  const byFilm = rows instanceof Map ? rows : collectionIndex(rows);
  const parts = collection.parts.map(part => {
    const local = byFilm.get(part.id);
    const watched = !!local?.watched;
    const watchlisted = !!local?.watchlisted;
    // Future titles never affect completion. If there is no release date,
    // only an actual diary viewing establishes that the film was available.
    const release = part.date ? (part.date <= asOf ? "released" : "upcoming") : (watched ? "released" : "unknown");
    return { ...part, release, watched, watchlisted, rating: local?.rating || 0, recordId: local?.record?.id || "", viewCount: local?.views.filter(e=>e.watched).length || 0 };
  });
  const released = parts.filter(p => p.release === "released");
  const watched = released.filter(p => p.watched);
  const remaining = released.filter(p => !p.watched);
  const ratings = watched.map(p => p.rating).filter(Boolean);
  return {
    ...collection, parts,
    total: released.length,
    watched: watched.length,
    remaining: remaining.length,
    watchlisted: remaining.filter(p => p.watchlisted).length,
    upcoming: parts.filter(p => p.release === "upcoming").length,
    unknown: parts.filter(p => p.release === "unknown").length,
    percent: released.length ? Math.round(watched.length / released.length * 100) : 0,
    averageRating: ratings.length ? ratings.reduce((sum, v) => sum + v, 0) / ratings.length : null,
    status: !watched.length ? "not-started" : remaining.length ? "in-progress" : "completed",
    next: remaining[0] || null,
    // Suitable for CF3's bulk watchlist action; never include watched or future titles.
    addable: remaining.filter(p => !p.watchlisted),
  };
}
