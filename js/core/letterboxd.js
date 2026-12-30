import { importTitleKey, importedTitle } from "./import-match.js";

function parseCSV(text) {
  const rows = [];
  let row = [],
    f = "",
    q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(f);
      f = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(f);
      f = "";
      rows.push(row);
      row = [];
    } else f += c;
  }
  if (f || row.length) {
    row.push(f);
    rows.push(row);
  }
  return rows;
}

const historyKey = e => e.kind + "|" + importTitleKey(importedTitle(e)) + "|" + (e.year || 0);
// Preserve the imported identity even if TMDB later changes the title, year
// or media type. Letterboxd diary URIs refer to logs, not watched-film URIs.
export const letterboxdKey = e => e.lbTitle && e.lbYear ?
  "film|" + importTitleKey(e.lbTitle) + "|" + e.lbYear : "";
const historyKeys = e => [historyKey(e), letterboxdKey(e)].filter(Boolean);
export function newWatchedHistory(incoming, existing) {
  const seen = new Set(existing.filter(e => !e.wl).flatMap(historyKeys));
  const add = [], skipped = [], possible = new Set();
  const logged = existing.filter(e => !e.wl);
  for (const e of incoming) {
    const keys = historyKeys(e);
    if (keys.some(k => seen.has(k))) skipped.push(e.title);
    else {
      keys.forEach(k => seen.add(k)); add.push(e);
      // A manual TMDB correction may have changed the release year. Don't
      // silently add another copy, but allow the user to confirm a distinct film.
      if (logged.some(x => x.kind === e.kind &&
          importTitleKey(importedTitle(x)) === importTitleKey(importedTitle(e)) &&
          (!x.year || !e.year || Math.abs(x.year - e.year) === 1))) possible.add(e.id);
    }
  }
  return { add, skipped, possible };
}

export { parseCSV };
