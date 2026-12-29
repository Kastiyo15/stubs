// Exact, Unicode-aware matching. Never choose a result by popularity alone.
import { yearOf } from "./format.js";
import { fillLocation } from "./title-location.js";

const titleKey = (s) => String(s || "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
const fractionTitle = (s) => titleKey(s).replace(/8\s*(?:½|1\s*[/⁄]\s*2)/g, "8½");
// Keep digits and Unicode letters; fold accents, spacing and punctuation only.
export const importTitleKey = (s) => fractionTitle(s).normalize("NFD")
  .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}½]+/gu, "");

// The supplied Letterboxd export identifies 8½ (1963); older broken imports
// may contain only "8". Restrict this legacy correction to that title/year.
export function importedTitle(e) {
  return e.kind === "film" && e.year === 1963 && titleKey(e.title) === "8" ? "8½" : e.title;
}

export function importMatches(entry, results) {
  if (!entry.year || !entry.title) return [];
  const key = importTitleKey(importedTitle(entry));
  if (!key) return [];
  const matches = new Map();
  for (const r of results || []) {
    if (!Number.isSafeInteger(r.id) || r.id <= 0 || yearOf(r) !== entry.year || r.adult) continue;
    if (r.media_type && r.media_type !== (entry.kind === "tv" ? "tv" : "movie")) continue;
    if ([r.title, r.original_title, r.name, r.original_name].some(s => importTitleKey(s) === key))
      matches.set(r.id, r);
  }
  return [...matches.values()];
}

export function exactImportMatch(entry, results) {
  const matches = importMatches(entry, results);
  return matches.length === 1 ? matches[0] : null;
}

// Use the *current raw record*, not the import snapshot. Skip any changed,
// deleted or already linked entry. Never replace personal or nonempty fields.
export function missingImportPatch(before, current, metadata, activeId) {
  if (!current || current.tmdb || (current.wl && !current.lbTitle) || current.id !== before.id ||
      activeId === current.id || JSON.stringify(current) !== JSON.stringify(before) ||
      !metadata?.tmdb || metadata.kind !== current.kind || metadata.year !== current.year) return null;
  const next = { ...current, tmdb: metadata.tmdb };
  if (importedTitle(current) !== current.title) next.title = importedTitle(current);
  for (const k of ["imdb", "bd", "po", "runtime", "ns", "genres", "cast", "directors"])
    if ((!current[k] || (Array.isArray(current[k]) && !current[k].length)) &&
        metadata[k] && (!Array.isArray(metadata[k]) || metadata[k].length))
      next[k] = metadata[k];
  if (!current.cast?.length && next.cast?.length && metadata.castSource) next.castSource = metadata.castSource;
  fillLocation(next, metadata);
  return next;
}
