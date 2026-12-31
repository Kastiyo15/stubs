import { asking } from "../components/confirm-panel.js";
import { tool } from "../components/dialog.js";
import { closeQM, qm } from "../components/quick-actions.js";
import { requestClose } from "../components/sheets.js";
import { $ } from "../core/dom.js";
import { editor } from "../core/state.js";
import { closeEps } from "../features/episodes.js";
import { commitInput, setRate } from "../features/review-editor.js";
import { globalFind } from "../features/search.js";
import { doSearch } from "../features/title-search.js";
import { saveSettings } from "../pages/settings.js";

function initKeyboard() {
  document.addEventListener("keydown", (ev) => {
    if (tool.open || asking()) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k" && !editor.sheetKind) {
      ev.preventDefault();
      return globalFind();
    }
    if (qm) {
      if (ev.key === "Escape") {
        ev.preventDefault();
        return closeQM(true);
      }
      if (ev.key === "Tab") return closeQM(false);
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(ev.key)) {
        const it = [...$("#qmenu").querySelectorAll("button")],
          i = it.indexOf(document.activeElement);
        if (!it.length) return;
        ev.preventDefault();
        const n =
          ev.key === "Home"
            ? 0
            : ev.key === "End"
              ? it.length - 1
              : ev.key === "ArrowDown"
                ? (i + 1) % it.length
                : i <= 0
                  ? it.length - 1
                  : i - 1;
        return it[n].focus({ preventScroll: true });
      }
    }
    if (ev.key === "Escape") {
      if (editor.epsOpen) return closeEps();
      if (editor.sheetKind) return requestClose();
    }
    if (editor.sheetKind && !editor.epsOpen && ev.key === "Tab") {
      const f = [
        ...$("#sheet").querySelectorAll("button,input,textarea,select,summary,[tabindex='0']"),
      ].filter((x) => !x.disabled && x.offsetParent !== null);
      if (f.length) {
        const first = f[0],
          last = f[f.length - 1];
        if (
          ev.shiftKey &&
          (document.activeElement === first || document.activeElement === $("#sheet"))
        ) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
      }
    }
    if (
      ev.key === "Enter" &&
      ev.target.closest &&
      ev.target.closest("#settings") &&
      !ev.target.closest("#cloud-account") &&
      ev.target.tagName === "INPUT" &&
      ev.target.type !== "checkbox"
    ) {
      ev.preventDefault();
      // Leaving the box saves it.
      if (ev.target.id === "c-region") return ev.target.blur();
      return saveSettings();
    }
    if (!editor.draft) return;
    if (ev.key === "Enter" && ev.target.id === "f-title") {
      ev.preventDefault();
      return doSearch();
    }
    if ((ev.key === "Enter" || ev.key === ",") && ev.target.dataset && ev.target.dataset.tin) {
      ev.preventDefault();
      commitInput(ev.target);
      return;
    }
    if (ev.target.id === "rate") {
      const k = ev.key;
      let v = editor.draft.rating;
      if (k === "ArrowRight" || k === "ArrowUp") v += 0.5;
      else if (k === "ArrowLeft" || k === "ArrowDown") v -= 0.5;
      else if (k === "Home") v = 0;
      else if (k === "End") v = 5;
      else return;
      ev.preventDefault();
      setRate(v);
    }
  });
}

export { initKeyboard };
