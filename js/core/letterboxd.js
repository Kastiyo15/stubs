import { cleanName, uid } from "./format.js";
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
  return rows
    .slice(1)
    .filter((r) => r[iN] && r[iN].trim())
    .map((r) =>
      norm({
        id: uid(),
        title: cleanName(r[iN]),
        kind: "film",
        year: iY >= 0 ? +r[iY] || 0 : 0,
        rating: iR >= 0 ? +r[iR] || 0 : 0,
        rewatch: iRe >= 0 && /^yes$/i.test((r[iRe] || "").trim()),
        watched: okDate((iW >= 0 && r[iW] || "").trim()) || okDate((iD >= 0 && r[iD] || "").trim()),
      }),
    );
}

export { parseCSV, fromLetterboxd };
