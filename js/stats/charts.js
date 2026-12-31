import { esc } from "../core/dom.js";

const fxPerson = (f) => (r) => 'data-fx="p:' + f + '" data-fv="' + esc(r.name) + '"';

function longestStreak(dates) {
  const a = [...new Set(dates.filter(Boolean))].sort();
  let best = 0,
    cur = 0,
    prev = null;
  for (const d of a) {
    const t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
    cur = prev !== null && t - prev === 864e5 ? cur + 1 : 1;
    prev = t;
    if (cur > best) best = cur;
  }
  return best;
}

const tl = (e) =>
  '<button type="button" class="plink" data-detail="' + esc(e.id) + '">' + esc(e.title) + "</button>";

const statMean = (a) => (a.length ? a.reduce((n, x) => n + x.rating, 0) / a.length : 0);

const statPct = (n, d) => (d ? Math.round((100 * n) / d) + "%" : "–");

const statNote = (t) => '<p class="hint">' + t + "</p>";

const statRank = (rows, min = 1) =>
  rows
    .filter((x) => x.r >= min)
    .sort((a, b) => b.sum / b.r - a.sum / a.r || b.r - a.r || a.name.localeCompare(b.name));

export { fxPerson, longestStreak, statMean, statNote, statPct, statRank, tl };
