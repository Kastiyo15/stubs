// The parts of levels that aren't needed at once: your level page, missions, the friends'
// table, the message after logging and the level-up window. Loaded with the badge
// pictures, as part of generated/badges.js, so nothing here may import app state.
import { RANKS, SOURCES } from "../data/ranks.js";
import { MONTHS } from "../core/constants.js";
import { num, plural } from "../core/format.js";
import { globe, ring, toGo } from "./level-ring.js";

// [what to do, its badge picture]
export const MISSIONS = {
  films: ["Watch three films", "reel"], days: ["Watch something on four different days", "cal"], ratings: ["Rate three titles you watch", "medal"],
  old: ["Watch a film from before 1990", "clock"], watchlist: ["Watch a film from your watchlist", "popcorn"],
  country: ["Watch something from a country you haven’t logged", "globe"], again: ["Watch a film again", "again"],
  long: ["Watch a film of two and a half hours or more", "glass"], animation: ["Watch an animated film", "palette"],
  finish: ["Finish a show", "tv"], decades: ["Watch films from three different decades", "vinyl"],
  documentary: ["Watch a documentary film", "camera"], language: ["Watch a film that isn’t in English", "eye"],
  genres: ["Watch titles from five different genres", "three"], review: ["Review something you watch", "pen"],
};
const rankAway = (at) => at.next && at.next[0] - at.level;
const tick = '<svg class="lvl-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
function mission(m) {
  const done = m.have >= m.of, [name, picture] = MISSIONS[m.id];
  return "<li" + (done ? ' class="done"' : "") + '><svg class="lvl-pic" viewBox="0 0 120 106" aria-hidden="true"><use href="#bdg-p-' + picture + '" transform="translate(0 5)"/></svg><div><b>' + name + '</b><span class="lvl-bar"><i style="width:' + Math.round(m.have / m.of * 100) + '%"></i></span><small>' + (done ? "Done" : m.have + " of " + m.of) + "</small></div><p>" + (done ? tick : "") + "<b>" + SOURCES.missions[1] + "</b> XP</p></li>";
}
const monthName = (month) => MONTHS[month.slice(5, 7) - 1];

export function levelPage(xp, at, month, seen) {
  // month: this one, as "2027-01". seen: who can see your level, as a sentence.
  const facts = [[xp.months[month] || 0, "XP this month"], [xp.total, "XP in all"], at.next && [rankAway(at), (rankAway(at) === 1 ? "level to " : "levels to ") + at.next[1]]].filter(Boolean);
  const from = Object.keys(SOURCES).map((k, i) => [k, i]).filter(([k]) => xp.from[k]).sort((a, b) => xp.from[b[0]] - xp.from[a[0]]);
  return '<div class="lvl-page"><div class="lvl-lead">' + ring(at) + '<div><p class="lvl-rank">' + RANKS[at.rank][1] + "</p><h2>Level " + num(at.level) + "</h2><p>" + toGo(at) + "</p><dl>" + facts.map(([n, label]) => "<div><dt>" + label + "</dt><dd>" + num(n) + "</dd></div>").join("") + "</dl></div></div>" +
    (xp.missions.length ? "<section><h2>" + monthName(month) + "’s missions</h2>" + '<ul class="lvl-tix">' + xp.missions.map(mission).join("") + "</ul></section>" : "") +
    '<section><h2>Ranks</h2><ol class="lvl-ranks">' + RANKS.map(([level, name], i) => "<li" + (i > at.rank ? ' class="off"' : i === at.rank ? ' class="now" aria-current="true"' : "") + ">" + globe(i) + "<b>" + name + "</b><small>Level " + level + "</small></li>").join("") + "</ol></section>" +
    "<section><h2>Where your XP comes from</h2>" + (from.length ? '<div class="lvl-split" aria-hidden="true">' + from.map(([k, i]) => '<i class="lvl-c' + i + '" style="flex:' + xp.from[k] + '"></i>').join("") + "</div>" : "") +
    '<ul class="lvl-from">' + [...from, ...Object.keys(SOURCES).map((k, i) => [k, i]).filter(([k]) => !xp.from[k])].map(([k, i]) => '<li><i class="lvl-c' + i + '"></i><span>' + SOURCES[k][0] + "</span><b>" + num(xp.from[k]) + "</b><small>" + (SOURCES[k][1] ? SOURCES[k][1] + " XP each" : "100 to 1,000 XP each") + "</small></li>").join("") + "</ul>" +
    '<p class="lvl-note">Everything in your library counts, including what you logged before levels arrived. Franchise badges and goals don’t give XP. ' + seen + " You can hide levels in Settings.</p>" + '</section></div>';
}
// On Home: where you stand and this month's missions. open: pressing it goes to your level.
export function homeLevel(xp, at, month, open) {
  const box = (cls, body) => (open ? '<a href="#/profile/level" class="' + cls + '">' + body + "</a>" : '<div class="' + cls + '">' + body + "</div>");
  return '<div class="home-head"><h2>' + monthName(month) + "’s missions</h2></div>" + box("lvl-home panel", '<span class="lvl-now">' + ring(at) + "<span><b>Level " + num(at.level) + "</b><small>" + RANKS[at.rank][1] + "</small><small>" + toGo(at) + "</small></span></span>" +
    '<span class="lvl-todo" role="list">' + xp.missions.map((m) => { const done = m.have >= m.of; return '<span role="listitem"' + (done ? ' class="done"' : "") + "><b>" + MISSIONS[m.id][0] + '</b><span class="lvl-bar"><i style="width:' + Math.round(m.have / m.of * 100) + '%"></i></span><small>' + (done ? tick + "Done" : m.have + " of " + m.of) + "</small></span>"; }).join("") + "</span>");
}
// open: pressing the message goes to the page.
export function xpMessage({ xp, at, mission: done }, open) {
  const body = ring(at) + "<span><strong>+" + num(xp) + " XP</strong><small>" + (done ? "Mission done: " + MISSIONS[done][0] : toGo(at)) + "</small></span>";
  return open ? '<button type="button" data-to="level" class="lvl-won">' + body + "</button>" : '<div class="lvl-won">' + body + "</div>";
}
// badge: the badges won by the same change, as HTML, or "".
export const levelUp = ({ xp, at, ranked, mission: done }, badge = "") => '<i class="lvl-rays" aria-hidden="true"></i><div class="lvl-in">' + ring({ share: 1, rank: at.rank }) + '<h2 id="level-up-title">Level ' + num(at.level) + "</h2><p>" +
  (ranked ? "New rank: <b>" + RANKS[at.rank][1] + "</b>. " : "") + "+" + num(xp) + " XP." + (at.next ? " " + plural(rankAway(at), "level") + " to " + at.next[1] + "." : "") + "</p>" + (done ? "<p>Mission done: " + MISSIONS[done][0] + "</p>" : "") + (badge ? "<p>" + badge + "</p>" : "") + '<button type="button" class="btn pri" autofocus>Carry on</button></div>';
// rows: [{ id, face, name (both HTML), me, level, gained }], best first.
export function monthTable(rows, month, note) {
  const most = Math.max(1, ...rows.map((r) => r.gained)), [y, m] = month.split("-").map(Number);
  return '<div class="lvl-page"><section class="lvl-month"><h2>' + monthName(month) + ' XP</h2><ol class="lvl-board">' + rows.map((r) => "<li" + (r.me ? ' class="me"' : "") + ">" + (r.me ? "<div>" : '<button type="button" data-friend="open" data-person="' + r.id + '">') + r.face + "<span><b>" + (r.me ? "You" : r.name) + "</b><small>Level " + num(r.level) + "</small></span>" + (r.me ? "</div>" : "</button>") +
    '<span class="lvl-len" aria-hidden="true"><i style="width:' + (r.gained / most * 100).toFixed(1) + '%"></i></span><strong>' + num(r.gained) + '<span class="sr"> XP</span></strong></li>').join("") + "</ol>" + '<p class="lvl-note">Starts again on 1 ' + MONTHS[m % 12] + ". " + note + "</p></section></div>";
}
