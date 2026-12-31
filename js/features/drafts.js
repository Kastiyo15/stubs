import { ask } from "../components/confirm-panel.js";
import { popup, tool } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { PREFIX, scopedKey } from "../core/library-scope.js";
import { entryById } from "../core/library.js";
import { readPref, writePref } from "../core/preferences.js";
import { editor } from "../core/state.js";
import { fmtSeasons } from "./progress.js";
import { openSheet, readForm } from "./review-editor.js";
import { statNote } from "../stats/charts.js";

function draftKey() {
  return "draft-" + editor.draft.id;
}

function pendingDrafts() {
  const list = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(scopedKey("draft-"))) {
        const x = readPref(k.slice(PREFIX.length), null);
        if (x?.data) list.push(x);
      }
    }
  } catch {}
  return list.sort((a, b) => b.time - a.time);
}

function saveDraft() {
  if (!editor.draft || editor.sheetKind !== "entry" || !$("#f-title")) return;
  const f = readForm();
  if (JSON.stringify(f) === editor.draft._snap && !editor.draft.recovered) return;
  const data = {
    ...editor.draft,
    pendingTag: f.pendingTag,
    pendingColor: $("#tag-color").value,
    pendingInputs: Object.fromEntries(
      [...document.querySelectorAll("[data-tin]")].map((n) => [n.dataset.tin, n.value]),
    ),
    title: f.title,
    year: f.year,
    runtime: f.runtime,
    watched: f.watched,
    gp: f.gp,
    seasons: fmtSeasons(editor.draft.sel),
    [editor.draft.wl ? "note" : "review"]: f.review,
  };
  delete data.sel;
  delete data._snap;
  writePref(draftKey(), { time: Date.now(), data });
}

function clearDraft() {
  if (!editor.draft) return;
  try {
    localStorage.removeItem(scopedKey(draftKey()));
  } catch {}
  $("#draft-alert").hidden = !pendingDrafts().length;
}

function draftPanel() {
  const rows = pendingDrafts();
  popup(
    "Unfinished entries",
    rows
      .map(
        ({ time, data }, i) =>
          '<div class="tool-row"><span>' +
          esc(data.title || "Untitled") +
          "<small>" +
          new Date(time).toLocaleString("en-GB") +
          '</small></span><button class="btn sm" data-restore="' +
          i +
          '">Resume</button><button class="btn sm dng" data-forget="' +
          i +
          '">Discard</button></div>',
      )
      .join("") || statNote("No unfinished entries."),
  );
  tool.querySelectorAll("[data-forget]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (await ask("Discard this draft?", "What you wrote in it is lost.", "Discard")) {
          localStorage.removeItem(scopedKey("draft-") + rows[b.dataset.forget].data.id);
          $("#draft-alert").hidden = !pendingDrafts().length;
          draftPanel();
        }
      }),
  );
  tool.querySelectorAll("[data-restore]").forEach(
    (b) =>
      (b.onclick = () => {
        const data = rows[b.dataset.restore].data,
          current = entryById(data.id);
        if ((current && current.u !== data.u) || (!current && !data._new))
          return popup(
            "Entry changed",
            statNote(
              "This entry has changed since the draft. Copy your text before editing the latest version.",
            ) +
              '<p class="drev">' +
              esc(data.wl ? data.note : data.review) +
              "</p>",
          );
        tool.close();
        openSheet(current?.id, { restore: data, wl: data.wl });
      }),
  );
}

let draftTimer;

function initDrafts() {
  for (const name of ["input", "change", "click", "keyup"])
    document.addEventListener(name, () => {
      if (editor.sheetKind === "entry") {
        clearTimeout(draftTimer);
        draftTimer = setTimeout(saveDraft, 350);
      }
    });

  window.addEventListener("pagehide", saveDraft);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) saveDraft();
  });
}

export { clearDraft, draftPanel, initDrafts, pendingDrafts };
