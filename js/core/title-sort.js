// Shared title sorting. One list of sort labels, one comparator per key, and
// the keys each title page offers. Unknown values always sort last.
const SORT_LABELS = {
  title: "Title A–Z",
  "title-desc": "Title Z–A",
  year: "Newest release",
  "year-asc": "Oldest release",
  rating: "Highest rated",
  "rating-asc": "Lowest rated",
  score: "Highest TMDB score",
  "score-asc": "Lowest TMDB score",
  runtime: "Shortest runtime",
  "runtime-desc": "Longest runtime",
  recent: "Recently logged",
  first: "Earliest logged",
  added: "Recently added",
  "added-asc": "Earliest added",
  views: "Most logged",
  priority: "Highest priority",
};
const common = ["title", "title-desc", "year", "year-asc"];
const tail = ["score", "score-asc", "runtime", "runtime-desc"];
// "manual" (custom list order or franchise watch order) is added by the page.
const PAGE_SORTS = {
  diary: ["recent", "first", ...common, "rating", "rating-asc", ...tail],
  watched: [...common, "rating", "rating-asc", "recent", "first", "views", ...tail],
  watch: ["added", "added-asc", "priority", ...common, ...tail],
  list: [...common, "rating", "rating-asc", ...tail, "recent", "first", "views"],
};

const RANK = { high: 0, low: 2 };
const text = (v) => String(v || "");
const numeric = (get, dir) => (a, b) => {
  const x = get(a), y = get(b), nx = !(x > 0), ny = !(y > 0);
  return nx || ny ? Number(nx) - Number(ny) : dir * (x - y);
};
const dated = (get, dir) => (a, b) => {
  const x = text(get(a)), y = text(get(b));
  return !x || !y ? Number(!x) - Number(!y) : dir * x.localeCompare(y);
};

// score(e) returns the cached TMDB vote average or undefined.
function compareTitles(key, score = () => undefined) {
  switch (key) {
    case "title": return (a, b) => text(a.title).localeCompare(text(b.title));
    case "title-desc": return (a, b) => text(b.title).localeCompare(text(a.title));
    case "year": return numeric((e) => e.year, -1);
    case "year-asc": return numeric((e) => e.year, 1);
    case "rating": return numeric((e) => e.rating, -1);
    case "rating-asc": return numeric((e) => e.rating, 1);
    case "score": return numeric(score, -1);
    case "score-asc": return numeric(score, 1);
    case "runtime": return numeric((e) => e.runtime, 1);
    case "runtime-desc": return numeric((e) => e.runtime, -1);
    case "recent": return dated((e) => e.last || e.watched, -1);
    case "first": return dated((e) => e.firstSeen || e.watched, 1);
    case "added": return numeric((e) => e.added, -1);
    case "added-asc": return numeric((e) => e.added, 1);
    case "priority": return (a, b) => (RANK[a.prio] ?? 1) - (RANK[b.prio] ?? 1) || (b.added || 0) - (a.added || 0);
    case "views": return (a, b) => (b.views || 0) - (a.views || 0);
    default: return () => 0;
  }
}

// Diary cards are individual viewings, not title summaries. Use the exact
// displayed watched date, and an immutable tie-break rather than edit times.
function compareDiaryDates(key) {
  const order = dated(e => e.watched, key === "first" ? 1 : -1);
  return (a, b) => order(a, b) ||
    (key === "first" ? 1 : -1) * ((a.added || 0) - (b.added || 0)) ||
    text(a.id).localeCompare(text(b.id)) || (key === "first" ? 1 : -1) * ((a.episode?.season || 0) - (b.episode?.season || 0) || (a.episode?.number || 0) - (b.episode?.number || 0));
}

// Saved choices from before the sort lists were unified.
const LEGACY_SORTS = { date: "recent", old: "first" };

export { LEGACY_SORTS, PAGE_SORTS, SORT_LABELS, compareTitles, compareDiaryDates };
