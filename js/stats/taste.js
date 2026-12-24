import { countryName } from "../core/title-location.js";
import { locationStats } from "../core/location-stats.js";
import { imgOf } from "../components/artwork.js";
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { avgOf, tally } from "../core/library.js";
import { viewState } from "../core/state.js";
import { tasteWorld } from "../data/world-map.js";
import { statGrid, statNote, statPanel, statRank, statRanking } from "./charts.js";

const regions = tasteWorld
  .concat([
    ["HK", "Hong Kong", ""],
    ["SG", "Singapore", ""],
    ["MT", "Malta", ""],
  ])
  .map(([code, name, d]) => ({ code, name, d, keys: new Set([countryName(code).toLowerCase(), countryName(name).toLowerCase()]) }));

function worldPanel(rows) {
  if (!rows.length) return statNote("Fill in country metadata to see the map.");
  const markers = { HK: [1765, 376], SG: [1703, 502], MT: [1167, 295] };
  const geo = regions
    .map(({ code, d, keys }) => {
      const r = rows.find((x) => keys.has(x.name.toLowerCase()));
      const shade = r ? Math.max(1, Math.ceil((Math.log1p(r.n) / Math.log1p(rows[0].n)) * 5)) : 0;
      const attr = r ? ' data-country="' + esc(r.name) + '" class="shade' + shade + '"' : "";
      const title = r ? "<title>" + esc(r.name) + " · " + r.n + "</title>" : "";
      if (!d)
        return r
          ? '<circle cx="' +
              markers[code][0] +
              '" cy="' +
              markers[code][1] +
              '" r="9"' +
              attr +
              ">" +
              title +
              "</circle>"
          : "";
      return '<path d="' + d + '"' + attr + ">" + title + "</path>";
    })
    .join("");
  return (
    '<div class="world-layout"><div><svg class="world-map" viewBox="0 0 2160 870" aria-label="Countries by title count" role="img">' +
    geo +
    '</svg><div class="map-label"><span id="map-readout">Select a highlighted country to open its titles</span><span>Fewer <i></i> More</span></div></div><div>' +
    statRanking(rows, "countries") +
    statNote(
      "Titles can have multiple countries of origin or production. Small territories and unmatched names are listed here even if absent from the map.",
    ) +
    "</div></div>"
  );
}

function statTaste({ u }) {
  const genres = tally(u, "genres");
  const { countries, languages, originalLanguages, countryKnown, originalKnown, total } = locationStats(u);
  const decades = new Map();
  for (const e of u)
    if (e.year) {
      const decade = Math.floor(e.year / 10) * 10;
      if (!decades.has(decade)) decades.set(decade, []);
      decades.get(decade).push(e);
    }
  const years = [...decades].sort((a, b) => a[0] - b[0]),
    largest = Math.max(1, ...years.map((x) => x[1].length));
  const best = statRank(genres, 3)[0];
  const note = best
    ? '<p class="taste-note">Highest rated with at least three ratings · <b>' +
      esc(best.name) +
      " · " +
      avgOf(best) +
      "★</b></p>"
    : "";
  const modes =
    '<div class="rank-modes">' +
    [
      ["count", "Most logged"],
      ["rating", "Highest rated"],
    ]
      .map(
        ([v, t]) =>
          '<button class="chip" data-genre-sort="' +
          v +
          '" aria-pressed="' +
          (viewState.genreOrder === v) +
          '">' +
          t +
          "</button>",
      )
      .join("") +
    "</div>";
  const barsHtml = years
    .map(([d, items]) => {
      const e = items
        .slice()
        .sort((a, b) => b.rating - a.rating || b.last.localeCompare(a.last))
        .find((x) => x.po || x.bd);
      const src = e ? (e.po ? IMG + "w185" + e.po : imgOf(e)) : "";
      return (
        '<button class="era" data-fx="decade" data-fv="' +
        d +
        '" title="' +
        d +
        "s · " +
        items.length +
        " titles" +
        (e ? " · " + esc(e.title) : "") +
        '">' +
        (e
          ? '<img alt="' + esc(e.title) + '" loading="lazy" src="' + src + '">'
          : '<span class="blank-era"></span>') +
        "<b>" +
        items.length +
        '</b><i style="height:' +
        Math.max(4, (items.length / largest) * 92) +
        'px"></i><span>' +
        d +
        "s</span></button>"
      );
    })
    .join("");
  return statGrid(
    statPanel(
      "Genres",
      modes +
        statRanking(viewState.genreOrder === "rating" ? statRank(genres) : genres, "genres") +
        note +
        statNote("Counts include all titles. Averages use rated titles only."),
    ) +
      statPanel(
        "Original languages",
        statRanking(originalLanguages, "originalLanguage", total) +
          statNote(originalKnown + " of " + total + " unique titles have confirmed original language metadata. Unknown titles are not treated as English or non-English.") +
          (languages.length ? '<details class="taste-language-tags"><summary>Recorded language tags</summary>' +
            statRanking(languages, "languages", total) +
            statNote("Includes legacy and manually entered tags; a title can have more than one.") + "</details>" : ""),
      ) +
      statPanel("Countries · " + countries.length, worldPanel(countries) +
        statNote(countryKnown + " of " + total + " unique titles have country metadata. Co-productions count once per country."), true) +
      (years.length
        ? statPanel("Release decades", '<div class="eras">' + barsHtml + "</div>", true)
        : ""),
  );
}

export { statTaste };
