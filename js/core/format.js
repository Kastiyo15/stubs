import { GENRES, MONTHS } from "./constants.js";

function today() {
  const d = new Date();
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
}

function uid() {
  return "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

const yearOf = (r) => +String(r.release_date || r.first_air_date || "").slice(0, 4) || 0;

function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

function fmtDate(s) {
  const d = parseDate(s);
  return d
    ? d.getDate() + " " + MONTHS[d.getMonth()].slice(0, 3) + " " + d.getFullYear()
    : "an unknown date";
}

function cleanName(s) {
  return String(s || "")
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

function canonGenre(g) {
  const x = cleanName(g);
  return GENRES.find((y) => y.toLowerCase() === x.toLowerCase()) || x;
}

function addUnique(arr, v) {
  v = cleanName(v);
  if (v && !arr.some((x) => x.toLowerCase() === v.toLowerCase())) arr.push(v);
}

function union(a, b) {
  const names = new Map();
  for (const v of [...a, ...b]) {
    const name = cleanName(v),
      key = name.toLowerCase();
    if (name && !names.has(key)) names.set(key, name);
  }
  return [...names.values()];
}

// "1 film", "1,204 films", "3 entries".
const num = (n) => (+n || 0).toLocaleString("en-GB");
const plural = (n, one, many = one + "s") => num(n) + " " + (n === 1 ? one : many);

export { addUnique, canonGenre, cleanName, fmtDate, num, parseDate, plural, today, uid, union, yearOf };
