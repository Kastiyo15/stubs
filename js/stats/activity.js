import { MONTHS } from "../core/constants.js";
import { fmtDate, parseDate, today } from "../core/format.js";
import { all, uniq } from "../core/library.js";
import { popup } from "../components/dialog.js";
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { dayEvents, episodeViewings } from "../core/viewing-log.js";
import { spoil } from "../features/episodes.js";
import { episodesOf } from "../services/episodes.js";
import { ui } from "../core/state.js";
import { ymd } from "../pages/calendar.js";
import { statBars, statGrid, statMean, statMetrics, statNote, statPanel, statPct } from "./charts.js";

function statTrend(list, years, events) {
  const groups =
    ui.year === "all"
      ? years.slice().reverse()
      : MONTHS.map((_, i) => ui.year + "-" + String(i + 1).padStart(2, "0"));
  const series = groups.map((k) => {
    const a = list.filter((e) => e.watched.startsWith(k));
    const r = uniq(a, "rated", list).filter((e) => e.rating);
    return {
      k,
      n: events.filter((x) => x.watched.startsWith(k)).length,
      logs: a.length,
      r: r.length,
      v: statMean(r),
      label: k.length === 4 ? k : MONTHS[+k.slice(5) - 1].slice(0, 3),
    };
  });
  if (!series.length) return "";
  const fx = (i) =>
    series[i].k.length === 4
      ? 'data-year="' + series[i].k + '"'
      : !series[i].logs ? "" : 'data-fx="month" data-fv="' + series[i].k + '"';
  const period = ui.year === "all" ? "year" : "month";
  let h = statPanel(
    "Viewings by " + period,
    statBars(
      series.map((x) => x.n),
      series.map((x) => x.label),
      fx,
    ),
  );
  const pts = series
    .map((p, i) => ({ x: (100 * (i + 0.5)) / series.length, y: 100 - p.v * 20, i, ...p }))
    .filter((p) => p.r);
  if (pts.length) {
    const path = pts.map((p) => p.x + "," + p.y).join(" ");
    const svg =
      '<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="stat-fill" x2="0" y2="1"><stop stop-color="#53dfce" stop-opacity=".3"/><stop offset="1" stop-color="#53dfce" stop-opacity="0"/></linearGradient></defs><polygon points="' +
      pts[0].x +
      ",100 " +
      path +
      " " +
      pts.at(-1).x +
      ',100" fill="url(#stat-fill)"/><polyline points="' +
      path +
      '" fill="none" stroke="#53dfce" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>';
    h += statPanel(
      "Average rating by " + period,
      '<div class="stat-scroll"><div class="stat-line" style="min-width:' +
        series.length * 48 +
        'px">' +
        svg +
        pts
          .map(
            (p) =>
              "<button " +
              fx(p.i) +
              ' title="' +
              p.label +
              " · " +
              p.r +
              ' rated" style="left:' +
              p.x +
              "%;top:" +
              p.y +
              '%">' +
              p.v.toFixed(2) +
              "</button>",
          )
          .join("") +
        series
          .map(
            (p, i) =>
              '<small style="left:' + (100 * (i + 0.5)) / series.length + '%">' + p.label + "</small>",
          )
          .join("") +
        "</div></div>",
    );
  }
  return h;
}

function statActivity(ctx) {
  const { dated, years, streak, list, kb, films, tv, episodes, events, allEvents } = ctx;
  if (!events.length) return statNote("Add viewing dates to see activity.");
  const days = new Map(),
    week = Array(7).fill(0);
  const withEpisodes = new Set(episodes.map((x) => x.watched));
  events.forEach((e) => {
    days.set(e.watched, (days.get(e.watched) || 0) + 1);
    week[(parseDate(e.watched).getDay() + 6) % 7]++;
  });
  const year = ui.year === "all" ? events.at(-1).watched.slice(0, 4) : ui.year;
  const start = new Date(+year, 0, 1),
    end = new Date(+year + 1, 0, 1);
  const offset = (start.getDay() + 6) % 7,
    weekIndex = (m) =>
      Math.floor((offset + (Date.UTC(+year, m, 1) - Date.UTC(+year, 0, 1)) / 864e5) / 7);
  const weeks = Math.ceil((offset + (Date.UTC(+year, 12, 1) - Date.UTC(+year, 0, 1)) / 864e5) / 7);
  const labels = MONTHS.map(
    (m, i) =>
      '<span style="grid-column:' + (1 + weekIndex(i)) + ' / span 3">' + m.slice(0, 3) + "</span>",
  ).join("");
  let heat =
    '<div class="stat-scroll"><div class="stat-months" style="grid-template-columns:repeat(' +
    weeks +
    ',1fr)">' +
    labels +
    '</div><div class="stat-heat">' +
    "<i></i>".repeat(offset);
  for (let d = start; d < end; d.setDate(d.getDate() + 1)) {
    const k = ymd(d),
      n = days.get(k) || 0,
      title = fmtDate(k) + " · " + n + (n === 1 ? " viewing" : " viewings");
    heat +=
      '<button title="' +
      title +
      '" aria-label="' +
      title +
      '" class="level' +
      Math.min(n, 4) +
      '" ' +
      (!n ? "disabled" : withEpisodes.has(k) ? 'data-day-log="' + k + '"' : 'data-fx="day" data-fv="' + k + '"') +
      "></button>";
  }
  heat +=
    '</div></div><div class="stat-key">Viewings ' +
    ["0", "1", "2", "3", "4+"]
      .map((n, i) => '<span><i class="level' + i + '"></i>' + n + "</span>")
      .join("") +
    "</div>" +
    statNote("Weeks run from Monday to Sunday. Select a day to see what you watched.");
  let compare = "";
  if (ui.year !== "all") {
    const cut = year === today().slice(0, 4) ? today().slice(4) : "-12-31";
    const period = (y) => kb.filter((e) => e.watched.startsWith(String(y)) && e.watched.slice(4) <= cut);
    const a = period(+year),
      b = period(+year - 1),
      count = (y) => allEvents.filter((e) => e.watched.startsWith(String(y)) && e.watched.slice(4) <= cut).length,
      now = count(+year),
      then = count(+year - 1);
    const ar = uniq(a).filter((e) => e.rating),
      br = uniq(b).filter((e) => e.rating);
    const change =
      ar.length && br.length
        ? " Average rating " + statMean(ar).toFixed(2) + "★ vs " + statMean(br).toFixed(2) + "★."
        : "";
    if (then)
      compare = statNote(
        now +
          " viewings in " +
          year +
          " vs " +
          then +
          " in " +
          (+year - 1) +
          " (" +
          (now >= then ? "+" : "") +
          Math.round((100 * (now - then)) / then) +
          "%)" +
          (cut !== "-12-31" ? " through " + fmtDate(today()).slice(0, -5) + " in each year" : "") +
          "." +
          change,
      );
  }
  return (
    statMetrics([
      ["Viewings", events.length, episodes.length ? episodes.length + (episodes.length === 1 ? " is an episode" : " are episodes") : "Including rewatches", 0],
      ["Active days", days.size, "With something watched", 2],
      ["Longest streak", streak + "d", "Consecutive days", 4],
      ["Weekend", statPct(week[5] + week[6], events.length), "Of dated viewings", 3],
    ]) +
    compare +
    statGrid(
      statTrend(dated, [...new Set(events.map((x) => x.watched.slice(0, 4)))].reverse(), events) +
        statPanel("Daily activity · " + year, heat, true) +
        statPanel("Day of the week", statBars(week, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])) +
        statPanel(
          "Unique titles",
          '<div class="stat-ring" style="--share:' +
            statPct(films, films + tv) +
            '"><b>' +
            (films + tv) +
            '</b></div><div class="legend"><span class="kind film">' +
            films +
            ' films</span><span class="kind tv">' +
            tv +
            " TV shows</span></div>",
        ),
    )
  );
}

// Everything watched on one day. The diary only lists entries, not single episodes.
function openDayLog(date) {
  const rows = all(), events = dayEvents(rows, episodeViewings(rows, episodesOf)).filter((x) => x.watched === date);
  const about = (x) => {
    if (!x.n) return x.e.kind === "tv" ? "TV" : "Film";
    const name = episodesOf(x.e)?.seasons.find((s) => s.n === x.s)?.eps.find((y) => y.e === x.n)?.t;
    return "S" + x.s + " E" + x.n + (name && !spoil ? " · " + name : "") + (x.again ? " · again" : "");
  };
  popup(fmtDate(date), events.map((x) => '<button type="button" class="tool-row" data-open-entry="' + esc(x.e.id) + '">' + (x.e.po ? '<img class="tiny" alt="" loading="lazy" src="' + IMG + "w92" + x.e.po + '">' : "") + "<span>" + esc(x.e.title) + "<small>" + esc(about(x)) + "</small></span></button>").join("") || statNote("Nothing logged that day."));
}

export { openDayLog, statActivity };
