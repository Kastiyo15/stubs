import { stars } from "../components/ratings.js";
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { keyer } from "../core/library.js";
import { ui } from "../core/state.js";
import { STATUS } from "../core/validation.js";
import { myCol } from "../features/episodes.js";
import { airedEp, parseSeasons } from "../features/progress.js";
import { epsCached } from "../services/omdb.js";
import { statGrid, statMetrics, statMore, statNote, statPanel, statPct, tl } from "./charts.js";

// One episode or season per series, even when a diary contains repeat viewings.
function tvSummary(list) {
  const tv = list
      .filter((e) => e.kind === "tv")
      .sort((a, b) => a.watched.localeCompare(b.watched) || a.u - b.u),
    kf = keyer(tv),
    groups = new Map();
  for (const e of tv) {
    const k = kf(e);
    if (!groups.has(k))
      groups.set(k, {
        episodes: new Set(),
        seasons: new Set(),
        er: new Map(),
        sr: new Map(),
        unknown: new Set(),
      });
    const g = groups.get(k);
    g.e = e;
    const cached = e.imdb ? epsCached(e.imdb) : null;
    for (const [s, nums] of Object.entries(e.eps)) for (const n of nums) g.episodes.add(+s + "." + n);
    for (const s of parseSeasons(e.seasons)) {
      if (!s || s > 60) continue;
      const catalog = cached?.seasons?.find((a) => a.n === s)?.eps || [];
      const limit = e.sn[s];
      const aired = catalog.filter((a) => airedEp(a) && a.e > 0);
      if (aired.length) {
        for (const ep of aired) if (!limit || ep.e <= limit) g.episodes.add(s + "." + ep.e);
      } else if (limit) {
        for (let n = 1; n <= limit; n++) g.episodes.add(s + "." + n);
      } else g.unknown.add(s);
      if (!catalog.length || catalog.every((a) => airedEp(a) && (!limit || a.e <= limit)))
        g.seasons.add(s);
    }
    for (const [key, r] of Object.entries(e.epr))
      if (r) {
        const [s, n] = key.split(".").map(Number);
        if (!s || !n) continue;
        const title = cached?.seasons?.find((x) => x.n === s)?.eps?.find((x) => x.e === n)?.t;
        g.er.set(key, { e, r, label: "S" + s + " E" + n + (title ? " · " + title : "") });
      }
    for (const [s, r] of Object.entries(e.sr)) if (+s && r) g.sr.set(+s, { e, r, label: "Season " + s });
  }
  const shows = [...groups.values()].reverse();
  for (const g of shows) {
    const cached = g.e.imdb ? epsCached(g.e.imdb) : null;
    for (const season of cached?.seasons || []) {
      if (
        season.eps.length &&
        season.eps.every((x) => airedEp(x) && g.episodes.has(season.n + "." + x.e))
      )
        g.seasons.add(season.n);
    }
  }
  return shows;
}

function statTV({ list }) {
  const shows = tvSummary(list);
  if (!shows.length)
    return statNote("No shows in this selection. Choose TV or All titles and check the year.");
  const total = (k) => shows.reduce((n, g) => n + g[k].size, 0),
    complete = shows.filter((g) => g.e.status === "completed").length;
  const episodes = shows.flatMap((g) => [...g.er.values()]),
    seasons = shows.flatMap((g) => [...g.sr.values()]);
  const changes = [];
  for (const g of shows)
    for (const [s, x] of g.sr) {
      const before = g.sr.get(s - 1);
      if (before && before.r !== x.r)
        changes.push({
          e: x.e,
          r: x.r - before.r,
          label: "S" + (s - 1) + " → S" + s + " · " + before.r + " to " + x.r + " ★",
        });
    }
  const metrics = statMetrics([
    ["TV shows", shows.length, "Unique series", 2],
    ["Episodes tracked", total("episodes"), "Excludes repeats", 0],
    ["Seasons watched", total("seasons"), "Marked or fully tracked", 1],
    ["Completion", statPct(complete, shows.length), complete + " completed", 3],
  ]);
  const note =
    (ui.year !== "all"
      ? "Based on entries logged in " + ui.year + ". Individual episode dates aren’t recorded. "
      : "") +
    "Each show uses its latest logged status. Episode totals use watched ticks and season records with known episode counts." +
    (total("unknown") ? " Seasons without episode counts are excluded from the episode total." : "");
  const statuses = Object.entries(STATUS)
    .map(([key, label]) => {
      const items = shows.filter((g) => g.e.status === key);
      return (
        '<details class="tv-status"' +
        (items.length ? "" : " data-empty") +
        "><summary>" +
        label +
        "<b>" +
        items.length +
        "</b></summary>" +
        items
          .map(
            ({ e }) =>
              '<button class="hrow" data-detail="' +
              esc(e.id) +
              '"><b>' +
              esc(e.title) +
              '</b><span class="stars">' +
              stars(e.rating) +
              "</span></button>",
          )
          .join("") +
        "</details>"
      );
    })
    .join("");
  const ranked = (arr, delta = false) =>
    statMore(
      arr
        .sort(
          (a, b) =>
            (delta ? Math.abs(b.r) - Math.abs(a.r) : b.r - a.r) ||
            b.e.watched.localeCompare(a.e.watched),
        )
        .map(
          ({ e, r, label }) =>
            '<button class="stat-pair" data-detail="' +
            esc(e.id) +
            '">' +
            (e.po ? '<img alt="" loading="lazy" src="' + IMG + "w92" + e.po + '">' : "") +
            "<span><b>" +
            esc(e.title) +
            "</b><small>" +
            esc(label) +
            '</small></span><strong class="' +
            (delta ? (r > 0 ? "up" : "down") : "stars") +
            '">' +
            (delta && r > 0 ? "+" : "") +
            r +
            " ★</strong></button>",
        ),
      5,
      "ratings",
    );
  let h = metrics + statNote(note) + '<div class="tv-statuses">' + statuses + "</div>";
  const matrix = shows.filter((g) => g.sr.size);
  if (matrix.length) {
    const cols = Math.max(...matrix.flatMap((g) => [...g.sr.keys()]));
    const cells = (fn) => Array.from({ length: cols }, (_, i) => fn(i + 1)).join("");
    const rows = matrix
      .map(
        (g) =>
          '<tr><th scope="row">' +
          tl(g.e) +
          "</th>" +
          cells((i) => {
            const x = g.sr.get(i);
            return (
              "<td>" +
              (x
                ? '<button data-detail="' +
                  esc(x.e.id) +
                  '" aria-label="' +
                  esc(g.e.title) +
                  " season " +
                  i +
                  " · " +
                  x.r +
                  ' out of 5" style="background:' +
                  myCol(x.r) +
                  '">' +
                  x.r.toFixed(1) +
                  "</button>"
                : "–") +
              "</td>"
            );
          }) +
          "</tr>",
      )
      .join("");
    h += statPanel(
      "Your season ratings",
      '<div class="stat-scroll season-scroll"><table class="season-grid"><thead><tr><th>Series</th>' +
        cells((i) => '<th scope="col">S' + i + "</th>") +
        "</tr></thead><tbody>" +
        rows +
        "</tbody></table></div>" +
        statNote("Personal ratings out of five. A dash means no season rating."),
      true,
    );
  }
  const up = changes.filter((x) => x.r > 0),
    down = changes.filter((x) => x.r < 0).sort((a, b) => a.r - b.r);
  const shifts =
    (up.length ? statPanel("Biggest season improvements", ranked(up, true)) : "") +
    (down.length ? statPanel("Biggest season declines", ranked(down, true)) : "");
  h += statGrid(
    statPanel(
      "Highest-rated episodes",
      episodes.length
        ? ranked(episodes)
        : statNote("Rate individual episodes from a show’s Episodes screen to see them here."),
    ) +
      statPanel(
        "Highest-rated seasons",
        seasons.length
          ? ranked(seasons)
          : statNote("Add season ratings on a show to compare them here."),
      ) +
      shifts,
  );
  return h;
}

export { statTV };
