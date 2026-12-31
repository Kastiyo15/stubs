// What was watched, newest first: films, logged shows, and dated episodes with one
// row for each show and day. Counts from the same place as the statistics.
import { dayEvents, episodeViewings } from "./viewing-log.js";

// -> [{ watched, e, eps }]. eps is [{ s, n }] for episodes, otherwise empty.
export function recentActivity(rows, kind = "all") {
  const pool = rows.filter((e) => !e.wl && (kind === "all" || e.kind === kind)), out = [], groups = new Map();
  for (const x of dayEvents(pool, episodeViewings(pool))) {
    const key = x.n ? x.key + " " + x.watched : "", group = key && groups.get(key);
    if (group) { group.eps.push({ s: x.s, n: x.n }); continue; }
    const row = { watched: x.watched, e: x.e, eps: x.n ? [{ s: x.s, n: x.n }] : [] };
    if (key) groups.set(key, row);
    out.push(row);
  }
  // Nothing records the time of day, so on the same day episodes come first, then
  // the entry added last.
  return out.sort((a, b) => b.watched.localeCompare(a.watched) || !!b.eps.length - !!a.eps.length || (b.e.added || 0) - (a.e.added || 0));
}

// "S1 E8 · S2 E1–E3, E5"
export function episodeText(eps) {
  const seasons = new Map();
  for (const x of [...eps].sort((a, b) => a.s - b.s || a.n - b.n)) {
    if (!seasons.has(x.s)) seasons.set(x.s, []);
    const runs = seasons.get(x.s), last = runs.at(-1);
    if (last && x.n <= last[1] + 1) last[1] = x.n;
    else runs.push([x.n, x.n]);
  }
  return [...seasons].map(([s, runs]) => "S" + s + " " + runs.map(([a, b]) => "E" + a + (b > a ? "–E" + b : "")).join(", ")).join(" · ");
}
