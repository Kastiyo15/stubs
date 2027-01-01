// A rank is a badge picture in a moonlit globe, inside a ring that fills with XP. The
// scenery is in js/data/level-scene.js. Every class starts lvl-.
import { RANKS } from "../data/ranks.js";
import { num } from "../core/format.js";

export const globe = (rank) => '<svg class="lvl-globe" viewBox="0 0 200 200" aria-hidden="true"><use href="#lvl-back"/><use href="#bdg-p-' + RANKS[rank][2] + '" transform="translate(41 73) scale(.98)"/><use href="#lvl-front"/></svg>';
const arc = '<svg class="lvl-arc" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47"/><circle class="on" cx="50" cy="50" r="47" pathLength="100"/></svg>';
const part = (share) => 'style="--p:' + Math.floor(share * 100) + '"';
export const ring = ({ share, rank }) => '<span class="lvl-ring" ' + part(share) + ">" + arc + globe(rank) + "</span>";
export const toGo = (at) => num(at.left) + " XP to level " + num(at.level + 1);
// At the top of a profile: the picture of the person inside the ring, with their rank on
// its edge, and a line under their name. On your own the line opens your level, and so
// does pressing the picture. total: someone else's XP, to show instead of what is left.
export function levelHead(at, face, total) {
  const own = total === undefined, tag = own ? "button" : "p", to = own ? ' data-profile="level"' : "";
  return { face: '<span class="lvl-face" ' + part(at.share) + to + ">" + arc + face + globe(at.rank) + "</span>",
    line: "<" + tag + (own ? ' type="button"' : "") + to + ' class="lvl-line"><b>Level ' + num(at.level) + "</b> <span>" + RANKS[at.rank][1] + "</span> <small>" + (own ? toGo(at) : num(total) + " XP") + "</small></" + tag + ">" };
}
