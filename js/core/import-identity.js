// For native backups a distinct ID identifies a distinct dated viewing.
// Undated watched entries and watchlist membership remain title-unique.
// CSV/legacy imports lack trustworthy stable viewing IDs, so use date+title.
export function isImportDuplicate(row, ids, seen, identity, preserveViewingIds = false) {
  return ids.has(row.id) || ((!preserveViewingIds || row.wl || !row.watched) && seen.has(identity(row)));
}
