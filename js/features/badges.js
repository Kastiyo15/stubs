// The badges of the open library, and the message when something just logged earns one.
import { badgeArt } from "../components/badge-art.js";
import { wonMessage } from "../components/badges.js";
import { newBadges, workOutBadges } from "../core/badges.js";
import { $ } from "../core/dom.js";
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

// Tickets already on the page show their picture as soon as it is here.
function addPictures() {
  return picturesPart().then((part) => $("#bdg-art defs").insertAdjacentHTML("beforeend", part.pictures()), () => addEventListener("online", addPictures, { once: true }));
}
let earlier = null, timer = 0, hide = 0, openPage = () => null;
// open() goes to the page with every badge. canOpen() says whether there is one.
export function initBadges(open, canOpen) {
  document.body.insertAdjacentHTML("beforeend", badgeArt());
  void addPictures();
  openPage = () => (canOpen() ? open : null);
  const box = $("#badge-won");
  box.onclick = (ev) => { if (ev.target.closest("button")) { close(); open(); } };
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
  const won = newBadges(badgesFor(rowsOf(before)), libraryBadges());
  if (won.length) show(won);
}
function show(won) {
  const box = $("#badge-won");
  box.innerHTML = wonMessage(won, !!openPage());
  // Drawn once before it slides in, so the glint has somewhere to start.
  void box.offsetWidth;
  box.classList.add("on");
  clearTimeout(hide);
  hide = setTimeout(close, SHOWN);
}
