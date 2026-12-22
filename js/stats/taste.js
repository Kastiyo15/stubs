import { imgOf } from "../components/artwork.js";
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { avgOf, tally } from "../core/library.js";
import { viewState } from "../core/state.js";
import { tasteWorld } from "../data/world-map.js";
import { statGrid, statNote, statPanel, statRank, statRanking } from "./charts.js";

function countryShape(code, name) {
  const key = name.toLowerCase();
  const aliases = {
    us: ["united states", "usa", "u.s.a."],
    gb: ["uk", "great britain"],
    kr: ["korea, republic of", "republic of korea"],
    cz: ["czech republic"],
    tr: ["türkiye"],
    ru: ["russian federation"],
    mk: ["north macedonia"],
    hk: ["hong kong sar china"],
    tw: ["taiwan, province of china"],
  };
  let local = "";
  if (code && typeof Intl.DisplayNames === "function") {
    try {
      local = countryShape.names.of(code).toLowerCase();
    } catch {}
  }
  return new Set(
    [key, code.toLowerCase(), local, ...(aliases[code.toLowerCase()] || [])].filter(Boolean),
  );
}

const regions = tasteWorld
  .concat([
    ["HK", "Hong Kong", ""],
    ["SG", "Singapore", ""],
    ["MT", "Malta", ""],
  ])
  .map(([code, name, d]) => ({ code, name, d, keys: countryShape(code, name) }));

function worldPanel(rows) {
  if (!rows.length) return statNote("Add production countries to see the map.");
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
    '<div class="world-layout"><div><svg class="world-map" viewBox="0 0 2160 870" aria-label="Production countries by title count" role="img">' +
    geo +
    '</svg><div class="map-label"><span id="map-readout">Select a highlighted country to open its titles</span><span>Fewer <i></i> More</span></div></div><div>' +
    statRanking(rows, "countries") +
    statNote(
      "Titles can have multiple production countries. Small territories and unmatched names are listed here even if absent from the map.",
    ) +
    "</div></div>"
  );
}

function statTaste({ u }) {
  const genres = tally(u, "genres"),
    countries = tally(u, "countries"),
    languages = tally(u, "languages");
  const decades = new Map();
  for (const e of u)
    if (e.year) {
      const decade = Math.floor(e.year / 10) * 10;
      if (!decades.has(decade)) decades.set(decade, []);
      decades.get(decade).push(e);
    }
  if (!genres.length && !countries.length && !languages.length && !decades.size)
    return statNote("Add genres, release years, languages or countries to explore your taste.");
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
      ["count", "Most watched"],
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
        "Languages",
        statRanking(languages, "languages", u.length) +
          statNote("Share of unique titles. A title can have more than one language."),
      ) +
      statPanel("Production countries · " + countries.length, worldPanel(countries), true) +
      (years.length
        ? statPanel("Release decades", '<div class="eras">' + barsHtml + "</div>", true)
        : ""),
  );
}

function initTaste() {
  if (typeof Intl.DisplayNames === "function")
    countryShape.names = new Intl.DisplayNames(["en"], { type: "region" });
}

export { initTaste, statTaste };
