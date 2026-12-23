import { popup, thumb, tool } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { keyer, raw, tally } from "../core/library.js";
import { rawLists } from "../core/lists.js";
import { editor } from "../core/state.js";
import { smartIndex, smartTitles, matchesSearch } from "../core/smart-list-model.js";
import { smartLists } from "./smart-lists.js";
import { openSmartDetail, openCustomDetail } from "../pages/smart-list-detail.js";
import { openPerson } from "./people.js";
import { openDetail } from "./title-details.js";
import { statNote } from "../stats/charts.js";

function listIndex() {
  const lists = rawLists(),
    key = keyer(raw().concat(lists.flatMap((l) => l.items))),
    index = new Map();
  for (const l of lists)
    for (const x of l.items) {
      const id = key(x);
      index.set(id, (index.get(id) || "") + " " + l.name);
    }
  return (e) => index.get(key(e)) || "";
}

function makeSearch(q) {
  const index = listIndex();
  return (e) =>
    [
      e.title,
      e.year,
      e.review,
      e.note,
      ...e.tags,
      ...e.genres,
      ...e.cast,
      ...e.directors,
      ...e.languages,
      ...e.countries,
      ...Object.values(e.srev),
      ...Object.values(e.gp),
      index(e),
    ]
      .join(" ")
      .toLowerCase()
      .includes(q);
}

function globalFind() {
  if (editor.sheetKind || tool.open) return;
  popup(
    "Search Stubs",
    '<input id="global-q" type="search" placeholder="Titles, people, lists, reviews…" aria-label="Search everything"><div id="global-results"></div>',
  );
  const q = $("#global-q"),
    out = $("#global-results"),
    rows = raw(),
    ls = rawLists(), smart = smartLists(), index = smartIndex(rows);
  q.focus();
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
          .filter(makeSearch(v))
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
        ls.filter((l) =>
          [l.name, l.desc, ...l.items.map((x) => x.title)].join(" ").toLowerCase().includes(v),
        ),
        (l) => esc(l.name),
        (l) => openCustomDetail(l.id),
      );
      h += group(
        "Smart Lists", smart.filter((l) => matchesSearch(l, smartTitles(l.rule, index), v)),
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
