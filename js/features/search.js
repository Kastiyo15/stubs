import { filterFranchises } from "../core/franchise-model.js";
import { collectionProgressText } from "../components/collection-links.js";
import { filterCollections } from "../core/collection-overview.js";
import { hiddenCollections, openLinkedCollection } from "./collection-integrations.js";
import { collectionSnapshot } from "../services/collections.js";
import { locationText } from "../core/title-location.js";
import { popup, thumb, tool } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { keyer, raw, tally } from "../core/library.js";
import { rawLists, handpickedLists } from "../core/lists.js";
import { availableFranchises } from "../core/franchise-library.js";
import { editor } from "../core/state.js";
import { titleSearchText } from "../core/title-search-text.js";
import { customTitles, smartIndex, smartTitles, matchesSearch } from "../core/smart-list-model.js";
import { smartLists } from "./smart-lists.js";
import { openSmartDetail, openCustomDetail, openFranchiseDetail } from "../pages/smart-list-detail.js";
import { openPerson } from "./people.js";
import { openDetail } from "./title-details.js";
import { statNote } from "../stats/charts.js";

function listIndex(rows = raw()) {
  const lists = handpickedLists(), smart = smartLists(),
    idx = smartIndex(rows, lists.flatMap((l) => l.items)), index = new Map();
  const add = (e, name) => {
    const id = idx.key(e);
    index.set(id, (index.get(id) || "") + " " + name);
  };
  for (const l of lists) for (const x of l.items) add(x, l.name);
  const smartIdx = smartIndex(rows);
  for (const l of smart) for (const x of smartTitles(l.rule, smartIdx)) add(x, l.name);
  return (e) => index.get(idx.key(e)) || "";
}

// For interactive title pages, cache the expensive list membership index
// and per-title search text for the lifetime of a coherent library snapshot.
export function createSearchMatcher(rows = raw()) {
  const index = listIndex(rows), texts = new WeakMap();
  return q => {
    const query = q.trim().toLowerCase();
    return e => {
      if (!texts.has(e)) texts.set(e, titleSearchText(e) + index(e).toLowerCase());
      return texts.get(e).includes(query);
    };
  };
}
function makeSearch(q, rows = raw()) {
  return createSearchMatcher(rows)(q);
}

function globalFind() {
  if (editor.sheetKind || tool.open) return;
  const origin = document.activeElement;
  popup(
    "Search Stubs",
    '<input id="global-q" type="search" placeholder="Titles, people, lists, collections…" aria-label="Search everything"><div id="global-results"></div>',
  );
  const q = $("#global-q"),
    out = $("#global-results"),
    rows = raw(),
    ls = rawLists(), smart = smartLists(), index = smartIndex(rows, ls.flatMap((l) => l.items)),
    custom = ls.map(l => ({ l, rows: customTitles(l, index) })),
    smartMatches = smart.map(l => ({ l, rows: smartTitles(l.rule, smartIndex(rows)) })),
    collections = collectionSnapshot(rows).collections, franchises = availableFranchises(rows);
  q.focus({ preventScroll: true });
  function find() {
    const v = q.value.trim().toLowerCase(),
      actions = [];
    const group = (name, arr, display, act) =>
      arr.length
        ? "<h3>" +
          name +
          "</h3>" +
          arr
            .slice(0, 10)
            .map(
              (x) =>
                '<button class="tool-row" data-hit="' +
                (actions.push(() => act(x)) - 1) +
                '">' +
                display(x) +
                "</button>",
            )
            .join("")
        : "";
    let h = "";
    const hits = v
      ? rows
          .filter(makeSearch(v, rows))
          .sort(
            (a, b) =>
              Number(b.title.toLowerCase().includes(v)) - Number(a.title.toLowerCase().includes(v)),
          )
      : rows
          .filter((e) => !e.wl)
          .sort((a, b) => b.watched.localeCompare(a.watched))
          .slice(0, 5);
    for (const wl of [false, true])
      h += group(
        wl ? "Watchlist" : v ? "Diary" : "Recent",
        hits.filter((x) => x.wl === wl),
        (e) =>
          thumb(e) +
          esc(e.title) +
          "<small>" +
          (e.year || "") +
          (locationText(e) ? " · " + esc(locationText(e)) : "") +
          (e.watched ? " · " + fmtDate(e.watched) : "") +
          "</small>",
        (e) => openDetail(e.id),
      );
    if (v) {
      for (const f of ["cast", "directors"])
        h += group(
          f === "cast" ? "Actors" : "Directors and creators",
          tally(rows, f).filter((x) => x.name.toLowerCase().includes(v)),
          (x) => esc(x.name),
          (x) => openPerson(x.name, f),
        );
      h += group(
        "Lists",
        custom.filter(({l, rows}) => matchesSearch(l, rows, v)).map(({l}) => l),
        (l) => esc(l.name),
        (l) => openCustomDetail(l.id),
      );
      h += group("Franchises", filterFranchises(franchises,rows,{query:v}), ({l,progress:p}) => {
        return "<span>" + esc(l.name) + "<small>" + p.completed + " of " + p.total + " completed</small></span>";
      }, ({l}) => openFranchiseDetail(l.id));
      h += group("Collections", filterCollections(collections, { query: v, hidden: hiddenCollections() }),
        c => thumb(c) + '<span>' + esc(c.name) + '<small>' + esc(collectionProgressText(c)) + '</small></span>',
        c => openLinkedCollection(c.id, { source: origin, ref: c }));
      h += group(
        "Smart Lists", smartMatches.filter(({l, rows}) => matchesSearch(l, rows, v)).map(({l}) => l),
        (l) => esc(l.name), (l) => openSmartDetail(l.id),
      );
    }
    out.innerHTML = h || statNote("No matches.");
    out.onclick = (ev) => {
      const b = ev.target.closest("[data-hit]");
      if (b) {
        tool.close();
        actions[+b.dataset.hit]();
      }
    };
  }
  q.oninput = find;
  q.onkeydown = (ev) => {
    if (ev.key === "Enter") out.querySelector("button")?.click();
  };
  find();
}

function initSearch() {
  $("#find-any").onclick = globalFind;
}

export { globalFind, initSearch, makeSearch };
