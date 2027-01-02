// The badges and XP of the open library, and the one message after logging something: a
// new level comes first, then a new badge, then plain XP.
import { badgeArt } from "../components/badge-art.js";
import { onBackground } from "../components/dialog.js";
import { wonMessage, wonTitle } from "../components/badges.js";
import { newBadges, workOutBadges } from "../core/badges.js";
import { $, esc } from "../core/dom.js";
import { gained, hideLevels, levelFor, monthNow, workOutXp } from "../core/levels.js";
import { filterFranchises } from "../core/franchise-model.js";
import { trackedFranchises } from "../core/franchise-library.js";
import { picturesPart } from "../core/parts.js";
import { libraryRows, rowsOf } from "../core/library.js";
import { episodesOf } from "../services/episodes.js";

const SHOWN = 8000;
// Kept until the library changes, so one change means one new look through it.
let last = { rows: null, value: null };
function badgesFor(rows) {
  if (last.rows?.length !== rows.length || !rows.every((e, i) => e === last.rows[i])) last = { rows, value: workOutBadges(rows, episodesOf, filterFranchises(trackedFranchises(rows), rows)) };
  return last.value;
}
export const libraryBadges = () => badgesFor(libraryRows());

let counted = { rows: null, value: null };
export function libraryXp() {
  const rows = libraryRows();
  if (counted.rows !== rows) counted = { rows, value: workOutXp(rows) };
  return counted.value;
}

// Tickets already on the page show their picture as soon as it is here.
let pages = null;
function addPictures() {
  return picturesPart().then((part) => { pages = part; $("#bdg-art defs").insertAdjacentHTML("beforeend", part.pictures()); }, () => addEventListener("online", addPictures, { once: true }));
}
// The parts that wait (js/components/picture-part.js), or null and a call to again() once they are here.
export function levelPages(again) {
  if (!pages) picturesPart().then(again, () => {});
  return pages;
}
// The part of Home about your level, or null without it. again() runs once it can be drawn.
export function homeLevel(again) {
  const draw = hideLevels() ? null : levelPages(again);
  if (!draw) return null;
  const xp = libraryXp(), node = document.createElement("section");
  node.className = "home-section";
  node.innerHTML = draw.homeLevel(xp, levelFor(xp.total), monthNow(), openPage());
  return node;
}
let earlier = null, timer = 0, hide = 0, peak = 0, openPage = () => false;
// goTo: { badges(), level() }, which open those pages. canOpen() says whether they exist.
export function initBadges(goTo, canOpen) {
  document.body.insertAdjacentHTML("beforeend", badgeArt());
  void addPictures();
  openPage = canOpen;
  const box = $("#badge-won");
  box.onclick = (ev) => { const b = ev.target.closest("button"); if (b) { close(); goTo[b.dataset.to || "badges"](); } };
  $("#level-up").onclick = (ev) => { if (ev.target.closest("button")) $("#level-up").close(); };
  onBackground($("#level-up"), () => $("#level-up").close());
}
function close() {
  clearTimeout(hide);
  $("#badge-won").classList.remove("on");
}
// Called with the entries as they were before each change made on this device.
// Changes that arrive by sync were announced where they were made.
export function badgesAfter(entries) {
  earlier ||= entries;
  clearTimeout(timer);
  timer = setTimeout(look, 900);
}
// A message would cover the buttons of an open window, so it waits for that to close.
function look() {
  if (document.querySelector(".sheet.on, dialog:modal")) { timer = setTimeout(look, 600); return; }
  const before = earlier;
  earlier = null;
  const rows = rowsOf(before), won = newBadges(badgesFor(rows), libraryBadges()), more = hideLevels() ? null : gained(workOutXp(rows), libraryXp(), peak);
  if (more) peak = Math.max(peak, more.at.level);
  if (more?.up && pages) {
    const window = $("#level-up");
    close();
    window.innerHTML = pages.levelUp(more, won.length ? esc(wonTitle(won)) : "");
    window.showModal();
  } else if (won.length) show(wonMessage(won, openPage(), more?.xp));
  else if (more && pages) show(pages.xpMessage(more, openPage()), 4000);
}
function show(html, time = SHOWN) {
  const box = $("#badge-won");
  box.innerHTML = html;
  // Drawn once before it slides in, so the glint has somewhere to start.
  void box.offsetWidth;
  box.classList.add("on");
  clearTimeout(hide);
  hide = setTimeout(close, time);
}
