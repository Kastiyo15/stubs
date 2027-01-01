// Badges are drawn as ticket stubs: a strip of joined tickets for a milestone,
// and one ticket for everything else. Names can come from a list someone wrote.
import { esc } from "../core/dom.js";
import { badgeName, earnedBadges, shownBadges } from "../core/badges.js";
import { fmtDate, num } from "../core/format.js";

export const ticket = (b, look = b.look) => '<span class="bdg bdg-' + look + '"><b' + (b.n.length > 3 ? ' class="long"' : "") + ">" + esc(b.n) + "</b><span>" + esc(b.name) + "</span></span>";
const row = (items) => '<ul class="bdg-row">' + items.map(([b, look, under]) => "<li>" + ticket(b, look) + (under ? "<small>" + under + "</small>" : "") + "</li>").join("") + "</ul>";
// The part of a profile.
export function badgePart(all) {
  const shown = shownBadges(all);
  return shown.length ? row(shown.map((b) => [b, b.look, b.date ? fmtDate(b.date) : ""])) : '<p class="hint">Watch 10 films or finish 5 shows to earn your first.</p>';
}
const level = (f, x) => '<span class="bdg-step' + (x.earned ? " bdg-" + f.look : x === f.next ? " bdg-next bdg-" + f.look : "") + '"' + (x === f.next ? ' style="--done:' + Math.round(f.share * 100) + '%"' : "") + (x.date ? ' title="' + fmtDate(x.date) + '"' : "") + "><b>" + num(x.n) + "</b></span>";
const strip = (f) => {
  const got = f.levels.filter((x) => x.earned), last = got.at(-1);
  return '<li><div><h3>' + f.name + "</h3><p>" + f.progress + '</p></div><div class="bdg-strip" role="img" aria-label="' + got.length + " of " + f.levels.length + " earned" + (last ? ", up to " + num(last.n) : "") + '">' + f.levels.map((x) => level(f, x)).join("") + "</div></li>";
};
export function badgesPage(all) {
  const earned = earnedBadges(all).length, done = all.ones.filter((b) => b.earned).sort((a, b) => b.date.localeCompare(a.date)), rest = all.ones.filter((b) => !b.earned).sort((a, b) => b.share - a.share);
  return '<div class="bdg-page"><p class="bdg-count"><b>' + num(earned) + "</b> earned</p>" +
    '<section><h2>Milestones</h2><ul class="bdg-strips">' + all.families.map(strip).join("") + "</ul></section>" +
    (done.length ? "<section><h2>One-off badges</h2>" + row(done.map((b) => [b, b.look, esc(b.say) + (b.date ? "<br>" + fmtDate(b.date) : "")])) + "</section>" : "") +
    (rest.length ? "<section><h2>Still to earn</h2>" + row(rest.map((b) => [b, "off", esc(b.say) + "<br>" + b.progress])) + "</section>" : "") + "</div>";
}
// The message after logging. `open`: pressing it goes to the page.
export function wonMessage(list, open) {
  const [first] = list, names = list.slice(0, 2).map(badgeName), left = list.length - names.length;
  const title = list.length === 1 ? "New badge: " + badgeName(first) : num(list.length) + " new badges", note = list.length === 1 ? first.say || "" : names.join(left ? ", " : " and ") + (left ? " and " + num(left) + " more" : "");
  const body = '<span aria-hidden="true">' + ticket(first) + "</span><span><strong>" + esc(title) + "</strong>" + (note ? "<small>" + esc(note) + "</small>" : "") + "</span>";
  return open ? '<button type="button">' + body + "</button>" : "<div>" + body + "</div>";
}
