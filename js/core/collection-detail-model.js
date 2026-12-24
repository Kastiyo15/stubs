import { collectionId } from "./collection-model.js";
import { norm } from "./library.js";
import { knownLocation } from "./title-location.js";
import { safeImg } from "./validation.js";

export const collectionFilmFilters = ["all", "watched", "remaining", "watchlisted", "upcoming"];
export const collectionFilmSorts = ["release", "newest", "title", "rating"];

export function filterCollectionFilms(parts, filter = "all", sort = "release") {
  const result = (parts || []).filter(p =>
    filter === "watched" ? p.watched :
      filter === "remaining" ? p.release === "released" && !p.watched :
      filter === "watchlisted" ? p.watchlisted && !p.watched :
      filter === "upcoming" ? p.release === "upcoming" : true);
  const byTitle = (a, b) => a.title.localeCompare(b.title, "en-GB", { sensitivity: "base", numeric: true }) || a.id - b.id;
  const byRelease = (a, b) => (a.date || "9999").localeCompare(b.date || "9999") || byTitle(a, b);
  const newest = (a, b) => (b.date || "").localeCompare(a.date || "") || byTitle(a, b);
  return result.sort((a, b) =>
    sort === "title" ? byTitle(a, b) :
      sort === "rating" ? (b.rating || 0) - (a.rating || 0) || byRelease(a, b) :
      sort === "newest" ? newest(a, b) : byRelease(a, b));
}

// Guard again at write time using exact film IDs. Individual actions may
// watchlist a future title; bulk actions deliberately target released films.
export function collectionAdditions(collection, rows, singleId = null) {
  const existing = new Set(rows.filter(e => e.kind === "film").map(e => collectionId(e.tmdb)).filter(Boolean));
  const id = singleId === null ? null : collectionId(singleId);
  return (collection?.parts || []).filter(p =>
    collectionId(p.id) && !existing.has(p.id) && !p.watched && !p.watchlisted &&
    (id === null ? p.release === "released" : p.id === id));
}

export function collectionTitleRecord(part, { id, added, metadata = {} }) {
  // The collection member ID and media type are authoritative regardless
  // of what a detail response or a title string happens to say.
  return norm({
    ...metadata,
    ...knownLocation(part), ...knownLocation(metadata),
    id, added, kind: "film", tmdb: collectionId(part.id),
    title: metadata.title || part.title,
    year: metadata.year || part.year,
    po: safeImg(metadata.po) || safeImg(part.po),
    bd: safeImg(metadata.bd) || safeImg(part.backdrop),
    genres: metadata.genres?.length ? metadata.genres : part.genres,
    wl: true, rating: 0, watched: "", review: "",
  });
}
