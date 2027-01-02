import { episodeLabel } from "../core/episode-diary.js";
import { renderFilters } from "../components/filters.js";
import { stars } from "../components/ratings.js";
import { IMG, MONTHS } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, plural, today } from "../core/format.js";
import { ui } from "../core/state.js";
import { okDate } from "../core/validation.js";
import { openSheet } from "../features/review-editor.js";
import { renderDiary } from "./diary.js";
import { tileScore } from "../services/scores.js";

/* ---------- calendar ---------- */
function ymd(d) {
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
}

function syncCalendarDate() {
  if (["month", "day"].includes(ui.facet?.f)) ui.facet = null;
  if (ui.fm !== "all") ui.fm = ui.cm.slice(5);
  if (ui.fy !== "all") ui.fy = ui.cm.slice(0, 4);
  renderFilters();
  renderDiary();
}

function renderCal(items) {
  const el = $("#cal"),
    by = {};
  items.forEach((e) => {
    if (e.watched) (by[e.watched] = by[e.watched] || []).push(e);
  });
  if (!/^\d{4}-\d{2}$/.test(ui.cm)) {
    const dates = Object.keys(by).sort();
    const last = dates.length ? dates[dates.length - 1] : today();
    ui.cm =
      (ui.fy === "all" ? last.slice(0, 4) : ui.fy) + "-" + (ui.fm === "all" ? last.slice(5, 7) : ui.fm);
  }
  const Y = +ui.cm.slice(0, 4),
    M = +ui.cm.slice(5, 7),
    off = (new Date(Y, M - 1, 1).getDay() + 6) % 7,
    dim = new Date(Y, M, 0).getDate(),
    td = today();
  let n = 0;
  for (let d = 1; d <= dim; d++) n += (by[ui.cm + "-" + String(d).padStart(2, "0")] || []).length;
  let h =
    '<div class="calhead"><button type="button" class="btn sm" data-act="cal-prev" aria-label="Previous month">‹</button><h2>' +
    MONTHS[M - 1] +
    " " +
    Y +
    '</h2><div class="eprow" style="margin:0"><button type="button" class="btn sm" data-act="cal-today">Today</button><button type="button" class="btn sm" data-act="cal-next" aria-label="Next month">›</button></div></div>';
  h +=
    '<p class="hint" style="margin:0 0 10px">' +
    plural(n, "viewing") +
    " this month</p>";
  h +=
    '<div class="calgrid">' +
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
      .map((x) => '<span class="cdw">' + x + "</span>")
      .join("");
  for (let i = 0; i < off; i++) h += '<span class="cd off"></span>';
  for (let d = 1; d <= dim; d++) {
    const key = ui.cm + "-" + String(d).padStart(2, "0"),
      l = by[key] || [],
      f = l[0],
      u = f && f.po ? IMG + "w185" + f.po : "";
    h +=
      '<button type="button" class="cd' +
      (l.length ? " has" : "") +
      (key === td ? " tod" : "") +
      (ui.cd === key ? " sel" : "") +
      '" data-cd="' +
      key +
      '"' +
      (u ? " style=\"--img:url('" + u + "')\"" : "") +
      ' aria-label="' +
      d +
      " " +
      MONTHS[M - 1] +
      (l.length ? ", " + plural(l.length, "viewing") : "") +
      '"><span>' +
      d +
      "</span>" +
      (l.length > 1 ? "<em>" + l.length + "</em>" : "") +
      "</button>";
  }
  h += "</div>";
  if (ui.cd && okDate(ui.cd)) {
    const l = by[ui.cd] || [];
    h +=
      '<div class="f" style="margin-top:16px"><span class="lab">' +
      esc(fmtDate(ui.cd)) +
      "</span>" +
      (l.length
        ? l
            .map(
              (e) =>
                '<button type="button" class="hrow" data-detail="' +
                esc(e.id) +
                (e.episode ? '" data-episode-season="'+e.episode.season+'" data-episode-number="'+e.episode.number+'" data-episode-date="'+esc(e.episode.date) : "") +
                '"><b>' +
                esc(e.title) +
                "</b>" +
                (e.year ? "<span>" + e.year + "</span>" : "") +
                (e.rating ? '<span class="stars">' + stars(e.rating) + "</span>" : "") +
                '<span class="kind ' +
                e.kind +
                '">' +
                (e.episode ? episodeLabel(e) : e.kind === "tv" ? "TV" : "Film") +
                "</span>" +
                (e.rewatch ? "<span>↻</span>" : "") +
                (e.episode ? "" : tileScore(e)) +
                "</button>",
            )
            .join("")
        : '<p class="hint">Nothing logged this day.</p>') +
      '<div class="eprow"><button type="button" class="btn sm pri" data-act="cal-log">+ Log on this day</button></div></div>';
  } else
    h +=
      '<p class="hint" style="margin-top:14px">Tap a day to see what you watched or log something.</p>';
  el.innerHTML = h;
}

function handleCalendar(t, a) {
  if (a === "cal-prev" || a === "cal-next") {
    const Y = +ui.cm.slice(0, 4),
      M = +ui.cm.slice(5, 7) - 1 + (a === "cal-next" ? 1 : -1);
    ui.cm = ymd(new Date(Y, M, 1)).slice(0, 7);
    ui.cd = "";
    return syncCalendarDate();
  }
  if (a === "cal-today") {
    ui.cm = today().slice(0, 7);
    ui.cd = today();
    return syncCalendarDate();
  }
  if (a === "cal-log") return openSheet(null, { date: ui.cd });
  return false;
}

export { handleCalendar, renderCal, ymd };
