// What is coming out, worked out from TMDB's answers for titles in the library.
// Nothing here is stored in the diary: dates change, so they are looked up again.
import { libraryDomains } from "./library.js";
import { okDate, safeImg } from "./validation.js";

export const plusDays = (date, n) => { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const whole = (n) => Number.isInteger(n) && n > 0;

// The titles worth checking: unwatched films recent enough to have a date ahead, shows
// waiting to be started, and shows being followed (whose episodes are wanted too).
export function followed(domains = libraryDomains(), year = new Date().getFullYear()) {
  const out = new Map();
  for (const rows of domains.watchlist.values()) {
    const e = rows[0];
    if (!e.tmdb || (e.kind === "film" && e.year && e.year < year - 1)) continue;
    out.set(e.kind + e.tmdb, { e, episodes: false });
  }
  for (const { row } of domains.tvProgress.values())
    if (row.tmdb && ["watching", "caught"].includes(row.status)) out.set("tv" + row.tmdb, { e: row, episodes: true });
  return [...out.values()];
}

// TMDB's kinds of release: 2 limited cinema, 3 cinema, 4 digital, 6 television.
export function filmDates(data, region) {
  const here = (data.release_dates?.results || []).find((r) => r.iso_3166_1 === region)?.release_dates || [];
  const first = (...types) => here.filter((r) => types.includes(r.type)).map((r) => okDate(String(r.release_date || "").slice(0, 10))).filter(Boolean).sort()[0] || "";
  const cinema = first(3) || first(2), digital = first(4), television = first(6);
  // Without dates for this country, the film's own date is the best there is.
  return { cinema, digital, television, any: cinema || digital || television ? "" : okDate(data.release_date) };
}
export function showSeasons(data) {
  return (data.seasons || []).filter((s) => whole(s.season_number) && okDate(s.air_date)).map((s) => [s.season_number, s.air_date]).sort((a, b) => a[0] - b[0]);
}
// The seasons whose episodes could still be coming: the newest one that has started,
// unless it began long ago, and any already announced.
export function openSeasons(data, today) {
  const seasons = (data.seasons || []).filter((s) => whole(s.season_number) && s.season_number <= 60 && s.episode_count > 0 && okDate(s.air_date)).sort((a, b) => a.season_number - b.season_number);
  const started = seasons.filter((s) => s.air_date <= today).at(-1);
  return [...(started && started.air_date >= plusDays(today, -500) ? [started] : []), ...seasons.filter((s) => s.air_date > today)].map((s) => s.season_number).slice(0, 3);
}

// -> [{ date, id, title, kind, po, what, name }] in date order. `known` gives what was kept for a title.
export function releaseEvents(titles, known, from) {
  const out = [];
  for (const { e, episodes } of titles) {
    const v = known(e);
    if (!v) continue;
    const add = (date, what, more) => { if (date && date >= from) out.push({ date, id: e.id, title: e.title, kind: e.kind, po: safeImg(e.po), bd: safeImg(e.bd), what, name: "", ...more }); };
    if (e.kind === "film") {
      add(v.film?.cinema, "In cinemas");
      add(v.film?.digital, "Digital release");
      add(v.film?.television, "On TV or streaming");
      add(v.film?.any, "Release");
      continue;
    }
    const byDay = new Map(), covered = new Set();
    if (episodes) for (const [s, n, date, name] of v.episodes || []) {
      covered.add(s);
      const key = date + " " + s;
      byDay.set(key, [...(byDay.get(key) || []), { s, n, date, name }]);
    }
    for (const day of byDay.values()) {
      const a = day[0], b = day.at(-1), label = "S" + a.s + " E" + a.n + (day.length > 1 ? "–E" + b.n : "");
      add(a.date, label, { name: day.length === 1 ? a.name : "", premiere: a.n === 1, episode: true });
    }
    for (const [s, date] of v.seasons || []) if (!covered.has(s)) add(date, s === 1 ? "Series starts" : "Season " + s + " starts", { premiere: true });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

// Groups for the list: today, the rest of this week, next week, then by month.
export function groupEvents(events, today) {
  const weekday = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7, sunday = plusDays(today, 6 - weekday), next = plusDays(sunday, 7), groups = new Map();
  for (const x of events) {
    if (x.date < today) continue;
    const key = x.date === today ? "today" : x.date <= sunday ? "week" : x.date <= next ? "next" : x.date.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  return [...groups];
}
