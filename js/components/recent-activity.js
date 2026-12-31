// The Recent activity strip on the Diary page, and the days of its full timeline.
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { fmtDate, parseDate, today } from "../core/format.js";
import { episodeText } from "../core/recent-activity.js";
import { personalStars } from "./ratings.js";
import { titleKind } from "./title-card.js";

const ROWS = 5;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// The year is only worth its space when it isn't this one.
const shortDate = (date) => (date.slice(0, 4) === today().slice(0, 4) ? fmtDate(date).slice(0, -5) : fmtDate(date));
const about = (x) => (x.eps.length ? '<span class="kind tv">' + episodeText(x.eps) + "</span>" : titleKind(x.e, true));
// An episode row carries no stars: the rating belongs to the show, not to that day.
const rating = (x) => (x.eps.length ? "" : personalStars(x.e.rating));

const stripRow = (x) => '<li><button type="button" class="recent-row" data-detail="' + esc(x.e.id) + '"><span class="recent-date">' + shortDate(x.watched) + '</span><span class="recent-words"><b>' + esc(x.e.title) + "</b> " + about(x) + "</span>" + rating(x) + "</button></li>";

export function stripHtml(items, open) {
  if (!items.length) return "";
  const latest = items[0];
  return '<details class="diary-recent"' + (open ? " open" : "") + '><summary><span class="recent-head">Recent activity</span><span class="recent-latest">' + shortDate(latest.watched) + " · " + esc(latest.e.title) + (latest.eps.length ? " · " + episodeText(latest.eps) : "") + "</span></summary>" +
    '<ul class="recent-rows">' + items.slice(0, ROWS).map(stripRow).join("") + "</ul>" +
    (items.length > ROWS ? '<button type="button" class="plink recent-all" data-act="recent-all">See all</button>' : "") + "</details>";
}

export function timelineDays(items) {
  let html = "", day = "";
  for (const x of items) {
    if (x.watched !== day) {
      day = x.watched;
      html += "<h3>" + WEEKDAYS[parseDate(day).getDay()] + " " + fmtDate(day) + "</h3>";
    }
    html += '<button type="button" class="tool-row" data-open-entry="' + esc(x.e.id) + '">' + (x.e.po ? '<img class="tiny" alt="" loading="lazy" src="' + IMG + "w92" + esc(x.e.po) + '">' : "") +
      "<span>" + esc(x.e.title) + "<small>" + about(x) + "</small></span>" + rating(x) + "</button>";
  }
  return html;
}
