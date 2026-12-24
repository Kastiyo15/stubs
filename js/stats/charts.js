import { imgOf } from "../components/artwork.js";
import { esc } from "../core/dom.js";
import { avgOf } from "../core/library.js";
import { viewState } from "../core/state.js";

/* ---------- stats ---------- */
function bars(rows, max, fmt, fx) {
  return (
    '<div class="rows">' +
    rows
      .map((r) => {
        const inner =
          '<span class="n" title="' +
          esc(r.name) +
          '">' +
          esc(r.name) +
          '</span><span class="bar"><i style="width:' +
          Math.max(4, Math.round((r.n / max) * 100)) +
          '%"></i></span><span class="v">' +
          fmt(r) +
          "</span>";
        return fx
          ? '<button type="button" class="row fx" ' + fx(r) + ">" + inner + "</button>"
          : '<div class="row">' + inner + "</div>";
      })
      .join("") +
    "</div>"
  );
}

function cols(vals, labels, fx) {
  const max = Math.max(1, ...vals);
  return (
    '<div class="cols">' +
    vals
      .map((v, i) => {
        const inner =
            (v ? "<em>" + v + "</em>" : "") +
            '<i class="' +
            (v ? "" : "z") +
            '" style="height:' +
            (v ? Math.max(4, (v / max) * 80) : 2) +
            '%"></i><small>' +
            labels[i] +
            "</small>",
          a = v && fx ? fx(i) : "";
        return a
          ? '<button type="button" class="col" ' + a + ">" + inner + "</button>"
          : '<div class="col">' + inner + "</div>";
      })
      .join("") +
    "</div>"
  );
}

const fxFacet = (f) => (r) => 'data-fx="' + f + '" data-fv="' + esc(r.value ?? r.name) + '"';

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

const statPanel = (heading, body, wide = false) =>
  '<section class="panel' + (wide ? " full" : "") + '"><h3>' + heading + "</h3>" + body + "</section>";

const statNote = (t) => '<p class="hint">' + t + "</p>";

const statGrid = (body) => '<div class="stat-grid">' + body + "</div>";

const statIcons = [
  "M3 4h18v16H3zM3 9h18M8 4v5m8-5v5M3 15h18M8 15v5m8-5v5",
  "M3 5h18v14H3zM8 5v14M16 5v14M3 12h5m8 0h5",
  "M2 5h20v13H2zM8 21h8M12 18v3",
  "M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z",
  "M12 3a9 9 0 1 0 .1 0M12 7v5l4 2",
];

function statMetrics(rows) {
  return (
    '<div class="stat-kpis">' +
    rows
      .map(
        ([name, num, note, i]) =>
          '<div class="stat-kpi tone' +
          i +
          '"><span><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
          statIcons[i] +
          '"/></svg>' +
          name +
          "</span><b>" +
          num +
          "</b><small>" +
          note +
          "</small></div>",
      )
      .join("") +
    "</div>"
  );
}

function statFeature(label, e, sub) {
  const art = imgOf(e);
  return (
    '<button class="stat-feature" data-detail="' +
    esc(e.id) +
    '"' +
    (art ? ' style="--art:url(' + esc(art) + ')"' : "") +
    "><span>" +
    label +
    "</span><b>" +
    esc(e.title) +
    "</b><small>" +
    esc(sub) +
    "</small></button>"
  );
}

function statBars(values, labels, fx) {
  return (
    '<div class="stat-scroll"><div style="min-width:' +
    values.length * 32 +
    'px">' +
    cols(values, labels, fx) +
    "</div></div>"
  );
}

const statRank = (rows, min = 1) =>
  rows
    .filter((x) => x.r >= min)
    .sort((a, b) => b.sum / b.r - a.sum / a.r || b.r - a.r || a.name.localeCompare(b.name));

function statMore(rows, limit, label, action = "View all " + rows.length + " " + label) {
  return (
    rows.slice(0, limit).join("") +
    (rows.length > limit
      ? '<details class="stat-more"><summary><span>' +
        action +
        "</span><span>Show fewer</span></summary>" +
        rows.slice(limit).join("") +
        "</details>"
      : "")
  );
}

function statRanking(rows, field, total) {
  if (!rows.length) return statNote("No matching titles with this information.");
  const high = field === "genres" && viewState.genreOrder === "rating";
  const share = field === "languages" || field === "originalLanguage";
  return statMore(
    rows.map((r) => {
      const w = high ? r.sum / r.r / 5 : r.n / (share ? Math.max(1, total) : rows[0].n);
      return (
        '<button class="rank-line" ' +
        fxFacet(field)(r) +
        "><span>" +
        esc(r.name) +
        '</span><span class="bar"><i style="width:' +
        100 * w +
        '%"></i></span><b>' +
        r.n +
        "</b><small>" +
        (share ? statPct(r.n, total) : r.r ? avgOf(r) + " ★" : "–") +
        "</small></button>"
      );
    }),
    7,
    field === "originalLanguage" ? "original languages" : field,
  );
}

export {
  fxPerson,
  longestStreak,
  statBars,
  statFeature,
  statGrid,
  statMean,
  statMetrics,
  statMore,
  statNote,
  statPanel,
  statPct,
  statRank,
  statRanking,
  tl,
};
