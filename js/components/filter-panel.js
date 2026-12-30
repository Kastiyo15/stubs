// Shared filter panel UI: the extra-filter selects, active chips and filter
// count used by the Diary, Watchlist and Custom / Smart Lists.
import { $, esc } from "../core/dom.js";
import { FILTERS, activeFilters, filterOptions, matchesFilters, sectionNote } from "../core/title-filters.js";
import { cachedScore, scorePath } from "../services/scores.js";
import { createFilterChoiceSearch } from "../core/watched-cache.js";
import { option } from "./dialog.js";

const titleScore = (e) => (e.tmdb ? cachedScore(scorePath(e))?.vote_average : undefined);
const matchesExtra = (e, values) => matchesFilters(e, values, titleScore);

// The same groups on every page, so a filter is always found in the same place.
const GROUPS = [
  ["People", ["cast", "directors"]],
  ["Title", ["genres", "release", "runtime", "countries", "languages", "originalLanguage"]],
  ["Your library", ["tags", "review", "status", "prio", "liked", "fav"]],
  ["Scores", ["rating", "score"]],
];

// On phones each group is folded away under its name. One opened stays open, on
// every page, until Stubs is closed.
const openSections = new Set();

// Panels are <dialog>s: inline below the toolbar on large screens, a modal bottom
// sheet on phones. The top layer keeps the sheet clear of the page containers.
function setPanel(panel, open) {
  panel.hidden = !open;
  if (panel.tagName === "DIALOG") {
    if (open && !panel.open) {
      if (matchMedia("(max-width: 640px)").matches) {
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
    if (!open && panel.open) panel.close();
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
// own: controls the page already has, as { section, key, label, node }. They come first in their group.
function drawExtraSelects(box, keys, rows, values, stamp, searchable = [], own = [], extra = []) {
  if (box.dataset.stamp !== stamp) {
    box.dataset.stamp = stamp;
    const active = document.activeElement, focus = active?.dataset?.extra, kept = own.map((x) => $(x.node));
    const select = (k) => searchable.includes(k)
      ? '<details class="tb-person-picker" data-filter-picker="' + k + '"><summary></summary><div class="tb-person-body"><input type="search" data-picker-query aria-label="Search ' + FILTERS[k] + '" placeholder="Search ' + FILTERS[k] + '"><div data-picker-options></div></div></details>'
      : '<select aria-label="' + FILTERS[k] + '" data-extra="' + k + '">' + option("", FILTERS[k]) +
      filterOptions(k, rows).map(([v, t]) => option(v, t)).join("") + "</select>";
    const ownIn = (name) => own.filter((x) => x.section === name);
    const names = [...own.map((x) => x.section).filter((name) => !GROUPS.some(([known]) => known === name)), ...GROUPS.map(([name]) => name)];
    const groups = [...new Set(names)].map((name) => [name, (GROUPS.find(([known]) => known === name)?.[1] || []).filter((k) => keys.includes(k))]).filter(([name, list]) => list.length || ownIn(name).length);
    const rest = keys.filter((k) => !groups.some(([, list]) => list.includes(k)));
    if (rest.length) groups.push(["More", rest]);
    const page = document.createElement("template");
    page.innerHTML = groups
      .map(([name, list]) =>
        '<fieldset class="tb-group' + (list.length > 4 ? " wide" : "") + (openSections.has(name) ? "" : " folded") + '" data-section="' + name + '"><legend><span class="tb-name">' + name + '</span><button type="button" class="tb-fold" aria-expanded="' + openSections.has(name) + '"><span>' + name + '<small></small></span></button></legend><div class="tb-grid">' + list.map(select).join("") + "</div>" +
        (list.includes("score")
          ? '<small>TMDB filters use cached scores. <button type="button" class="plink" data-new="scores">Load missing scores</button></small>'
          : "") + "</fieldset>")
      .join("");
    // The page's own controls are moved, not copied, so their handlers stay.
    own.forEach((x, i) => {
      const grid = page.content.querySelector('[data-section="' + x.section + '"] .tb-grid');
      grid.insertBefore(kept[i], grid.children[ownIn(x.section).indexOf(x)] || null);
    });
    box.replaceChildren(page.content);
    if (kept.includes(active)) active.focus({ preventScroll: true });
    if (focus) box.querySelector('[data-extra="' + focus + '"]')?.focus({ preventScroll: true });
  }
  const chosen = new Map([...extra, ...activeFilters(values)]);
  for (const group of box.querySelectorAll("[data-section]")) {
    const fields = [...own.filter((x) => x.section === group.dataset.section).map((x) => [x.key, x.label]),
      ...[...group.querySelectorAll("[data-extra], [data-filter-picker]")].map((n) => n.dataset.extra || n.dataset.filterPicker).map((k) => [k, FILTERS[k]])];
    const note = group.querySelector(".tb-fold small"), next = sectionNote(fields, chosen);
    if (note.textContent !== next) note.textContent = next;
    note.classList.toggle("on", fields.some(([k]) => chosen.has(k)));
  }
  for (const node of box.querySelectorAll("[data-extra]")) {
    const value = values[node.dataset.extra] || "";
    if (node.value !== value) node.value = value;
  }
  for (const picker of box.querySelectorAll("[data-filter-picker]")) {
    const label = values[picker.dataset.filterPicker] || FILTERS[picker.dataset.filterPicker];
    const summary = picker.querySelector("summary");
    if (summary.textContent !== label) summary.textContent = label;
    if (picker.open) picker.querySelectorAll("[data-picker-value]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.pickerValue === (values[picker.dataset.filterPicker] || ""))));
  }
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
   Optional: o.own lists controls the page already has (see drawExtraSelects).
   o.extra() lists [key, label] for filters kept outside o.values()
   (counted and shown as chips) and o.clearExtra(key) removes one. */
function createFilterPanel(o) {
  const el = (k) => $(o.ids[k]);
  const open = (v) => {
    setPanel(el("panel"), v);
    el("toggle").setAttribute("aria-expanded", String(v));
  };
  let pickerRows = [], pickerStamp, pickerSearch = new Map(), stampRows, stamp = "", stampRevision = 0, lastChips, chipsNode;
  const pickerOptions = picker => {
    const rows = pickerRows, k = picker.dataset.filterPicker;
    if (!pickerSearch.has(k)) pickerSearch.set(k, createFilterChoiceSearch(filterOptions(k, rows)));
    const query = picker.querySelector("[data-picker-query]").value;
    const {matches,count} = pickerSearch.get(k)(query);
    const selected = (o.values() || {})[k] || "";
    const optionBtn = (v,label) => '<button type="button" class="tb-person-option" data-picker-value="' + esc(v) +
      '" aria-pressed="' + (selected === v) + '">' + esc(label) + '</button>';
    picker.querySelector("[data-picker-options]").innerHTML = optionBtn("", "All " + (k === "cast" ? "actors" : "directors / creators")) +
      matches.map(([v,label]) => optionBtn(v,label)).join("") +
      '<p class="note tb-person-count">' + (count > matches.length ? "Showing " + matches.length + " of " + count + ". Type to narrow results." :
      count ? count + " matches" : "No matches") + '</p>';
  };
  const draw = () => {
    const values = o.values() || {}, extra = o.extra ? o.extra() : [];
    if (!el("panel").hidden) {
      const rows = o.rows();
      // Cached read-only pools can use reference identity; the old revision
      // fingerprint remains in place for existing Watchlist and Lists pools.
      if (o.stableRows) {
        if (stampRows !== rows) { stampRows = rows; stamp = "pool:" + (++stampRevision); }
      } else stamp = rows.map((e) => (e.id ?? e.key) + "@" + (e.u ?? "")).join("|");
      if (pickerStamp !== stamp) { pickerRows = rows; pickerStamp = stamp; pickerSearch.clear(); }
      drawExtraSelects(el("box"), o.keys, rows, values, stamp, o.searchableKeys || [], o.own, extra);
    }
    const count = Object.keys(values).length + extra.length;
    el("badge").hidden = !count;
    el("badge").textContent = count;
    const chips = chipsHtml([...extra, ...activeFilters(values)]);
    const target = el("chips");
    if (target !== chipsNode || chips !== lastChips) { target.innerHTML = chips; lastChips = chips; chipsNode = target; }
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
    el("box").addEventListener("click", (ev) => {
      const fold = ev.target.closest(".tb-fold"), group = fold?.closest("[data-section]");
      if (!group) return;
      const folded = group.classList.toggle("folded");
      fold.setAttribute("aria-expanded", String(!folded));
      openSections[folded ? "delete" : "add"](group.dataset.section);
    });
    el("box").onchange = ({ target: t }) => {
      if (!t.dataset.extra) return;
      const next = { ...(o.values() || {}) };
      if (t.value) next[t.dataset.extra] = t.value;
      else delete next[t.dataset.extra];
      o.apply(next);
    };
    if (o.searchableKeys?.length) {
      const box = el("box");
      box.addEventListener("toggle", ev => {
        const picker = ev.target;
        if (!picker.matches?.("[data-filter-picker]") || !picker.open) return;
        box.querySelectorAll("[data-filter-picker][open]").forEach(other => { if(other!==picker) other.open=false; });
        pickerOptions(picker);
        picker.querySelector("[data-picker-query]").focus({preventScroll:true});
      }, true);
      box.addEventListener("input", ev => {
        const picker = ev.target.closest("[data-filter-picker]");
        if (picker && ev.target.matches("[data-picker-query]")) pickerOptions(picker);
      });
      box.addEventListener("click", ev => {
        const button = ev.target.closest("[data-picker-value]");
        if (!button) return;
        const picker = button.closest("[data-filter-picker]"), k = picker.dataset.filterPicker;
        const next = {...(o.values() || {})};
        if (button.dataset.pickerValue) next[k] = button.dataset.pickerValue; else delete next[k];
        picker.open = false;
        picker.querySelector("[data-picker-query]").value = "";
        o.apply(next);
        picker.querySelector("summary").focus({preventScroll:true});
      });
    }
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
