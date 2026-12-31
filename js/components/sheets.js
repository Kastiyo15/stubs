import { ask } from "./confirm-panel.js";
import { preparePanel } from "./detail-motion.js";
import { clearConfirmation } from "./review-motion.js";
import { trail } from "./dialog.js";
import { $ } from "../core/dom.js";
import { doNow } from "../core/later.js";
import { editor } from "../core/state.js";
import { clearDraft } from "../features/drafts.js";
import { captureCollectionPanel, openCollectionDetail } from "../features/collection-panel.js";
import { openPerson } from "../features/people.js";
import { readForm } from "../features/review-editor.js";
import { openDetail } from "../features/title-details.js";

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
  const sh = $("#sheet");
  clearConfirmation();
  preparePanel(["detail", "collection"].includes(editor.sheetKind));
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
    (t || sh).focus({ preventScroll: true });
  }, 30);
}

function closeSheet() {
  doNow(); // The page underneath must be up to date before it can be used.
  editor.rateDrag = false;
  if (editor.sheetKind === "entry") clearDraft();
  trail.length = 0;
  // iOS taps on action buttons don't always move focus out of the editor.
  // Dismiss any active keyboard before restoring the page and its scroll.
  const active = document.activeElement;
  if (active?.closest("#sheet, #eps")) active.blur();
  $("#scrim").classList.remove("on");
  $("#sheet").classList.remove("on");
  lockScroll(false);
  $("#app").inert = false;
  $("#fab").inert = false;
  editor.draft = null;
  editor.detail = null;
  editor.suggestion = null;
  editor.episodeDraft = null;
  editor.person = null;
  editor.collection = null;
  editor.collectionReturn = null;
  editor.sheetKind = null;
  if (editor.lastFocus && editor.lastFocus.focus && document.contains(editor.lastFocus))
    editor.lastFocus.focus({ preventScroll: true });
}

// Entry editors opened from a collection return to that collection on
// save or cancel, instead of losing the user's place in the overview.
function openEntryWithCollectionReturn(open) {
  const at = trail.map(p => p.kind).lastIndexOf("collection");
  const point = editor.collectionReturn || (editor.sheetKind === "collection"
    ? { ...captureCollectionPanel(), ancestors: trail.slice() }
    : at >= 0 ? { ...trail[at].collection, ancestors: trail.slice(0, at) } : null);
  const origin = editor.lastFocus;
  editor.lastFocus = null;
  closeSheet();
  const result = open();
  if (editor.sheetKind === "entry") {
    if (point) editor.collectionReturn = point;
    if (origin?.isConnected) editor.lastFocus = origin;
  }
  return result;
}

function closeEntryOrReturn() {
  const point = editor.sheetKind === "entry" ? editor.collectionReturn : null;
  const origin = editor.lastFocus;
  closeSheet();
  if (point) openCollectionDetail(point.id, { restore: point, ancestors: point.ancestors || [], source: origin?.isConnected ? origin : null });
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
    const draft = editor.draft;
    void ask("Discard your changes?", "They haven’t been saved.", "Discard", { cancel: "Keep editing" }).then((yes) => {
      if (yes && editor.draft === draft) closeEntryOrReturn();
    });
    return;
  }
  const returnTo = editor.sheetKind === "detail" && !trail.length ? editor.suggestion?.opts.returnTo : null;
  closeEntryOrReturn();
  returnTo?.();
}

function saveTrail() {
  trail.push({
    id: editor.detail?.id,
    suggestion: editor.sheetKind === "detail" ? editor.suggestion : null,
    refocus: editor.sheetKind === "detail" && document.activeElement?.matches("[data-open-collection]") ? "[data-open-collection]" : undefined,
    kind: editor.sheetKind,
    collection: editor.sheetKind === "collection" ? captureCollectionPanel() : undefined,
    name: editor.person?.name,
    tmdbId: editor.person?.tmdbId,
    field: editor.person?.field,
    back: editor.person?.back,
    filtered: editor.person?.filtered,
    profile: editor.sheetKind === "person" ? editor.person?.profile : undefined,
    filmView: editor.sheetKind === "person" ? { ...editor.person?.filmView } : undefined,
    watchedLimit: editor.person?.watchedLimit,
    bioOpen: editor.person?.bioOpen,
    insightsOpen: $("#person-insights details")?.open,
    scroll: sBody().scrollTop,
  });
  if (trail.length > 20) trail.shift();
}

function trailBack() {
  const prev = trail.pop();
  if (!prev) return;
  if (prev.kind === "person") openPerson(prev.name, prev.field, prev);
  else if (prev.kind === "collection" && prev.collection) openCollectionDetail(prev.collection.id, { restore: prev.collection });
  else openDetail(prev.id, { refocus: prev.refocus, suggestion: prev.suggestion ?? null });
  sBody().scrollTop = prev.scroll;
  if (prev.kind === "detail" && $("#detail-extra"))
    $("#detail-extra").dataset.restore = prev.scroll;
}

export {
  XSVG,
  clearNotice,
  closeSheet,
  closeEntryOrReturn,
  openEntryWithCollectionReturn,
  requestClose,
  sBody,
  saveTrail,
  showNotice,
  showSheet,
  structureSheet,
  trailBack,
};
