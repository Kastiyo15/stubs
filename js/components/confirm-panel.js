// The one "are you sure?" window. It opens over whatever is on screen, so
// Cancel goes back to exactly where the reader was.
import { $, esc } from "../core/dom.js";
import { origin } from "../core/motion.js";
import { lastTrigger } from "../events/motion.js";
import { onBackground, tool } from "./dialog.js";
import { XSVG } from "./sheets.js";

export const asking = () => !!$("#ask[open]");
export const stopAsking = () => $("#ask[open]")?.close();

function show(title, note, label, { cancel = "Cancel", tone = "dng" }, yes, closed) {
  stopAsking();
  const box = document.body.appendChild(Object.assign(document.createElement("dialog"), { id: "ask" }));
  box.setAttribute("aria-labelledby", "ask-title");
  box.innerHTML = '<header><h2 id="ask-title">' + esc(title) + '</h2><button type="button" class="x" aria-label="Close" data-ask="no">' + XSVG + '</button></header><div class="tool-content">' +
    (note ? '<p class="hint">' + esc(note) + "</p>" : "") + '<div class="act-row"><button type="button" class="btn" data-ask="no">' + esc(cancel) + '</button><button type="button" class="btn ' + tone + '" data-ask="yes">' + esc(label) + "</button></div></div>";
  for (const no of box.querySelectorAll('[data-ask="no"]')) no.onclick = () => box.close();
  box.querySelector('[data-ask="yes"]').onclick = (ev) => yes(box, ev.currentTarget);
  box.addEventListener("close", () => {
    closed?.();
    Promise.allSettled(box.getAnimations().map((a) => a.finished)).then(() => box.remove());
  }, { once: true });
  onBackground(box, () => box.close());
  box.showModal();
  origin(box, lastTrigger);
  box.querySelector('.act-row [data-ask="no"]').focus({ preventScroll: true });
}

// Resolves to true for yes, and false for Cancel, Close, Escape or Back.
export const ask = (title, note, label, look = {}) => new Promise((resolve) => {
  let answer = false;
  show(title, note, label, look, (box) => { answer = true; box.close(); }, () => resolve(answer));
});

// For an answer that has to reach the account first. run(open) returns true once it is
// done; open() says whether the window is still up, because the reader may have moved on.
export function confirmPanel(title, note, label, run) {
  show(title, note, label, {}, async (box, yes) => {
    const open = () => box.open && yes.isConnected;
    yes.disabled = true;
    const done = await run(open);
    if (!open()) return;
    if (!done) { yes.disabled = false; return; }
    box.close();
    if (tool.open) tool.close();
  });
}
