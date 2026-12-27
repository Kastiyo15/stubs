import { cleanName, uid } from "./format.js";
import { importTitleKey, importedTitle } from "./import-match.js";
import { norm } from "./library.js";
import { okDate } from "./validation.js";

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

// Letterboxd watched.csv records when a title was marked watched, not a viewing.
export function isWatchedHistory(rows) {
  const h = (rows[0] || []).map(x => x.trim().toLowerCase().replace(/^\ufeff/, ""));
  return ["date", "name", "year", "letterboxd uri"].every(x => h.includes(x)) &&
    !["watched date", "rating", "rewatch", "tags"].some(x => h.includes(x));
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

function fromLetterboxd(rows) {
  if (!rows.length) return null;
  const head = rows[0].map((h) =>
      h
        .trim()
        .toLowerCase()
        .replace(/^\ufeff/, ""),
    ),
    ix = (n) => head.indexOf(n);
  const iN = ix("name"),
    iY = ix("year"),
    iR = ix("rating"),
    iRe = ix("rewatch"),
    iW = ix("watched date"),
    iD = ix("date");
  if (iN < 0 || (iW < 0 && iD < 0)) return null;
  const history = isWatchedHistory(rows);
  return rows
    .slice(1)
    .filter((r) => r[iN] && r[iN].trim())
    .map((r) =>
      norm({
        id: uid(),
        title: cleanName(r[iN]),
        kind: "film",
        lbTitle: cleanName(r[iN]),
        lbYear: iY >= 0 ? +r[iY] || 0 : 0,
        year: iY >= 0 ? +r[iY] || 0 : 0,
        rating: iR >= 0 ? +r[iR] || 0 : 0,
        rewatch: iRe >= 0 && /^yes$/i.test((r[iRe] || "").trim()),
        watched: history ? "" : okDate((iW >= 0 && r[iW] || "").trim()) || okDate((iD >= 0 && r[iD] || "").trim()),
      }),
    );
}

export { parseCSV, fromLetterboxd };
