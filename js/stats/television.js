import { stars } from "../components/ratings.js";
import { IMG, MONTHS } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { all, keyer, newestFirst } from "../core/library.js";
import { ui } from "../core/state.js";
import { STATUS } from "../core/validation.js";
import { myCol } from "../features/episodes.js";
import { airedEp, parseSeasons } from "../features/progress.js";
import { fmtDate } from "../core/format.js";
import { allEpisodeTime } from "../core/viewing-log.js";
import { episodesOf, hasEpisodes, hasLengths, loadEpisodeLengths } from "../services/episodes.js";
import { canLookUp } from "../services/film-access.js";
import { hours } from "./watchlist.js";
import { statBars, statGrid, statMetrics, statMore, statNote, statPanel, statPct, tl } from "./charts.js";

// One episode or season per series, even when a diary contains repeat viewings.
function tvSummary(list) {
  const tv = list
      .filter((e) => e.kind === "tv")
      .sort((a, b) => newestFirst(b, a)),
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
    const cached = episodesOf(e);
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
    const cached = episodesOf(g.e);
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

// Shows whose episode lengths aren't on this device yet, and can be looked up.
const needLengths = () => {
  const latest = new Map();
  const rows = all().filter((e) => e.kind === "tv" && hasEpisodes(e) && (e.seasons || Object.keys(e.eps).length)), key = keyer(rows);
  for (const e of rows.sort(newestFirst)) if (!latest.has(key(e))) latest.set(key(e), e);
  return [...latest.values()].filter((e) => e.tmdb && canLookUp() && !hasLengths(e));
};
let loading = null;
const AT_ONCE = 40;
export async function loadLengths(redraw) {
  if (loading) return;
  const rows = needLengths().slice(0, AT_ONCE), here = () => ui.view === "stats", say = () => { const el = document.querySelector("#tv-lengths"); if (el) el.textContent = loading.error || "Loading " + Math.min(loading.at + 1, rows.length) + " of " + rows.length + "…"; };
  loading = { at: 0, error: "" };
  redraw();
  for (const e of rows) {
    say();
    try { await loadEpisodeLengths(e); }
    catch (error) { loading.error = error.message; break; }
    loading.at++;
    if (!here()) break;
  }
  const { error } = loading;
  loading = null;
  if (here()) { redraw(); if (error) { const el = document.querySelector("#tv-lengths"); if (el) el.textContent = error; } }
}

function episodePanels(episodes) {
  if (!episodes.length) return "";
  const days = new Map(), shows = new Map(), year = ui.year !== "all";
  for (const x of episodes) {
    days.set(x.watched, (days.get(x.watched) || 0) + 1);
    const s = shows.get(x.key) || { e: x.e, n: 0, m: 0 };
    s.n++; s.m += x.m; shows.set(x.key, s);
  }
  const [best, most] = [...days].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0], timed = episodes.filter((x) => x.m);
  const keys = year ? MONTHS.map((_, i) => ui.year + "-" + String(i + 1).padStart(2, "0")) : [...new Set(episodes.map((x) => x.watched.slice(0, 4)))];
  const line = (label, value) => '<div class="hl"><span>' + label + "</span><b>" + value + "</b></div>";
  return statGrid(statPanel("Episodes by " + (year ? "month" : "year"), statBars(keys.map((k) => episodes.filter((x) => x.watched.startsWith(k)).length), keys.map((k) => (year ? MONTHS[+k.slice(5) - 1].slice(0, 3) : k)))) +
    statPanel("Most watched shows", statMore([...shows.values()].sort((a, b) => b.n - a.n || b.m - a.m).map(({ e, n, m }) => '<button class="stat-pair" data-detail="' + esc(e.id) + '">' + (e.po ? '<img alt="" loading="lazy" src="' + IMG + "w92" + e.po + '">' : "") + "<span><b>" + esc(e.title) + "</b><small>" + (m ? hours(m) : "Length not known") + "</small></span><strong>" + n + (n === 1 ? " episode" : " episodes") + "</strong></button>"), 5, "shows")) +
    statPanel("Episode records", line("Most in a day", '<button type="button" class="plink" data-day-log="' + best + '">' + most + " · " + fmtDate(best) + "</button>") + line("Days with an episode", days.size) + (timed.length ? line("Average episode", Math.round(timed.reduce((n, x) => n + x.m, 0) / timed.length) + " min") : "") + line("Watched again", episodes.filter((x) => x.again).length)));
}

function statTV({ list, kb, episodes }) {
  const year = ui.year !== "all";
  // A show can have episodes in this year without an entry dated in it.
  const shows = tvSummary([...new Map([...list, ...episodes.map((x) => x.e)].map((e) => [e.id, e])).values()]);
  if (!shows.length)
    return statNote("No shows in this selection. Choose TV or All titles and check the year.");
  const total = (k) => shows.reduce((n, g) => n + g[k].size, 0),
    complete = shows.filter((g) => g.e.status === "completed").length;
  const ratedEpisodes = shows.flatMap((g) => [...g.er.values()]),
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
  const time = year ? { minutes: episodes.reduce((n, x) => n + x.m, 0), unknown: episodes.filter((x) => !x.m).length } : allEpisodeTime(kb, episodes, episodesOf);
  const waiting = needLengths(), some = Math.min(waiting.length, AT_ONCE);
  const metrics = statMetrics([
    ["TV shows", shows.length, "Unique series", 2],
    year ? ["Episodes watched", episodes.length, "By their own dates", 0] : ["Episodes tracked", total("episodes"), "Excludes repeats", 0],
    ["TV time", hours(time.minutes), time.unknown ? time.unknown + (time.unknown === 1 ? " episode" : " episodes") + " without a length" : "From real episode lengths", 4],
    ...(year ? [] : [["Seasons watched", total("seasons"), "Marked or fully tracked", 1]]),
    ["Completion", statPct(complete, shows.length), complete + " completed", 3],
  ]);
  const note =
    (ui.year !== "all"
      ? "Episodes and TV time count episodes dated in " + ui.year + ". "
      : time.undated ? time.undated.toLocaleString("en-GB") + (time.undated === 1 ? " episode has" : " episodes have") + " no date, so " + (time.undated === 1 ? "it counts" : "they count") + " in these all-time totals but not in any year or in your activity. " : "") +
    "Each show uses its latest logged status." +
    (!year && total("unknown") ? " Seasons without episode counts are excluded from the episode total." : "");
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
  const lengths = loading || waiting.length ? '<p class="hint"><span id="tv-lengths" role="status">' + (loading ? "Loading…" : waiting.length + (waiting.length === 1 ? " show has" : " shows have") + " no episode lengths on this device.") + "</span>" + (loading ? "" : ' <button type="button" class="plink" data-lengths="1">Load ' + (some < waiting.length ? "the next " + some : some === 1 ? "it" : "them") + "</button>") + "</p>" : "";
  let h = metrics + statNote(note) + lengths + episodePanels(episodes) + '<div class="tv-statuses">' + statuses + "</div>";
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
      ratedEpisodes.length
        ? ranked(ratedEpisodes)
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
