import { locationText } from "../core/title-location.js";
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { hideStories } from "../core/spoilers.js";
import { safeImg } from "../core/validation.js";
import { badge } from "../features/discovery-taste.js";

export function suggestionRows(rows, source, synopsis = false) {
  if (!rows.length) return "";
  return '<div class="rows suggestion-rows">' + rows.map((c,i) =>
    '<article class="res suggestion-row"><button type="button" class="suggestion-main" data-act="' + source + '-info" data-i="' + i + '">' +
    (safeImg(c.po) ? '<img alt="" loading="lazy" src="' + IMG + 'w92' + safeImg(c.po) + '">' : '<span class="nopost"></span>') +
    '<span class="sinfo"><b>' + esc(c.title) + '</b><small>' +
    esc([c.kind === "tv" ? "TV" : "Film", c.year || "Year unknown", c.va ? "TMDB " + Number(c.va).toFixed(1) : "", ...(c.genres || []).slice(0,2)].filter(Boolean).join(" · ")) +
    '</small>' + (locationText(c) ? '<small>' + esc(locationText(c)) + '</small>' : "") + (c.reason ? '<small>' + esc(c.reason) + '</small>' : "") + badge(c.match) +
    (synopsis && c.ov && !hideStories() ? '<span class="sov">' + esc(c.ov) + '</span>' : "") +
    '</span></button><div class="suggestion-actions"><button type="button" class="btn sm" data-act="' + source + '-wl" data-i="' + i + '" aria-label="Add ' + esc(c.title) + ' to watchlist">+ Watchlist</button>' +
    '<button type="button" class="btn sm" data-act="' + source + '-hide" data-i="' + i + '" title="Not interested" aria-label="Not interested in ' + esc(c.title) + '">×</button></div></article>'
  ).join("") + '</div>';
}
