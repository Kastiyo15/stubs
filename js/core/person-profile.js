import { titleKey, uniq } from "./library.js";
import { cleanName } from "./format.js";

const lower = (value) => String(value || "").trim().toLowerCase();
const mediaKey = (kind, id) => kind + "|" + id;
const creditKind = (credit) => credit.media_type === "movie" ? "film" : credit.media_type === "tv" ? "tv" : "";

function personSummary(pool, name, field, identityPool = pool) {
  const titles = uniq(pool, "rated", identityPool)
    .filter(e => e[field].some(x => lower(x) === lower(name)))
    .sort((a, b) => b.rating - a.rating || b.last.localeCompare(a.last) || a.title.localeCompare(b.title));
  const rated = titles.filter(e => e.rating > 0);
  return {
    titles, ratedCount: rated.length, best: rated[0] || null,
    average: rated.length ? (rated.reduce((sum, e) => sum + e.rating, 0) / rated.length).toFixed(1) : null,
  };
}

// Never guess from a similarly named person. Use known titles to resolve same-name matches.
function matchPerson(people, name, known) {
  const exact = people.filter(p => lower(p.name) === lower(name) && Number.isInteger(p.id) && p.id > 0);
  if (exact.length === 1) return exact[0];
  const keys = new Set(known.filter(e => e.tmdb).map(e => mediaKey(e.kind, e.tmdb)));
  const scores = exact.map(p => ({ p, n: new Set((p.known_for || []).filter(c =>
    keys.has(mediaKey(creditKind(c), c.id))).map(c => mediaKey(creditKind(c), c.id))).size }))
    .sort((a, b) => b.n - a.n);
  return scores[0]?.n > (scores[1]?.n || 0) ? scores[0].p : null;
}

function personAge(birthday, deathday, now = new Date()) {
  const date = (v) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v || "")) return null;
    const d = new Date(v + "T00:00:00Z");
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === v ? d : null;
  };
  const birth = date(birthday), end = deathday ? date(deathday) : now;
  if (!birth || !end || +birth > +end) return null;
  let age = end.getUTCFullYear() - birth.getUTCFullYear();
  if (end.getUTCMonth() < birth.getUTCMonth() ||
      (end.getUTCMonth() === birth.getUTCMonth() && end.getUTCDate() < birth.getUTCDate())) age--;
  return age >= 0 && age <= 125 ? age : null;
}

function titleCredit(title, credits, field) {
  const rows = field === "cast" ? credits?.cast || [] : credits?.crew || [];
  let matches = rows.filter(c => creditKind(c) === title.kind && (title.tmdb
    ? Number(c.id) === Number(title.tmdb)
    : title.year && titleKey(title) === titleKey({ kind: creditKind(c), title: cleanName(c.title || c.name),
      year: Number(String(c.release_date || c.first_air_date || "").slice(0, 4)) })));
  if (!title.tmdb && new Set(matches.map(c => c.id)).size !== 1) return "";
  if (field === "directors") matches = matches.filter(c => ["Director", "Creator", "Series Creator"].includes(c.job));
  const labels = [...new Set(matches.map(c => cleanName(field === "cast" ? c.character : c.job)).filter(Boolean))];
  return labels.slice(0, 3).join(" · ");
}

export { matchPerson, personAge, personSummary, titleCredit };
