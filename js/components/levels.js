// How levels look: the strip on your profile, the page behind it, the message after
// logging and the level-up window. A rank is a badge picture in a moonlit globe; the
// scenery is in js/data/level-scene.js. Every class starts lvl-.
import { RANKS, SOURCES, thisMonth } from "../core/levels.js";
import { esc } from "../core/dom.js";
import { num, plural } from "../core/format.js";

const globe = (rank) => '<svg class="lvl-globe" viewBox="0 0 200 200" aria-hidden="true"><use href="#lvl-back"/><use href="#bdg-p-' + RANKS[rank][2] + '" transform="translate(41 73) scale(.98)"/><use href="#lvl-front"/></svg>';
const ring = ({ share, rank }) => '<span class="lvl-ring" style="--p:' + Math.floor(share * 100) + '"><svg class="lvl-arc" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47"/><circle class="on" cx="50" cy="50" r="47" pathLength="100"/></svg>' + globe(rank) + "</span>";
const toGo = (at) => num(at.left) + " XP to level " + num(at.level + 1);
const rankAway = (at) => at.next && at.next[0] - at.level;

export const levelStrip = (at) => '<button type="button" class="lvl-strip" data-profile="level">' + ring(at) + "<span><strong>Level " + num(at.level) + "</strong><small>" + RANKS[at.rank][1] + '</small></span><small class="lvl-end">' + toGo(at) + '</small><svg class="lvl-go" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>';

export function levelPage(xp, at) {
  const facts = [[thisMonth(xp), "XP this month"], [xp.total, "XP in all"], at.next && [rankAway(at), (rankAway(at) === 1 ? "level to " : "levels to ") + at.next[1]]].filter(Boolean);
  const from = Object.keys(SOURCES).map((k, i) => [k, i]).filter(([k]) => xp.from[k]).sort((a, b) => xp.from[b[0]] - xp.from[a[0]]);
  return '<div class="lvl-page"><div class="lvl-lead">' + ring(at) + '<div><p class="lvl-rank">' + RANKS[at.rank][1] + "</p><h2>Level " + num(at.level) + "</h2><p>" + toGo(at) + "</p><dl>" + facts.map(([n, label]) => "<div><dt>" + label + "</dt><dd>" + num(n) + "</dd></div>").join("") + "</dl></div></div>" +
    '<section><h2>Ranks</h2><ol class="lvl-ranks">' + RANKS.map(([level, name], i) => "<li" + (i > at.rank ? ' class="off"' : i === at.rank ? ' class="now" aria-current="true"' : "") + ">" + globe(i) + "<b>" + name + "</b><small>Level " + level + "</small></li>").join("") + "</ol></section>" +
    "<section><h2>Where your XP comes from</h2>" + (from.length ? '<div class="lvl-split" aria-hidden="true">' + from.map(([k, i]) => '<i class="lvl-c' + i + '" style="flex:' + xp.from[k] + '"></i>').join("") + "</div>" : "") +
    '<ul class="lvl-from">' + [...from, ...Object.keys(SOURCES).map((k, i) => [k, i]).filter(([k]) => !xp.from[k])].map(([k, i]) => '<li><i class="lvl-c' + i + '"></i><span>' + SOURCES[k][0] + "</span><b>" + num(xp.from[k]) + "</b><small>" + (SOURCES[k][1] ? SOURCES[k][1] + " XP each" : "100 to 1,000 XP each") + "</small></li>").join("") + "</ul>" +
    '<p class="lvl-note">Everything in your library counts, including what you logged before levels arrived. Franchise badges and goals don’t give XP. Only you can see your level, and you can hide levels in Settings.</p></section></div>';
}
// open: pressing the message goes to the page.
export function xpMessage({ xp, at }, open) {
  const body = ring(at) + "<span><strong>+" + num(xp) + " XP</strong><small>" + toGo(at) + "</small></span>";
  return open ? '<button type="button" data-to="level" class="lvl-won">' + body + "</button>" : '<div class="lvl-won">' + body + "</div>";
}
// badge: the name of a badge won by the same change, or "".
export const levelUp = ({ xp, at, ranked }, badge = "") => '<i class="lvl-rays" aria-hidden="true"></i><div class="lvl-in">' + ring({ share: 1, rank: at.rank }) + '<h2 id="level-up-title">Level ' + num(at.level) + "</h2><p>" +
  (ranked ? "New rank: <b>" + RANKS[at.rank][1] + "</b>. " : "") + "+" + num(xp) + " XP." + (at.next ? " " + plural(rankAway(at), "level") + " to " + at.next[1] + "." : "") + "</p>" + (badge ? "<p>" + esc(badge) + "</p>" : "") + '<button type="button" class="btn pri" autofocus>Carry on</button></div>';
