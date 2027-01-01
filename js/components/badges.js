// Badges are drawn as tickets with a picture: a row of them for a milestone, and
// one for everything else. Names can come from a list someone wrote.
import { esc } from "../core/dom.js";
import { badgeName, earnedBadges, metalOf, pickKey, shownBadges } from "../core/badges.js";
import { drawTicket } from "./badge-art.js";
import { fmtDate, num } from "../core/format.js";

// off: not earned yet, so it has no colour.
export const ticket = (b, off) => '<span class="bdg' + (off ? " bdg-off" : "") + '">' + drawTicket(b, esc(b.n), b.n.length, metalOf(b)) + "</span>";
const named = (b, off) => ticket(b, off) + '<b class="bdg-name">' + esc(b.name) + "</b>";
const bar = (share) => '<span class="bdg-bar"><i style="width:' + Math.round(share * 100) + '%"></i></span>';
const row = (items) => '<ul class="bdg-row">' + items.map(([b, under, off]) => "<li>" + named(b, off) + (under ? "<small>" + under + "</small>" : "") + (off ? bar(b.share) : "") + "</li>").join("") + "</ul>";
// The part of a profile, small beside everything else there. earned and picks can be someone else's, already made plain.
export function badgePart(earned, picks) {
  const shown = shownBadges(earned, picks);
  return shown.length ? '<ul class="bdg-row bdg-few">' + shown.map((b) => "<li" + (b.date ? ' title="' + fmtDate(b.date) + '"' : "") + ">" + named(b) + "</li>").join("") + "</ul>" : '<p class="hint">Watch 10 films or finish 5 shows to earn your first.</p>';
}
// Shown once, until it is answered.
export const shareOffer = (what) => '<div class="bdg-offer"><p>Friends can’t see your ' + what + ' yet.</p><button type="button" class="btn sm" data-profile="' + what + '-share">Share with friends</button><button type="button" class="btn sm" data-profile="' + what + '-keep">Not now</button></div>';
// The ones to choose from, as tickets that can be pressed.
export const badgeChoices = (top, chosen) => '<ul class="bdg-row bdg-choose">' + top.map((b) => '<li><button type="button" data-pick="' + esc(pickKey(b)) + '" aria-pressed="' + chosen.includes(pickKey(b)) + '" aria-label="' + esc(badgeName(b)) + '">' + named(b) + "</button></li>").join("") + "</ul>";
const level = (b, more = "") => "<span" + (b.date ? ' title="' + fmtDate(b.date) + '"' : "") + ">" + more + "</span>";
const strip = (f) => {
  const got = f.levels.filter((x) => x.earned), last = got.at(-1);
  return '<li><div><h3>' + f.name + "</h3><p>" + f.progress + '</p></div><div class="bdg-strip" role="img" aria-label="' + got.length + " of " + f.levels.length + " earned" + (last ? ", up to " + num(last.n) : "") + '">' +
    f.levels.map((x) => level(x, ticket({ id: x.id, family: f.id, n: num(x.n) }, !x.earned) + (x === f.next ? bar(f.share) : ""))).join("") + "</div></li>";
};
const doneRow = (list) => "<section><h2>One-off badges</h2>" + row(list.map((b) => [b, esc(b.say) + (b.date ? "<br>" + fmtDate(b.date) : "")])) + "</section>";
const total = (n) => '<p class="bdg-count"><b>' + num(n) + "</b> earned</p>";
// Everything someone else has earned. What they haven't is theirs to know.
export function theirBadges(earned) {
  const ones = earned.filter((b) => !b.family).sort((a, b) => b.date.localeCompare(a.date)), families = [...new Set(earned.map((b) => b.family).filter(Boolean))].map((f) => earned.filter((b) => b.family === f));
  const strips = families.map((list) => '<li><div><h3>' + esc(list[0].name) + "</h3>" + (list.at(-1).date ? "<p>" + fmtDate(list.at(-1).date) + "</p>" : "") + '</div><div class="bdg-strip" role="img" aria-label="' + esc(list.map((b) => b.n).join(", ")) + ' earned">' +
    list.slice(-6).map((b) => level(b, ticket(b))).join("") + "</div></li>").join("");
  return '<div class="bdg-page">' + total(earned.length) + (strips ? '<section><h2>Milestones</h2><ul class="bdg-strips">' + strips + "</ul></section>" : "") + (ones.length ? doneRow(ones) : "") + "</div>";
}
// tools: HTML beside the total.
export function badgesPage(all, tools = "") {
  const earned = earnedBadges(all).length, done = all.ones.filter((b) => b.earned).sort((a, b) => b.date.localeCompare(a.date)), rest = all.ones.filter((b) => !b.earned).sort((a, b) => b.share - a.share);
  return '<div class="bdg-page"><div class="bdg-top">' + total(earned) + tools + "</div>" +
    '<section><h2>Milestones</h2><ul class="bdg-strips">' + all.families.map(strip).join("") + "</ul></section>" +
    (done.length ? doneRow(done) : "") +
    (rest.length ? "<section><h2>Still to earn</h2>" + row(rest.map((b) => [b, esc(b.say) + "<br>" + b.progress, true])) + "</section>" : "") + "</div>";
}
// The name of one badge, or how many.
export const wonTitle = (list) => (list.length === 1 ? "New badge: " + badgeName(list[0]) : num(list.length) + " new badges");
// The message after logging. `open`: pressing it goes to the page. xp: what the change gave.
export function wonMessage(list, open, xp = 0) {
  const [first] = list, names = list.slice(0, 2).map(badgeName), left = list.length - names.length;
  const title = wonTitle(list), about = list.length === 1 ? first.say || "" : names.join(left ? ", " : " and ") + (left ? " and " + num(left) + " more" : ""), note = [about, xp && "+" + num(xp) + " XP"].filter(Boolean).join(" · ");
  const body = '<span aria-hidden="true">' + ticket(first) + "</span><span><strong>" + esc(title) + "</strong>" + (note ? "<small>" + esc(note) + "</small>" : "") + "</span>";
  return open ? '<button type="button">' + body + "</button>" : "<div>" + body + "</div>";
}
