import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { filterFilmography, personInsights } from "../core/person-filmography.js";
import { personalStars } from "./ratings.js";

const STATUS = { all: "All titles", logged: "Logged", watchlist: "Watchlist", unwatched: "Unwatched", upcoming: "Upcoming" };
const KIND = { all: "Film & TV", film: "Films", tv: "TV shows" };
const SORT = { popular: "Popularity", newest: "Newest first", oldest: "Oldest first", title: "Title (A–Z)", rated: "Your rating" };
const options = (list, value) => Object.entries(list).map(([v, label]) =>
  '<option value="' + v + '"' + (value === v ? ' selected' : '') + '>' + label + '</option>').join("");

function filmographyControls(view) {
  return '<div class="person-film-controls">' +
    '<label class="person-field">Status<select id="person-film-status">' + options(STATUS, view.status) + '</select></label>' +
    '<label class="person-field">Type<select id="person-film-kind">' + options(KIND, view.kind) + '</select></label>' +
    '<label class="person-field person-film-sort">Sort<select id="person-film-sort">' + options(SORT, view.sort) + '</select></label></div>';
}

function filmographyRow(c) {
  const key = esc(c.key);
  const meta = [c.year, c.kind === "tv" ? "TV" : "Film", c.roles?.slice(0, 3).join(" · ")].filter(Boolean).map(esc).join(" · ");
  const label = c.ambiguous ? "Check library match" : ({ logged: "Logged", watchlist: "Watchlist", unwatched: "Unwatched", upcoming: "Upcoming" })[c.status];
  const status = '<span class="person-credit-status ' + (c.ambiguous ? "uncertain" : c.status) + '">' + esc(label) + '</span>';
  const content = '<span class="person-title-poster" aria-hidden="true"><span>' + (c.kind === "tv" ? "TV" : "Film") + '</span>' +
    (c.po ? '<img alt="" loading="lazy" src="' + IMG + 'w185' + c.po + '">' : "") + '</span>' +
    '<span class="person-title-info"><b>' + esc(c.title) + '</b><small>' + meta + '</small><span class="person-credit-meta">' +
    status + (c.upcoming && c.status !== "upcoming" ? '<span class="person-credit-status upcoming">Upcoming</span>' : '') +
    (personalStars(c.rating) || '') + '</span></span>';
  const link = c.record
    ? '<button type="button" class="person-title-row" data-detail="' + esc(c.record.id) + '">' + content + '<span class="person-chevron" aria-hidden="true">›</span></button>'
    : c.ambiguous
      ? '<div class="person-title-row person-uncertain">' + content + '</div>'
      : '<button type="button" class="person-title-row" data-act="p-info" data-credit="' + key + '">' + content + '</button>';
  return '<div class="person-credit-row" data-credit-row="' + key + '">' + link +
    (!c.record && !c.ambiguous ? '<button type="button" class="btn sm person-credit-add" data-act="p-wl" data-credit="' + key + '" aria-label="Add ' +
      esc(c.title) + ' to watchlist"><span aria-hidden="true">+</span> Watchlist</button>' : '') + '</div>';
}

function filmographyResults(rows, view) {
  const matching = filterFilmography(rows, view), visible = matching.slice(0, view.limit);
  return { matching, visible, count: matching.length,
    html: visible.length ? visible.map(filmographyRow).join("") :
      '<p class="hint person-film-empty">' + (rows.length ? "No titles match these filters." : "No credits available yet.") + '</p>',
  };
}

function insightsMarkup(titles, rows, open = false) {
  const { repeats, favourites, watchlist, ratings } = personInsights(titles, rows);
  const values = [["Repeat viewings", repeats], ["Favourites", favourites], ["Watchlist", watchlist]];
  const max = Math.max(1, ...ratings);
  const bars = ratings.map((n,i) => {
    const label = String((i + 1) / 2);
    return '<div class="person-rating-bin" role="img" aria-label="' + label + ' stars: ' + n + (n === 1 ? ' title' : ' titles') + '">' +
      '<span class="person-rating-count" aria-hidden="true">' + n + '</span><span class="person-rating-track" aria-hidden="true"><i style="--bar:' +
      (n / max * 100) + '%"></i></span><small aria-hidden="true">' + label + '</small></div>';
  }).join("");
  return '<div class="person-insight-stats">' + values.map(([label,value]) =>
    '<div><strong data-person-insight="' + esc(label) + '">' + value + '</strong><span>' + label + '</span></div>').join("") + '</div>' +
    '<p class="person-rating-note">Watchlist count is all time. Repeat viewings count additional diary logs.</p>' +
    '<details class="person-rating-details"' + (open ? ' open' : '') + '><summary>Rating distribution</summary>' +
    (ratings.some(Boolean)
      ? '<div class="person-rating-chart" role="group" aria-label="Number of titles by personal star rating">' + bars + '</div>'
      : '<p class="hint">No rated titles yet.</p>') + '</details>';
}
export { filmographyControls, filmographyResults, insightsMarkup };
