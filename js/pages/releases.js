// The Calendar page: what is coming out for titles in this library. The diary's own
// calendar, of past viewings, is js/pages/calendar.js.
import { block } from "../components/page-hero.js";
import { IMG, MONTHS } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, today } from "../core/format.js";
import { readPreferenceRaw, writePreferenceRaw } from "../core/preference-store.js";
import { regionCode } from "../core/region.js";
import { followed, groupEvents, plusDays, releaseEvents } from "../core/releases.js";
import { ui } from "../core/state.js";
import { hideEpisodes } from "../core/spoilers.js";
import { canLookUp, lookupHelp } from "../services/film-access.js";
import { checking, checkReleases, keptDates, needsCheck } from "../services/releases.js";

const page = { mode: "", kind: "all", month: "", day: "", error: "" };
const chosenMode = () => page.mode || readPreferenceRaw("calendarmode") || (matchMedia("(max-width: 700px)").matches ? "list" : "month");
const regionName = () => { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(regionCode()); } catch { return regionCode(); } };
const chip = (name, value, label, on, look = "chip") => '<button type="button" class="' + look + '" data-cal-' + name + '="' + value + '" aria-pressed="' + on + '">' + label + "</button>";
const nice = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const subject = (x) => x.what + (x.name && !hideEpisodes() ? " · " + x.name : "");

const row = (x) => '<li><button type="button" class="release-row" data-detail="' + esc(x.id) + '">' + (x.po ? '<img alt="" loading="lazy" src="' + IMG + "w92" + x.po + '">' : '<span class="noposter"></span>') +
  "<span><b>" + esc(x.title) + '</b><small><span class="kind ' + x.kind + '">' + (x.kind === "tv" ? "TV" : "Film") + "</span> · " + esc(subject(x)) + "</small></span><time datetime=\"" + x.date + '">' + esc(x.date === today() ? "Today" : nice(x.date)) + "</time></button></li>";
const rows = (events) => '<ul class="releases">' + events.map(row).join("") + "</ul>";

function listHtml(events) {
  const now = today(), titles = { today: "Today", week: "This week", next: "Next week" };
  const groups = groupEvents(events, now);
  return groups.length ? groups.map(([key, items]) => block(titles[key] || (key === now.slice(0, 7) ? "Later in " : "") + MONTHS[+key.slice(5) - 1] + (key.slice(0, 4) === now.slice(0, 4) ? "" : " " + key.slice(0, 4)), rows(items))).join("") : "";
}
function monthHtml(events) {
  const y = +page.month.slice(0, 4), m = +page.month.slice(5), days = new Date(y, m, 0).getDate(), lead = (new Date(y, m - 1, 1).getDay() + 6) % 7, by = new Map();
  for (const x of events) if (x.date.startsWith(page.month)) by.set(x.date, [...(by.get(x.date) || []), x]);
  let h = '<div class="calhead"><button type="button" class="btn sm" data-cal-move="-1" aria-label="Previous month"' + (page.month <= today().slice(0, 7) ? " disabled" : "") + ">‹</button><h2>" + MONTHS[m - 1] + " " + y + '</h2><button type="button" class="btn sm" data-cal-move="1" aria-label="Next month">›</button></div><div class="calgrid release-grid">' +
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => '<span class="cdw">' + d + "</span>").join("") + '<span class="cd off"></span>'.repeat(lead);
  for (let d = 1; d <= days; d++) {
    const date = page.month + "-" + String(d).padStart(2, "0"), items = by.get(date) || [], first = items[0], art = items.find((x) => x.po)?.po;
    h += '<button type="button" class="cd' + (first ? " has" : "") + (date === today() ? " tod" : "") + (page.day === date ? " sel" : "") + '" data-cal-day="' + date + '" aria-pressed="' + (page.day === date) + '"' + (art ? " style=\"--img:url('" + IMG + "w185" + art + "')\"" : "") +
      ' aria-label="' + esc(d + " " + MONTHS[m - 1] + (items.length ? ": " + items.map((x) => x.title + ", " + x.what).join("; ") : ", nothing due")) + '"><span>' + d + "</span>" +
      (first ? "<i>" + esc(first.title) + (first.episode ? " " + esc(first.what) : "") + "</i>" : "") + (items.length > 1 ? "<em>" + items.length + "</em>" : "") + "</button>";
  }
  h += "</div>";
  if (page.day.startsWith(page.month)) h += block(esc(nice(page.day)), by.has(page.day) ? rows(by.get(page.day)) : '<p class="hint">Nothing due that day.</p>');
  else h += '<p class="hint">' + (by.size ? "Choose a day to see everything due." : "Nothing dated this month yet.") + "</p>";
  return h;
}
function statusHtml(titles) {
  const run = checking(), oldest = titles.map((t) => keptDates(t.e)?.at).filter(Boolean).sort((a, b) => a - b)[0];
  const when = oldest ? new Date(oldest) : null, date = when && when.getFullYear() + "-" + String(when.getMonth() + 1).padStart(2, "0") + "-" + String(when.getDate()).padStart(2, "0");
  const said = run ? "Checking " + Math.min(run.at + 1, run.of) + " of " + run.of + "…" : page.error ? page.error : !canLookUp() ? lookupHelp("check for new dates") : date ? "Checked " + (date === today() ? "today" : fmtDate(date)) : "";
  return "Film dates for " + esc(regionName()) + ", from TMDB. " + esc(said) + (!run && canLookUp() && titles.length ? ' <button type="button" class="plink" data-cal-refresh="1">Check again</button>' : "");
}

export function renderReleases(entering = false) {
  const el = $("#calendar"), titles = followed(), now = today();
  if (!page.month || page.month < now.slice(0, 7)) page.month = now.slice(0, 7);
  const all = releaseEvents(titles, keptDates, now.slice(0, 8) + "01"), events = all.filter((x) => page.kind === "all" || x.kind === page.kind), ahead = all.filter((x) => x.date >= now), mode = chosenMode();
  const soon = ahead.filter((x) => x.date <= plusDays(now, 6)).length;
  $("#count").textContent = titles.length ? (ahead.length ? soon + " in the next 7 days · " + ahead.length + " with dates" : "Nothing dated yet") : "What’s coming out for your titles";
  const undated = titles.filter(({ e }) => e.kind === "film" && (page.kind === "all" || page.kind === "film") && keptDates(e) && !Object.values(keptDates(e).film || {}).some(Boolean)).map((t) => t.e);
  const focus = document.activeElement?.closest?.("#calendar [data-cal-day], #calendar [data-cal-mode], #calendar [data-cal-kind], #calendar [data-cal-move]"), name = focus && [...focus.attributes].find((a) => a.name.startsWith("data-cal-"));
  el.innerHTML = '<div class="tb-chips release-bar"><span class="seg" role="group" aria-label="Layout">' + chip("mode", "month", "Month", mode === "month", "") + chip("mode", "list", "List", mode === "list", "") + '</span><span role="group" aria-label="Type">' +
    [["all", "All"], ["film", "Films"], ["tv", "TV"]].map(([v, l]) => chip("kind", v, l, page.kind === v)).join("") + "</span></div>" +
    (!titles.length ? '<div class="empty"><h2>Nothing to follow yet</h2><p>Add films and shows to your watchlist, or mark a show as Watching, and their release dates appear here.</p></div>'
      : mode === "month" ? monthHtml(events) : listHtml(events) || '<p class="hint">' + (checking() ? "Looking for dates…" : "Nothing dated yet. New dates appear here as they’re announced.") + "</p>") +
    (undated.length ? '<details class="release-undated"><summary>' + undated.length + (undated.length === 1 ? " film" : " films") + ' with no date yet</summary><p class="plinks">' + undated.map((e) => '<button type="button" class="plink" data-detail="' + esc(e.id) + '">' + esc(e.title) + "</button>").join("") + "</p></details>" : "") +
    '<p class="note release-status" role="status">' + statusHtml(titles) + "</p>";
  if (name) el.querySelector("[" + name.name + '="' + name.value + '"]:not([disabled])')?.focus({ preventScroll: true });
  if (entering && canLookUp() && navigator.onLine !== false && titles.some((t) => needsCheck(t))) void refresh(false);
}
async function refresh(force) {
  const showing = () => ui.view === "calendar";
  page.error = "";
  // Redrawing for every answer would be jumpy, so the page follows at most once a second.
  let drawn = Date.now();
  const line = () => { const el = $("#calendar .release-status"); if (el && showing()) el.innerHTML = statusHtml(followed()); };
  const job = checkReleases(followed(), { force, wanted: showing, changed: () => { if (showing() && Date.now() - drawn > 1000) { drawn = Date.now(); renderReleases(); } else line(); } });
  line();
  const { error } = await job;
  page.error = error;
  if (showing()) renderReleases();
}
export function handleReleases(t) {
  const d = t.dataset;
  if (d.calMode) { page.mode = d.calMode; writePreferenceRaw("calendarmode", d.calMode); renderReleases(); return true; }
  if (d.calKind) { page.kind = d.calKind; renderReleases(); return true; }
  if (d.calDay) { page.day = page.day === d.calDay ? "" : d.calDay; renderReleases(); return true; }
  if (d.calMove) { const [y, m] = page.month.split("-").map(Number), to = new Date(y, m - 1 + Number(d.calMove), 1); page.month = to.getFullYear() + "-" + String(to.getMonth() + 1).padStart(2, "0"); renderReleases(); return true; }
  if (d.calRefresh) { void refresh(true); return true; }
  return false;
}
