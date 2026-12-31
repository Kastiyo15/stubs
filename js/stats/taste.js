import { countryName } from "../core/title-location.js";
import { locationStats } from "../core/location-stats.js";
import { esc } from "../core/dom.js";
import { avgOf, tally } from "../core/library.js";
import { viewState } from "../core/state.js";
import { mapPart } from "../core/parts.js";
import { statNote, statPct, statRank } from "./charts.js";
import { aside, cap, filter, h2, inWords, lines, more, num, part, placeLabels, plural, poster, say, score, strip, tab, words } from "./kit.js";

// The outlines are large, so they arrive the first time Taste is opened.
let regions = null, mapped = [];
const readRegions = ({ tasteWorld }) => (regions ||= tasteWorld
  .concat([["HK", "Hong Kong", ""], ["SG", "Singapore", ""], ["MT", "Malta", ""]])
  .map(([code, name, d]) => ({ code, name, d, keys: new Set([countryName(code).toLowerCase(), countryName(name).toLowerCase()]) })));
const markers = { HK: [1765, 376], SG: [1703, 502], MT: [1167, 295] };
const average = (r) => (r.r ? r.sum / r.r : 0);
const rated = (r) => (r.r ? score(avgOf(r)) : "–");

/* ---------- genres ---------- */
const TAILS = { Adventure: "and an adventure", Animation: "often animated", Comedy: "with a laugh", Crime: "with a crime or two", Documentary: "with a true story", Drama: "with some drama", Family: "for all the family", Fantasy: "with some magic", History: "with some history", Horror: "with a scare", Music: "with a song", Mystery: "with a mystery", Romance: "with a love story", "Sci-Fi": "with some sci-fi", Thriller: "with a thrill" };
export function genreHeadline(rows, byRating) {
  const [first, second] = rows;
  if (byRating) return first.name + " gets your best scores.";
  return !second || first.n + second.n < 6 ? first.name + " comes first." : first.name + ", " + (TAILS[second.name] || "then " + second.name.toLowerCase()) + ".";
}
const SHOWN = 7;
function genresPart(genres) {
  const byRating = viewState.genreOrder === "rating", rows = byRating ? statRank(genres) : genres;
  const modes = '<div class="sx-modes">' + [["count", "Most logged"], ["rating", "Highest rated"]].map(([v, t]) => '<button type="button" data-genre-sort="' + v + '" aria-pressed="' + (viewState.genreOrder === v) + '">' + t + "</button>").join("") + "</div>";
  if (!rows.length) return part("genres", '<div class="sx-head">' + h2("Your genres", "xl") + modes + "</div>" + aside("Rate some titles to see which genres you like best."));
  const share = (r) => (byRating ? average(r) / 5 : r.n / rows[0].n);
  const top = rows.slice(0, SHOWN).map((r, i) => '<li><button type="button" data-row ' + filter("genres", r.name) + ' style="--s:' + (byRating ? 1 - i * 0.1 : share(r)).toFixed(3) + ";--fit:" + Math.min(1, 8 / r.name.length).toFixed(2) + '"><span>' + esc(r.name) + '</span><i class="sx-grow" style="width:' + (100 * share(r)).toFixed(1) + '%"></i><b>' + num(r.n) + "</b><small>" + rated(r) + "</small></button></li>").join("");
  return part("genres", '<div class="sx-head">' + h2(genreHeadline(rows, byRating), "xl") + modes + '</div><ol class="sx-genres">' + top + "</ol>" +
    more("View all " + rows.length + " genres", rows.length > SHOWN ? lines(rows.slice(SHOWN).map((r) => ({ attrs: filter("genres", r.name), name: r.name, share: share(r), n: r.n, note: rated(r) }))) : ""));
}
// Genres you rate more highly than the one you watch most.
export function lovedGenres(genres) {
  const top = genres.slice(0, SHOWN).filter((g) => g.r), most = top[0], best = statRank(genres, 3)[0];
  if (!most || !best || top.length < 3) return null;
  const second = statRank(top, 3).find((g) => g.name !== best.name), ahead = (g) => g && g.name !== most.name && average(g) > average(most) + 0.05;
  return { best, loved: [ahead(second) && second, ahead(best) && best].filter(Boolean), points: top.some((g) => g.name === best.name) ? top : [...top, best] };
}
function lovedPart(genres) {
  const found = lovedGenres(genres);
  if (!found) return "";
  const { best, loved, points } = found, names = loved.map((g) => g.name), [a] = loved;
  const headline = !loved.length ? "You like what you watch most." : cap("but " + (names.length === 2 ? names[0].toLowerCase() + " and " + names[1].toLowerCase() + " win" : names[0].toLowerCase() + " wins")) + " you over.";
  const about = (g) => g.name + " averages " + score(avgOf(g)) + " across " + plural(g.n, "title") + ".";
  const text = a && a !== best ? about(a) + " " + best.name + " is your best genre at " + score(avgOf(best)) + ", from " + (best.n < a.n / 2 ? "only " : "") + num(best.n) + "." : best.name + " is your best genre at " + score(avgOf(best)) + ", from " + plural(best.n, "title") + ".";
  const values = points.map(average), high = Math.max(...values), low = Math.min(...values), room = Math.max(0.3, (high - low) * 0.28), most = Math.max(...points.map((g) => g.n));
  const at = points.map((g) => ({ g, x: (100 * g.n) / (most * 1.14), y: (100 * (high + room - average(g))) / (high - low + 2 * room), text: g.name })).sort((p, q) => names.includes(q.g.name) - names.includes(p.g.name));
  const wide = placeLabels(at, { w: 620, h: 420, char: 11, line: 26, dot: 24 }), narrow = placeLabels(at, { w: 320, h: 320, char: 8.4, line: 20, dot: 18 });
  const dots = at.map(({ g, x, y }, i) => '<button type="button" data-tip title="' + esc(g.name + ": " + plural(g.n, "title") + ", " + avgOf(g) + " stars") + '" ' + filter("genres", g.name) + ' class="wide-' + (wide[i] || "none") + " narrow-" + (narrow[i] || "none") + (names.includes(g.name) ? " loved" : "") + '" style="left:' + x.toFixed(1) + "%;top:" + y.toFixed(1) + '%"><i></i><span>' + esc(g.name) + "</span></button>").join("");
  return part("loved", words(h2(headline) + say(text) + aside("Counts include every title. Averages use the ones you’ve rated.")) + '<div class="sx-loved-side"><p class="sx-aside">Rated higher ↑</p><div class="sx-loved">' + dots + '</div><p class="sx-aside end">Watched more →</p></div>', "sx-two sx-loved-row");
}

/* ---------- countries ---------- */
const outlines = (rows) => (regions || []).map(({ code, d, keys }) => {
  const r = rows.find((x) => keys.has(x.name.toLowerCase())), shade = r ? Math.max(1, Math.ceil((Math.log1p(r.n) / Math.log1p(rows[0].n)) * 5)) : 0;
  const attrs = r ? ' data-country="' + esc(r.name) + '" class="shade' + shade + '"' : "", title = r ? "<title>" + esc(r.name) + ": " + r.n + "</title>" : "";
  if (d) return '<path d="' + d + '"' + attrs + ">" + title + "</path>";
  return r ? '<circle cx="' + markers[code][0] + '" cy="' + markers[code][1] + '" r="9"' + attrs + ">" + title + "</circle>" : "";
}).join("");
// Draws the map into the space already kept for it. False means it couldn't load.
export async function fillMap(map) {
  if (regions) return true;
  try { readRegions(await mapPart()); } catch { return false; }
  if (map.isConnected) map.innerHTML = outlines(mapped);
  return true;
}
function worldPart(rows, known, total) {
  if (!rows.length) return part("world", words(h2("Where in the world?") + aside("Titles need a country before they can appear on the map.")));
  mapped = rows;
  const top = rows.slice(0, SHOWN).map((r) => '<li><button type="button" ' + filter("countries", r.name) + "><b>" + num(r.n) + "</b><span>" + esc(r.name) + "</span><small>" + rated(r) + "</small></button></li>").join("");
  return part("world", '<svg class="sx-map" data-fade viewBox="0 0 2160 800" aria-label="Countries by title count" role="img">' + outlines(rows) + '</svg><div class="sx-map-words"><b class="sx-num">' + rows.length + "</b><h2 class=\"sx-m\">" + (rows.length === 1 ? "country" : "countries") + ", without leaving the sofa.</h2></div>" +
    '<ol class="sx-countries">' + top + '</ol><div class="sx-foot"><p class="sx-aside" id="map-readout">Titles made in more than one country count for each. Select a country to see its titles.</p>' + (known < total ? aside(num(known) + " of your " + num(total) + " titles have a country.") : "") + "</div>" +
    more("View all " + rows.length + " countries", rows.length > SHOWN ? lines(rows.map((r) => ({ attrs: filter("countries", r.name), name: r.name, share: r.n / rows[0].n, n: r.n, note: rated(r) }))) + aside("Small places are listed here even when they’re missing from the map.") : ""), "sx-world");
}

/* ---------- languages ---------- */
export function languageHeadline(english, other) {
  const all = english + other, one = other && Math.round(all / other);
  if (!other) return "All of it is in English.";
  if (!english) return "None of it is in English.";
  return other / all > 0.6 ? "Most of it isn’t in English." : other / all >= 0.4 ? "Half of it isn’t in English." : "One in " + inWords(one) + " isn’t in English.";
}
function languagePart(rows, tags, known, total) {
  const english = rows.find((r) => r.value === "en"), others = rows.filter((r) => r.value !== "en" && r.value !== "unknown"), n = others.reduce((a, r) => a + r.n, 0);
  if (!known) return part("languages", words(h2("What language is it in?") + aside("None of your titles have an original language yet.")));
  const main = [english && { ...english, cls: "" }, n && { value: "non-en", n, name: "", cls: "other" }].filter(Boolean), show = others.slice(0, 8), rest = others.slice(8);
  const bar = main.map((r) => '<button type="button" class="' + r.cls + '" ' + filter("originalLanguage", r.value) + ' style="flex-grow:' + r.n + '"' + (r.name ? "" : ' aria-label="' + plural(n, "title") + ' not in English"') + "><b>" + num(r.n) + "</b>" + r.name + "</button>").join("");
  const split = show.map((r, i) => '<li style="flex-grow:' + Math.max(r.n, n * 0.052).toFixed(1) + '"><button type="button" ' + filter("originalLanguage", r.value) + '><i style="opacity:' + (1 - 0.1 * i).toFixed(1) + '"></i><b>' + num(r.n) + "</b><span>" + esc(r.name) + "</span></button></li>").join("");
  const note = aside((known < total ? num(known) + " of your " + num(total) + " titles have an original language. The rest aren’t counted here." : "Counted by the language each title was made in."));
  const line = (field, from) => (r) => ({ attrs: filter(field, r.value ?? r.name), name: r.name, share: r.n / Math.max(1, from), n: r.n, note: statPct(r.n, from) });
  return part("languages", h2(languageHeadline(english?.n || 0, n)) + '<div class="sx-language"><div class="sx-english">' + bar + "</div>" +
    (english && n ? '<svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M' + (100 * english.n / known).toFixed(1) + ' 0H100V10H0Z"/></svg>' : "") + (split ? '<ol class="sx-others">' + split + "</ol>" : "") + "</div>" + note +
    '<div class="sx-mores">' + (rest.length || rows.length > 3 ? more("View all " + rows.length + " languages", lines(rows.map(line("originalLanguage", total)))) : "") +
    more("See the language tags you’ve recorded", tags.length ? lines(tags.map(line("languages", total))) + aside("Includes older tags and ones you typed. A title can have more than one.") : "") + "</div>");
}

/* ---------- decades ---------- */
export function decadeHeadline(decades) {
  const total = decades.reduce((n, [, items]) => n + items.length, 0), [best, items] = [...decades].sort((a, b) => b[1].length - a[1].length)[0], share = items.length / total;
  return share > 0.55 ? "Most of it came out in the " + best + "s." : share >= 0.45 ? "Half of it came out in the " + best + "s." : "The " + best + "s come out on top.";
}
function decadesPart(u) {
  const decades = new Map();
  for (const e of u) if (e.year) { const d = Math.floor(e.year / 10) * 10; decades.set(d, [...(decades.get(d) || []), e]); }
  const rows = [...decades].sort((a, b) => a[0] - b[0]);
  if (!rows.length) return "";
  const most = Math.max(...rows.map((x) => x[1].length));
  const list = rows.map(([d, items]) => {
    const e = [...items].sort((a, b) => b.rating - a.rating || b.last.localeCompare(a.last)).find((x) => x.po), share = items.length / most, inside = share > 0.25, about = d + "s: " + plural(items.length, "title");
    return '<li><button type="button" data-tip title="' + esc(about + (e ? ". " + e.title : "")) + '" aria-label="' + about + '" ' + filter("decade", d) + ">" + poster(e, "w342") + '<i class="sx-grow" style="height:calc(var(--tall) * ' + Math.max(0.017, share).toFixed(3) + ')">' + (inside ? "<b>" + num(items.length) + "</b>" : "") + "</i><span>" + (inside ? "" : "<b>" + num(items.length) + "</b> ") + d + "s</span></button></li>";
  }).join("");
  return part("decades", words(h2(decadeHeadline(rows)) + say("Each poster is a favourite from that decade.")) + strip('<ol class="sx-decades" data-chart style="--n:' + rows.length + '">' + list + "</ol>"));
}

function statTaste({ u }) {
  const genres = tally(u, "genres"), { countries, languages, originalLanguages, countryKnown, originalKnown, total } = locationStats(u);
  return tab("taste", (genres.length ? genresPart(genres) + lovedPart(genres) : part("genres", statNote("Add genres to your titles to see your taste."))) + worldPart(countries, countryKnown, total) + languagePart(originalLanguages, languages, originalKnown, total) + decadesPart(u));
}

export { statTaste };
