import { origin } from "../core/motion.js";
import { lastTrigger } from "../events/motion.js";
import { ask } from "./confirm-panel.js";
import { stars } from "./ratings.js";
import { XSVG } from "./sheets.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { statNote } from "../stats/charts.js";

const tool = $("#tools"),
  trail = [];

// Goes before the main button of a window that saves something.
const CANCEL = '<button type="button" class="btn" data-cancel>Cancel</button>';

// Runs leave when someone presses the background, and not when a drag that began inside
// the window, such as selecting text, ends out there.
export function onBackground(box, leave) {
  let outside = false;
  const out = (ev) => {
    const r = box.getBoundingClientRect();
    return ev.target === box && (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom);
  };
  box.addEventListener("pointerdown", (ev) => { outside = out(ev); });
  box.addEventListener("click", (ev) => { if (outside && out(ev)) leave(); outside = false; });
}

// A window can have its own rule for closing: fn returns false to stay open. It covers
// Close, the background, Escape and Back, and lasts until the window shows something else.
let rule = null;
const beforeLeaving = (fn) => { rule = fn; };
const leave = () => { if (!rule || rule() !== false) tool.close(); };
// Something typed into a form that has its own Save button.
const typed = () => tool.querySelector(".act-row .btn.pri") && [...tool.querySelectorAll('textarea, input:not([type="search"], [type="checkbox"], [type="radio"], [type="file"])')].some((x) => x.value !== x.defaultValue);
function background() {
  const exit = tool.querySelector("[data-exit]");
  if (!exit) return;
  // A window with its own rule, or its own Close button, looks after what is in it.
  if (rule || exit.onclick !== leave || !typed()) return exit.click();
  void ask("Close without saving?", "What you typed will be lost.", "Close", { cancel: "Keep editing" }).then((yes) => { if (yes && exit.isConnected) tool.close(); });
}

// look "side" sits against the right edge, beside the page, where there is room.
function popup(title, body, look = "") {
  rule = null;
  tool.dataset.look = look;
  tool.innerHTML =
    '<header><h2 id="tools-title">' +
    esc(title) +
    '</h2><button type="button" class="x" aria-label="Close" data-exit>' +
    XSVG +
    '</button></header><div class="tool-content">' +
    body +
    "</div>";
  if (!tool.open) {
    tool.showModal();
    origin(tool, lastTrigger);
  }
  tool.scrollTop = 0;
  tool.querySelector("[data-exit]").onclick = leave;
}

function option(v, t) {
  return '<option value="' + esc(String(v)) + '">' + esc(String(t)) + "</option>";
}

function thumb(e) {
  return e.po ? '<img class="tiny" alt="" loading="lazy" src="' + IMG + "w92" + e.po + '">' : "";
}

function opts(arr) {
  return arr.map((v) => (Array.isArray(v) ? option(...v) : option(v, v))).join("");
}

function titleRows(rows, limit = 60) {
  return (
    rows
      .slice(0, limit)
      .map(
        (e) =>
          '<button class="tool-row" data-open-entry="' +
          esc(e.id) +
          '">' +
          thumb(e) +
          "<span>" +
          esc(e.title) +
          "<small>" +
          esc(e.wl ? "Watchlist" : fmtDate(e.watched)) +
          '</small></span><span class="stars">' +
          stars(e.rating) +
          "</span></button>",
      )
      .join("") || statNote("No matching titles yet.")
  );
}

function browseRows(label, rows, extra = "") {
  popup(label, extra + '<div id="browse-results"></div>');
  let n = 60;
  function draw() {
    const box = $("#browse-results");
    box.innerHTML =
      titleRows(rows, n) +
      (rows.length > n ? '<button class="btn" id="more-rows">Show more</button>' : "");
    if ($("#more-rows"))
      $("#more-rows").onclick = () => {
        n += 60;
        draw();
      };
  }
  draw();
}

function initDialog() {
  tool.addEventListener("click", (ev) => { if (ev.target.closest("[data-cancel]")) tool.close(); });
  onBackground(tool, background);
  tool.addEventListener("cancel", (ev) => {
    if (ev.target !== tool || !rule) return;
    ev.preventDefault();
    leave();
  });
  tool.addEventListener("close", () => {
    const clear = () => {
      if (!tool.open) tool.replaceChildren();
    };
    const closing = tool.getAnimations();
    if (closing.length) Promise.allSettled(closing.map((a) => a.finished)).then(clear);
    else clear();
  });
}

export { CANCEL, beforeLeaving, browseRows, initDialog, option, opts, popup, thumb, titleRows, tool, trail };
