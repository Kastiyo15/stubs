// The Stats page of someone else's profile. `x` comes from their account, so its
// numbers are checked and its names are escaped.
import { MONTHS } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { num, plural, today } from "../core/format.js";
import { facts, h2, inDays, say, strip, words } from "../stats/kit.js";

const whole = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const rows = (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r === "object") : []);
const monthName = (k) => MONTHS[Number(k.slice(5)) - 1] || "";
const part = (html, cls = "") => '<section class="sx-part' + cls + '">' + html + "</section>";
const possessive = (name) => name + (/s$/i.test(name) ? "’" : "’s");
function bars(list, label, cls) {
  const most = Math.max(1, ...list.map((r) => r.n)), peak = list.find((r) => r.n === most);
  return '<div class="sx-columns ' + cls + '" style="--n:' + list.length + '"><ol class="sx-bars">' + list.map((r) => "<li" + (r === peak ? ' class="peak"' : "") + "><div><b>" + (r.n ? num(r.n) : "") + '</b><i style="height:' + (r.n ? "calc((100% - var(--room)) * " + (r.n / most).toFixed(4) + ")" : "0px") + '"></i></div></li>').join("") +
    '</ol><ol class="sx-names">' + list.map((r) => "<li" + (r === peak ? ' class="peak"' : "") + ">" + label(r.k) + "</li>").join("") + "</ol></div>";
}
function ranking(title, list) {
  const all = rows(list).map((r) => ({ name: String(r.name || ""), n: whole(r.n) })).filter((r) => r.name && r.n), most = all[0]?.n;
  return all.length ? words(h2(title, "m") + '<ol class="ps-rank">' + all.map((r, i) => "<li><span>" + (i + 1) + "</span><strong>" + esc(r.name) + '</strong><span class="sx-track"><i style="width:' + (100 * r.n / most).toFixed(1) + '%"></i></span><b>' + num(r.n) + "</b></li>").join("") + "</ol>") : "";
}
const pair = (...both) => { const some = both.filter(Boolean); return some.length ? part(some.join(""), " sx-two") : ""; };

// name: plain text. year: null for all time. fixed: nothing to press.
export function statsPage(x, { name, year = null, fixed = false }) {
  const who = name || "They", years = (Array.isArray(x.years) ? x.years : []).filter(Number.isInteger), now = today();
  const series = rows(x.series).map((r) => ({ k: String(r.k), n: whole(r.n) })).filter((r) => /^\d{4}(-\d{2})?$/.test(r.k)), viewings = series.reduce((n, r) => n + r.n, 0);
  const pick = fixed || !years.length ? "" : '<div class="ps-year"><select id="ps-year" aria-label="Viewing year"><option value="">All time</option>' + years.map((y) => '<option value="' + y + '"' + (y === year ? " selected" : "") + ">" + y + "</option>").join("") + "</select></div>";
  const films = whole(x.films), shows = whole(x.shows), episodes = whole(x.episodes), minutes = whole(x.minutes), hours = Math.floor(minutes / 60), streak = whole(x.streak), countries = whole(x.countries);
  if (!films && !shows && !episodes && !viewings) return '<div class="ps-stats">' + pick + '<p class="hint">Nothing to count' + (year ? " in " + year : " yet") + ".</p></div>";
  const big = hours ? [who + " has watched films for", hours, hours === 1 ? "hour" : "hours"] : films ? [who + " has watched", films, films === 1 ? "film" : "films"] : episodes ? [who + " has watched", episodes, episodes === 1 ? "episode" : "episodes"] : [who + " has finished", shows, shows === 1 ? "show" : "shows"];
  const busy = x.busiest && /^\d{4}-\d{2}$/.test(x.busiest.month) ? x.busiest : null, days = hours ? inDays(minutes) : "";
  const lead = part(words(h2(big[0], "m") + '<span class="sx-num' + (num(big[1]).length > 4 ? " ps-long" : "") + '">' + num(big[1]) + '</span><p class="ps-unit">' + big[2] + (year ? " in " + year : "") + "</p>" + (days ? say("That’s " + days + " without a break.") : "")) +
    facts([films && [num(films), films === 1 ? "film" : "films"], shows && [num(shows), shows === 1 ? "show finished" : "shows finished"], episodes && [num(episodes), episodes === 1 ? "episode" : "episodes"], streak > 1 && [plural(streak, "day"), "longest streak"],
      busy && [num(whole(busy.n)), "logged in " + monthName(busy.month) + (year ? "" : " " + busy.month.slice(0, 4)) + ", the busiest month"], countries && [num(countries), countries === 1 ? "country" : "countries"]]), " ps-lead");
  const some = series.filter((r) => r.n), peak = some.reduce((a, r) => (!a || r.n >= a.n ? r : a), null);
  const headline = !peak ? "" : year ? (some.length > 1 ? monthName(peak.k) + (now.startsWith(peak.k) ? " is the biggest month so far." : " was the biggest month.") : "It all happened in " + monthName(peak.k) + ".") : peak.k + (now.startsWith(peak.k) ? " is " + possessive(who) + " biggest year so far." : " was " + possessive(who) + " biggest year.");
  const time = some.length > 1 || (year && peak) ? part(h2(headline, "l") + strip(bars(series, (k) => (year ? monthName(k).slice(0, 3) : k), "ps-years"))) : "";
  const decades = rows(x.decades).map((r) => ({ k: String(r.k), n: whole(r.n) })).filter((r) => /^\d{4}$/.test(r.k) && r.n), top = decades.reduce((a, r) => (!a || r.n >= a.n ? r : a), null);
  const from = decades.length ? words(h2("Mostly from the " + top.k + "s", "m") + strip(bars(decades, (k) => (k < "1930" || (k >= "2000" && decades[0].k < "1930") ? k + "s" : k.slice(2) + "s"), "ps-short"))) : "";
  return '<div class="ps-stats">' + pick + '<div class="sx">' + lead + time + pair(ranking("Most watched actors", x.actors), ranking("Most watched directors", x.directors)) + pair(from, ranking("Where they were made", x.places)) + "</div></div>";
}
