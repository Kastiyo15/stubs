// The page for one year or month, opened from Stats at #/stats/2026 or #/stats/2026-10.
import { plural } from "../core/format.js";
import { block, hero, showHero } from "../components/page-hero.js";
import { esc } from "../core/dom.js";
import { raw } from "../core/library.js";
import { summaryHash } from "../core/routes.js";
import { isYear, periods, summarise, summaryName, viewingLog } from "../core/summary.js";
import { viewState } from "../core/state.js";
import { levelPages } from "../features/badges.js";
import { openShareImage } from "../features/share-image.js";
import { episodesOf } from "../services/episodes.js";
import { readGoals } from "../services/goals.js";

const link = (of, text, label, on) => '<a class="btn" href="' + summaryHash(of) + '"' + (label ? ' aria-label="' + label + '"' : "") + (on ? ' aria-current="page"' : "") + ">" + text + "</a>";

export function renderSummary(el) {
  const draw = levelPages(() => { if (viewState.summary) renderSummary(el); });
  if (!draw) { el.innerHTML = '<p class="hint" role="status">Loading…</p>'; return; }
  const { day, numbers, poster, chart, highlights } = draw.yearParts;
  const of = viewState.summary, log = viewingLog(raw(), episodesOf), year = isYear(of), all = periods(log, !year), s = summarise(log, of, { goals: readGoals() });
  const earlier = all.filter((x) => x < of).at(-1), later = all.find((x) => x > of), months = periods(log, true).filter((x) => x.startsWith(of.slice(0, 4)));
  const month = year ? months.at(-1) : of, held = el.contains(document.activeElement) && document.activeElement.getAttribute("href");
  const step = (to, sign, word) => (to ? link(to, sign, word + ", " + summaryName(to)) : '<span class="btn" aria-disabled="true" aria-hidden="true">' + sign + "</span>");
  const sub = !s.count ? "Nothing logged" : plural(s.count, "title") + (s.first === s.last ? " on " + day(s.first) : year ? ", from " + day(s.first) + " to " + day(s.last) : " across " + plural(s.days, "day"));
  showHero(true);
  el.innerHTML = hero({ back: ["#/stats", "Stats"], title: summaryName(of) + (year ? " in review" : ""), sub,
    acts: '<nav class="sum-nav" aria-label="Summary period"><span class="sum-kind">' + link(of.slice(0, 4), "Year", "", year) + (month ? link(month, "Month", "", !year) : "") + "</span>" + step(earlier, "‹", "Previous") + step(later, "›", "Next") + "</nav>" +
      (s.count ? '<button type="button" class="btn pri" data-share-image="' + of + '">Share image</button>' : "") }) +
    '<div class="sum-page">' + (!s.count ? '<div class="empty"><h2>Nothing logged in ' + summaryName(of) + "</h2><p>Titles and episodes with a date in this " + (year ? "year" : "month") + " appear here.</p></div>"
      : numbers(s) + (s.was?.until ? '<p class="note sum-note">Compared with ' + s.was.of + " up to " + day(s.was.until) + ".</p>" : "") +
        (s.best.length ? block("Your highest rated", '<ul class="sum-posters">' + s.best.slice(0, 6).map(poster).join("") + "</ul>") : "") +
        block(year ? "Month by month" : "Week by week", chart(s) + '<p class="note">Films and shows watched in each ' + (year ? "month. Choose one to open it." : "week.") + "</p>") + highlights(s)) + "</div>";
  if (held) (el.querySelector('a[href="' + held + '"]') || el.querySelector("h1")).focus({ preventScroll: true });
}
export function handleSummary(t) {
  if (!t.dataset.shareImage) return false;
  openShareImage(t.dataset.shareImage);
  return true;
}
