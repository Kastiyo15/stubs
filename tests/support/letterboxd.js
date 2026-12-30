// Turns a Letterboxd file into entries as the app did before FEAT-2D, so tests can
// still build libraries that were imported that way.
import { cleanName, uid } from "../../js/core/format.js";
import { importMatches } from "../../js/core/import-match.js";
import { norm } from "../../js/core/library.js";
import { okDate } from "../../js/core/validation.js";

// Letterboxd watched.csv records when a title was marked watched, not a viewing.
export function isWatchedHistory(rows) {
  const h = (rows[0] || []).map(x => x.trim().toLowerCase().replace(/^\ufeff/, ""));
  return ["date", "name", "year", "letterboxd uri"].every(x => h.includes(x)) &&
    !["watched date", "rating", "rewatch", "tags"].some(x => h.includes(x));
}

export function fromLetterboxd(rows) {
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

export function exactImportMatch(entry, results) {
  const matches = importMatches(entry, results);
  return matches.length === 1 ? matches[0] : null;
}
