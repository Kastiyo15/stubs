import { preparePanel, returnDetail } from "./detail-motion.js";
import { clearConfirmation } from "./review-motion.js";
import { trail } from "./dialog.js";
import { $ } from "../core/dom.js";
import { render } from "../core/navigation.js";
import { editor, viewState } from "../core/state.js";
import { clearDraft } from "../features/drafts.js";
import { flushList } from "../features/list-editor.js";
import { openPerson } from "../features/people.js";
import { readForm } from "../features/review-editor.js";
import { relatedObserver } from "../features/similar-titles.js";
import { openDetail } from "../features/title-details.js";
import { observeScores } from "../services/scores.js";

const XSVG =
  '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function sBody(el) {
  el = el || $("#sheet");
  return el.querySelector(":scope>.sbody") || el;
}

/* Wraps freshly injected sheet markup: drag handle, a fixed close button, one scrolling body, and the action bar pinned below it. */
function structureSheet(el) {
  const kids = Array.from(el.childNodes),
    acts = kids.find((n) => n.nodeType === 1 && n.classList.contains("actions")),
    x = el.querySelector(".x");
  if (x) x.remove();
  const body = document.createElement("div");
  body.className = "sbody";
  kids.forEach((n) => {
    if (n !== acts) body.appendChild(n);
  });
  el.textContent = "";
  const grab = document.createElement("div");
  grab.className = "grab";
  grab.setAttribute("aria-hidden", "true");
  el.appendChild(grab);
  if (x) {
    x.innerHTML = XSVG;
    el.appendChild(x);
  }
  el.appendChild(body);
  if (acts) el.appendChild(acts);
  el.classList.toggle("has-hero", !!body.querySelector(".hero.tall"));
}

function lockScroll(on) {
  document.documentElement.classList.toggle("sheet-open", !!on);
}

function showSheet(focusSel, keepScroll) {
  if (editor.sheetKind === "list") queueMicrotask(observeScores);
  const sh = $("#sheet");
  clearConfirmation();
  preparePanel(editor.sheetKind === "detail");
  structureSheet(sh);
  if (!keepScroll) sBody().scrollTop = 0;
  lockScroll(true);
  $("#scrim").classList.add("on");
  sh.classList.add("on");
  $("#app").inert = true;
  $("#fab").inert = true;
  const body = sBody();
  setTimeout(() => {
    if (!body.isConnected || !sh.classList.contains("on") || sh.inert) return;
    const t = focusSel && $(focusSel);
    (t || sh).focus();
  }, 30);
}

function closeSheet() {
  if (editor.sheetKind === "detail") returnDetail(editor.detail?.id);
  editor.rateDrag = false;
  relatedObserver?.disconnect();
  if (editor.sheetKind === "entry") clearDraft();
  trail.length = 0;
  if (editor.sheetKind === "list") flushList();
  $("#scrim").classList.remove("on");
  $("#sheet").classList.remove("on");
  lockScroll(false);
  $("#app").inert = false;
  $("#fab").inert = false;
  const wasList = editor.sheetKind === "list";
  editor.draft = null;
  editor.detail = null;
  editor.episodeDraft = null;
  editor.person = null;
  viewState.list = null;
  editor.sheetKind = null;
  if (editor.lastFocus && editor.lastFocus.focus && document.contains(editor.lastFocus))
    editor.lastFocus.focus();
  if (wasList) render();
}

function showNotice(html) {
  $("#notice").innerHTML = '<div class="notice" role="alert">' + html + "</div>";
  sBody().scrollTop = 0;
}

function clearNotice() {
  const n = $("#notice");
  if (n) n.innerHTML = "";
}

function requestClose() {
  if (
    editor.sheetKind === "entry" &&
    editor.draft &&
    JSON.stringify(readForm()) !== editor.draft._snap
  ) {
    showNotice(
      '<p>You have unsaved changes. Discard them?</p><div class="nbtns"><button class="btn sm" data-act="keep">Keep editing</button><button class="btn sm dng" data-act="discard">Discard</button></div>',
    );
    return;
  }
  closeSheet();
}

function saveTrail() {
  trail.push({
    id: editor.detail?.id,
    kind: editor.sheetKind,
    name: editor.person?.name,
    field: editor.person?.field,
    back: editor.person?.back,
    filtered: editor.person?.filtered,
    scroll: sBody().scrollTop,
  });
  if (trail.length > 20) trail.shift();
}

function trailBack() {
  const prev = trail.pop();
  if (!prev) return;
  if (prev.kind === "person") openPerson(prev.name, prev.field, prev);
  else openDetail(prev.id);
  sBody().scrollTop = prev.scroll;
  if (prev.kind === "detail" && $("#detail-extra")) $("#detail-extra").dataset.restore = prev.scroll;
}

export {
  XSVG,
  clearNotice,
  closeSheet,
  requestClose,
  sBody,
  saveTrail,
  showNotice,
  showSheet,
  structureSheet,
  trailBack,
};
