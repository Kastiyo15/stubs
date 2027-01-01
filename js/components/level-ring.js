// A rank is a badge picture in a moonlit globe, inside a ring that fills with XP. The
// scenery is in js/data/level-scene.js. Every class starts lvl-.
import { RANKS } from "../data/ranks.js";
import { num } from "../core/format.js";

export const globe = (rank) => '<svg class="lvl-globe" viewBox="0 0 200 200" aria-hidden="true"><use href="#lvl-back"/><use href="#bdg-p-' + RANKS[rank][2] + '" transform="translate(41 73) scale(.98)"/><use href="#lvl-front"/></svg>';
export const ring = ({ share, rank }) => '<span class="lvl-ring" style="--p:' + Math.floor(share * 100) + '"><svg class="lvl-arc" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47"/><circle class="on" cx="50" cy="50" r="47" pathLength="100"/></svg>' + globe(rank) + "</span>";
export const toGo = (at) => num(at.left) + " XP to level " + num(at.level + 1);
// On your own profile it opens your level. total: someone else's XP, to show instead.
export function levelStrip(at, total) {
  const own = total === undefined, tag = own ? "button" : "div";
  return "<" + tag + (own ? ' type="button" data-profile="level"' : "") + ' class="lvl-strip">' + ring(at) + "<span><strong>Level " + num(at.level) + "</strong><small>" + RANKS[at.rank][1] + '</small></span><small class="lvl-end">' + (own ? toGo(at) : num(total) + " XP") + "</small>" + (own ? '<svg class="lvl-go" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>' : "") + "</" + tag + ">";
}
