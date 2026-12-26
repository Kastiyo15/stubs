// Shared filter panel UI: the extra-filter selects, active chips and filter
// count used by the Diary, Watchlist and Custom / Smart Lists.
import { $, esc } from "../core/dom.js";
import { FILTERS, activeFilters, filterOptions, matchesFilters } from "../core/title-filters.js";
import { cachedScore, scorePath } from "../services/scores.js";
import { option } from "./dialog.js";

const titleScore = (e) => (e.tmdb ? cachedScore(scorePath(e))?.vote_average : undefined);
const matchesExtra = (e, values) => matchesFilters(e, values, titleScore);

// The same groups on every page, so a filter is always found in the same place.
const GROUPS = [
  ["People", ["cast", "directors"]],
  ["Title", ["genres", "release", "runtime", "countries", "languages", "originalLanguage"]],
  ["Your library", ["tags", "review", "status"]],
  ["Scores", ["score"]],
];

// Panels are <dialog>s: inline below the toolbar on large screens, a modal bottom
// sheet on phones. The top layer keeps the sheet clear of the page containers.
function setPanel(panel, open) {
  panel.hidden = !open;
  if (panel.tagName === "DIALOG") {
    if (open && !panel.open) {
      if (matchMedia("(max-width: 640px)").matches) {
        const sortView = panel.querySelector(".tb-view-group");
        if (sortView) sortView.open = false;
        let heading = panel.querySelector(".tb-panel-title");
        if (!heading) {
          heading = document.createElement("h2");
          heading.className = "tb-panel-title";
          heading.textContent = panel.getAttribute("aria-label") || "Filters";
          heading.tabIndex = -1;
          panel.prepend(heading);
        }
        // Native dialog initial focus must not land on a select (iOS may
        // immediately show its picker). The heading is not in the tab order.
        heading.setAttribute("autofocus", "");
        panel.showModal();
        heading.focus({ preventScroll: true });
        panel.scrollTop = 0;
      } else panel.show();
    }
    if (!open && panel.open) {
      panel.close();
      const sortView = panel.querySelector(".tb-view-group");
      if (sortView) sortView.open = false;
    }
  }
  document.documentElement.classList.toggle("tb-sheet", !!open && panel.matches(":modal"));
}
// Wire the behaviour every panel shares: Done / backdrop close, native close, Escape.
function bindPanel(panel, toggle, shut) {
  panel.addEventListener("click", (ev) => {
    if ((ev.target === panel && panel.matches(":modal")) || ev.target.closest("[data-close-panel]")) shut();
  });
  panel.addEventListener("close", () => {
    document.documentElement.classList.remove("tb-sheet");
    if (!panel.hidden) {
      panel.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
    }
  });
  panel.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") shut();
  });
}

// Redraw the selects only when the row set changes, so an open select keeps focus.
function drawExtraSelects(box, keys, rows, values, stamp) {
  if (box.dataset.stamp !== stamp) {
    box.dataset.stamp = stamp;
    const focus = document.activeElement?.dataset?.extra;
    const select = (k) =>
      '<select aria-label="' + FILTERS[k] + '" data-extra="' + k + '">' + option("", FILTERS[k]) +
      filterOptions(k, rows).map(([v, t]) => option(v, t)).join("") + "</select>";
    const groups = GROUPS.map(([name, list]) => [name, list.filter((k) => keys.includes(k))]).filter(([, list]) => list.length);
    const rest = keys.filter((k) => !groups.some(([, list]) => list.includes(k)));
    if (rest.length) groups.push(["More", rest]);
    box.innerHTML = groups
      .map(([name, list]) =>
        '<fieldset class="tb-group' + (list.length > 4 ? " wide" : "") + '"><legend>' + name + '</legend><div class="tb-grid">' + list.map(select).join("") + "</div>" +
        (list.includes("score")
          ? '<small>TMDB filters use cached scores. <button type="button" class="plink" data-new="scores">Load missing scores</button></small>'
          : "") + "</fieldset>")
      .join("");
    if (focus) box.querySelector('[data-extra="' + focus + '"]')?.focus({ preventScroll: true });
  }
  for (const node of box.querySelectorAll("[data-extra]")) node.value = values[node.dataset.extra] || "";
}

function chipsHtml(active) {
  return (
    active
      .map(([k, label]) => '<button type="button" class="chip" data-remove-filter="' + k + '" aria-label="Remove ' + esc(label) + '">' + esc(label) + " ×</button>")
      .join("") +
    (active.length ? '<button type="button" class="plink" data-remove-filter="all">Clear all</button>' : "")
  );
}

/* A self-contained panel: o.ids = { toggle, panel, box, chips, clear, badge },
   o.keys = filters to offer, o.rows() = full pool for options, o.values() =
   current { key: value }, o.apply(next) stores new values and re-renders,
   o.reset() optionally clears more than the extras.
   Optional: o.extra() lists [key, label] for filters kept outside o.values()
   (counted and shown as chips) and o.clearExtra(key) removes one. */
function createFilterPanel(o) {
  const el = (k) => $(o.ids[k]);
  const open = (v) => {
    setPanel(el("panel"), v);
    el("toggle").setAttribute("aria-expanded", String(v));
  };
  const draw = () => {
    const values = o.values() || {}, rows = o.rows(), extra = o.extra ? o.extra() : [];
    if (!el("panel").hidden)
      drawExtraSelects(el("box"), o.keys, rows, values, rows.map((e) => (e.id ?? e.key) + "@" + (e.u ?? "")).join("|"));
    const count = Object.keys(values).length + extra.length;
    el("badge").hidden = !count;
    el("badge").textContent = count;
    el("chips").innerHTML = chipsHtml([...extra, ...activeFilters(values)]);
  };
  const init = () => {
    el("toggle").onclick = () => {
      open(el("panel").hidden);
      draw();
    };
    bindPanel(el("panel"), el("toggle"), () => {
      open(false);
      el("toggle").focus({ preventScroll: true });
    });
    el("box").onchange = ({ target: t }) => {
      if (!t.dataset.extra) return;
      const next = { ...(o.values() || {}) };
      if (t.value) next[t.dataset.extra] = t.value;
      else delete next[t.dataset.extra];
      o.apply(next);
    };
    el("clear").onclick = () => (o.reset || (() => o.apply({})))();
    el("chips").onclick = (ev) => {
      const k = ev.target.closest("[data-remove-filter]")?.dataset.removeFilter;
      if (!k) return;
      if (k === "all") return (o.reset || (() => o.apply({})))();
      if (o.extra && o.extra().some(([key]) => key === k)) return o.clearExtra(k);
      const next = { ...(o.values() || {}) };
      delete next[k];
      o.apply(next);
    };
  };
  return { draw, init, open };
}

export { bindPanel, chipsHtml, createFilterPanel, drawExtraSelects, matchesExtra, setPanel, titleScore };
