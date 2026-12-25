// Shared filter panel UI: the extra-filter selects, active chips and filter
// count used by the Diary, Watchlist and Custom / Smart Lists.
import { $, esc } from "../core/dom.js";
import { FILTERS, activeFilters, filterOptions, matchesFilters } from "../core/title-filters.js";
import { cachedScore, scorePath } from "../services/scores.js";
import { option } from "./dialog.js";

const titleScore = (e) => (e.tmdb ? cachedScore(scorePath(e))?.vote_average : undefined);
const matchesExtra = (e, values) => matchesFilters(e, values, titleScore);

// Redraw the selects only when the row set changes, so an open select keeps focus.
function drawExtraSelects(box, keys, rows, values, stamp) {
  if (box.dataset.stamp !== stamp) {
    box.dataset.stamp = stamp;
    const focus = document.activeElement?.dataset?.extra;
    box.innerHTML =
      keys
        .map((k) => '<select aria-label="' + FILTERS[k] + '" data-extra="' + k + '">' + option("", FILTERS[k]) +
          filterOptions(k, rows).map(([v, t]) => option(v, t)).join("") + "</select>")
        .join("") +
      (keys.includes("score")
        ? '<small>TMDB filters use cached scores. <button type="button" class="plink" data-new="scores">Load missing scores</button></small>'
        : "");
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
   o.reset() optionally clears more than the extras. */
function createFilterPanel(o) {
  const el = (k) => $(o.ids[k]);
  const open = (v) => {
    el("panel").hidden = !v;
    el("toggle").setAttribute("aria-expanded", String(v));
  };
  const draw = () => {
    const values = o.values() || {}, rows = o.rows();
    if (!el("panel").hidden)
      drawExtraSelects(el("box"), o.keys, rows, values, rows.map((e) => (e.id ?? e.key) + "@" + (e.u ?? "")).join("|"));
    const count = Object.keys(values).length;
    el("badge").hidden = !count;
    el("badge").textContent = count;
    el("chips").innerHTML = chipsHtml(activeFilters(values));
  };
  const init = () => {
    el("toggle").onclick = () => {
      open(el("panel").hidden);
      draw();
    };
    el("panel").addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      open(false);
      el("toggle").focus();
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
      const next = { ...(o.values() || {}) };
      delete next[k];
      o.apply(next);
    };
  };
  return { draw, init, open };
}

export { chipsHtml, createFilterPanel, drawExtraSelects, matchesExtra, titleScore };
