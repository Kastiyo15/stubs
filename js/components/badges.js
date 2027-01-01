// Badges are drawn as ticket stubs: a strip of joined tickets for a milestone,
// and one ticket for everything else. Names can come from a list someone wrote.
import { esc } from "../core/dom.js";
import { badgeName, earnedBadges, pickKey, shownBadges } from "../core/badges.js";
import { fmtDate, num } from "../core/format.js";

export const ticket = (b, look = b.look) => '<span class="bdg bdg-' + look + '"><b' + (b.n.length > 3 ? ' class="long"' : "") + ">" + esc(b.n) + "</b><span>" + esc(b.name) + "</span></span>";
const row = (items) => '<ul class="bdg-row">' + items.map(([b, look, under]) => "<li>" + ticket(b, look) + (under ? "<small>" + under + "</small>" : "") + "</li>").join("") + "</ul>";
// The part of a profile. earned and picks can be someone else's, already made plain.
export function badgePart(earned, picks) {
  const shown = shownBadges(earned, picks);
  return shown.length ? row(shown.map((b) => [b, b.look, b.date ? fmtDate(b.date) : ""])) : '<p class="hint">Watch 10 films or finish 5 shows to earn your first.</p>';
}
// Shown once, until it is answered.
export const shareOffer = (what) => '<div class="bdg-offer"><p>Friends can’t see your ' + what + ' yet.</p><button type="button" class="btn sm" data-profile="' + what + '-share">Share with friends</button><button type="button" class="btn sm" data-profile="' + what + '-keep">Not now</button></div>';
// The ones to choose from, as tickets that can be pressed.
export const badgeChoices = (top, chosen) => '<ul class="bdg-row bdg-choose">' + top.map((b) => '<li><button type="button" data-pick="' + esc(pickKey(b)) + '" aria-pressed="' + chosen.includes(pickKey(b)) + '" aria-label="' + esc(badgeName(b)) + '">' + ticket(b) + "</button></li>").join("") + "</ul>";
const level = (f, x) => '<span class="bdg-step' + (x.earned ? " bdg-" + f.look : x === f.next ? " bdg-next bdg-" + f.look : "") + '"' + (x === f.next ? ' style="--done:' + Math.round(f.share * 100) + '%"' : "") + (x.date ? ' title="' + fmtDate(x.date) + '"' : "") + "><b>" + num(x.n) + "</b></span>";
const strip = (f) => {
  const got = f.levels.filter((x) => x.earned), last = got.at(-1);
  return '<li><div><h3>' + f.name + "</h3><p>" + f.progress + '</p></div><div class="bdg-strip" role="img" aria-label="' + got.length + " of " + f.levels.length + " earned" + (last ? ", up to " + num(last.n) : "") + '">' + f.levels.map((x) => level(f, x)).join("") + "</div></li>";
};
const doneRow = (list) => "<section><h2>One-off badges</h2>" + row(list.map((b) => [b, b.look, esc(b.say) + (b.date ? "<br>" + fmtDate(b.date) : "")])) + "</section>";
const total = (n) => '<p class="bdg-count"><b>' + num(n) + "</b> earned</p>";
// Everything someone else has earned. What they haven't is theirs to know.
export function theirBadges(earned) {
  const ones = earned.filter((b) => !b.family).sort((a, b) => b.date.localeCompare(a.date)), families = [...new Set(earned.map((b) => b.family).filter(Boolean))].map((f) => earned.filter((b) => b.family === f));
  const strips = families.map((list) => '<li><div><h3>' + esc(list[0].name) + "</h3>" + (list.at(-1).date ? "<p>" + fmtDate(list.at(-1).date) + "</p>" : "") + '</div><div class="bdg-strip" role="img" aria-label="' + esc(list.map((b) => b.n).join(", ")) + ' earned">' +
    list.slice(-6).map((b) => '<span class="bdg-step bdg-' + b.look + '"' + (b.date ? ' title="' + fmtDate(b.date) + '"' : "") + "><b>" + esc(b.n) + "</b></span>").join("") + "</div></li>").join("");
  return '<div class="bdg-page">' + total(earned.length) + (strips ? '<section><h2>Milestones</h2><ul class="bdg-strips">' + strips + "</ul></section>" : "") + (ones.length ? doneRow(ones) : "") + "</div>";
}
// tools: HTML beside the total.
export function badgesPage(all, tools = "") {
  const earned = earnedBadges(all).length, done = all.ones.filter((b) => b.earned).sort((a, b) => b.date.localeCompare(a.date)), rest = all.ones.filter((b) => !b.earned).sort((a, b) => b.share - a.share);
  return '<div class="bdg-page"><div class="bdg-top">' + total(earned) + tools + "</div>" +
    '<section><h2>Milestones</h2><ul class="bdg-strips">' + all.families.map(strip).join("") + "</ul></section>" +
    (done.length ? doneRow(done) : "") +
    (rest.length ? "<section><h2>Still to earn</h2>" + row(rest.map((b) => [b, "off", esc(b.say) + "<br>" + b.progress])) + "</section>" : "") + "</div>";
}
// The message after logging. `open`: pressing it goes to the page.
export function wonMessage(list, open) {
  const [first] = list, names = list.slice(0, 2).map(badgeName), left = list.length - names.length;
  const title = list.length === 1 ? "New badge: " + badgeName(first) : num(list.length) + " new badges", note = list.length === 1 ? first.say || "" : names.join(left ? ", " : " and ") + (left ? " and " + num(left) + " more" : "");
  const body = '<span aria-hidden="true">' + ticket(first) + "</span><span><strong>" + esc(title) + "</strong>" + (note ? "<small>" + esc(note) + "</small>" : "") + "</span>";
  return open ? '<button type="button">' + body + "</button>" : "<div>" + body + "</div>";
}
