// Search text is compared without accents, punctuation or case. Keep display
// names untouched; matching an alias must never rewrite the title.
export function searchText(value) {
  return String(value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function editDistance(a, b) {
  const x = Array.from(a), y = Array.from(b);
  let older, prev = Array.from({length: y.length + 1}, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const row = [i];
    for (let j = 1; j <= y.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (x[i - 1] !== y[j - 1]));
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1])
        row[j] = Math.min(row[j], older[j - 2] + 1);
    }
    older = prev;
    prev = row;
  }
  return prev[y.length];
}

function matchText(q, name, fuzzy) {
  if (!name || !q) return 0;
  const a = q.replaceAll(" ", ""), b = name.replaceAll(" ", "");
  if (q === name || a === b) return 4;
  if (name.startsWith(q) || b.startsWith(a) || name.split(" ").some(w => w.startsWith(q))) return 3;
  if (name.includes(q) || b.includes(a)) return 2;
  if (!fuzzy || a.length < 4 || a.length > 80) return 0;
  const limit = a.length < 7 ? 1 : a.length < 12 ? 2 : 3;
  const words = name.split(" ");
  // Compare against the whole name and plausible prefixes/word starts, not
  // arbitrary internal characters. A typo in a partial title can still match.
  const candidates = [b, ...words];
  for (let i = 0; i < words.length; i++) {
    const rest = words.slice(i).join("");
    for (let n = Math.max(1, a.length - limit); n <= a.length + limit; n++)
      if (rest.length >= n) candidates.push(rest.slice(0, n));
  }
  let closest = limit + 1;
  for (const v of new Set(candidates)) {
    if (Math.abs(v.length - a.length) > limit) continue;
    closest = Math.min(closest, editDistance(a, v));
    if (closest === 0) break;
  }
  // Among typo matches, closer spellings beat popularity; popularity still
  // decides the order when the edit distance is equal.
  return closest <= limit ? 1 + (limit - closest) / (limit + 1) : 0;
}

export function searchRelevance(query, row, fuzzy = true) {
  const q = searchText(query);
  return Math.max(...[row.title, row.name, row.original_title, row.original_name].map(name => matchText(q, searchText(name), fuzzy)));
}

export function searchKey(row) { return row.media_type + ":" + row.id; }

export function allowedSearchRow(row, kind = "both") {
  return row && !row.adult && Number.isSafeInteger(Number(row.id)) && Number(row.id) > 0 &&
    !!String(row.title || row.name || "").trim() &&
    (row.media_type === "person" || row.media_type === "company" ||
      (row.media_type === "movie" && kind !== "tv") || (row.media_type === "tv" && kind !== "film"));
}

export function rankSearchRows(query, rows, kind = "both", closeOnly = false) {
  const unique = new Map();
  for (const row of rows) {
    if (!allowedSearchRow(row, kind)) continue;
    const relevance = searchRelevance(query, row);
    if (closeOnly && !relevance) continue;
    const key = searchKey(row);
    if (!unique.has(key)) unique.set(key, {row, relevance});
  }
  const pop = r => Math.max(0, Number(r.popularity) || 0);
  return [...unique.values()].sort((a, b) => b.relevance - a.relevance ||
    pop(b.row) - pop(a.row)).map(x => x.row);
}

// Bounded extra lookups for misspellings. A shorter leading fragment widens
// TMDB's match set; the client then removes unrelated results by edit distance.
export function fallbackQueries(query) {
  const clean = searchText(query), words = clean.split(" ").filter(Boolean);
  if (clean.replaceAll(" ", "").length < 4) return [];
  const longest = [...words].sort((a, b) => b.length - a.length)[0] || "";
  const prefix = longest.slice(0, Math.max(3, Math.floor(longest.length * 0.60)));
  const leading = words.length > 1 ? words.slice(0, -1).join(" ") : "";
  const shorter = longest.slice(0, Math.max(3, Math.floor(longest.length * 0.45)));
  return [...new Set([clean !== query.toLowerCase() ? clean : "", leading.length >= 3 ? leading : "", prefix, shorter])]
    .filter(q => q && q !== query.toLowerCase() && q.length >= 3).slice(0, 2);
}

export function suggestionList(query, rows, kind, limit = 7) {
  // Keep the short list useful across media types, but don't fill it with
  // unrelated partial matches from fallback requests.
  const ranked = rankSearchRows(query, rows, kind);
  return ranked.slice(0, limit);
}
