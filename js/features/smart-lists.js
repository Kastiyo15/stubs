import { opts, popup, tool } from "../components/dialog.js";
import { smartQaBtn } from "../components/quick-actions.js";
import { IMG } from "../core/constants.js";
import { smartIndex, smartTitles, ruleSummary, ruleIcon, listArtwork } from "../core/smart-list-model.js";
import { revealListType } from "../pages/lists.js";
import { $, esc } from "../core/dom.js";
import { cleanName, uid } from "../core/format.js";
import { raw } from "../core/library.js";
import { normList } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState } from "../core/state.js";
import { toolFailure } from "./library-manager.js";
import { removeList, saveList } from "../services/writes.js";

function smartLists() {
  return appState.store.lists.filter((l) => l.rule).map(normList);
}

function smartRows(rule, index = smartIndex(raw())) {
  return smartTitles(rule, index);
}

const icons = {
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  film: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="m3 7 16-4 1 4M3 11h18M8 6l4 5M15 4l4 5"/>',
  tv: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M8 22h8M8 2l4 4 4-4"/>',
  tag: '<path d="M3 4h8l10 10-7 7L3 11z"/><circle cx="7.5" cy="8.5" r="1"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  filter: '<path d="M4 5h16l-6.5 7.5v6l-3 1.5v-7.5z"/>',
  pin: '<path d="m9 3 9 9-3 1-2 5-3-3-6 6 6-6-3-3 5-2z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
const icon = (name, cls = "") => '<svg class="i ' + cls + '" viewBox="0 0 24 24" aria-hidden="true">' + icons[name] + '</svg>';

function smartCard(l, rows) {
  const covers = listArtwork(rows), summary = ruleSummary(l.rule), kind = ruleIcon(l.rule);
  const artwork = covers.map((a) =>
    '<span class="smart-cover' + (a.backdrop ? " backdrop" : "") + '"><img alt="" loading="lazy" decoding="async" src="' +
    IMG + (a.backdrop ? "w780" : "w342") + esc(a.path) + '"></span>'
  ).join("");
  return '<article class="card smart-card"><button type="button" class="cmain" data-smart="' + esc(l.id) + '">' +
    '<span class="cimg smart-art' + (covers.length === 1 && !covers[0].backdrop ? " single-poster" : "") + '">' +
    '<span class="smart-art-fallback" aria-hidden="true">' + icon(kind) + '</span>' + artwork +
    (l.pinned ? '<span class="smart-pin" title="Pinned" aria-label="Pinned">' + icon("pin") + '</span>' : "") + '</span>' +
    '<span class="smart-body"><span class="smart-title">' + icon(kind, "smart-icon " + kind) + '<span class="title">' +
    esc(l.name) + '</span></span><span class="smart-rules" title="' + esc(summary) + '">' + esc(summary) +
    '</span><span class="smart-count">' + rows.length + (rows.length === 1 ? " title" : " titles") +
    '</span></span></button>' + smartQaBtn(l) + '</article>';
}

function smartShelf(rows, createTile = false) {
  const grid = $("#smart-grid");
  if (!rows.length) {
    grid.innerHTML = '<div class="smart-empty">' + icon("filter") +
      '<div><strong>No Smart Lists yet</strong><p>Save a set of rules to create a list that updates as you watch.</p></div>' +
      '<button type="button" class="btn" data-act="smart-add">Create Smart List</button></div>';
    return;
  }
  grid.innerHTML = rows.map(({ l, matches }) => smartCard(l, matches)).join("") +
    (createTile ? '<button type="button" class="smart-create" data-act="smart-add">' +
      icon("plus") + '<strong>Create Smart List</strong></button>' : "");
}

function smartEdit(l) {
  const data = raw(),
    r = l?.rule || {},
    values = (k) =>
      [...new Set(data.flatMap((e) => e[k]).concat(r[k === "tags" ? "tag" : "genre"] || []))].sort();
  const fields = {
    source: [
      "Collection",
      [
        ["", "Both"],
        ["diary", "Diary"],
        ["watch", "Watchlist"],
      ],
    ],
    kind: [
      "Type",
      [
        ["", "Any type"],
        ["film", "Film"],
        ["tv", "TV"],
      ],
    ],
    genre: ["Genre", [["", "Any genre"], ...values("genres")]],
    tag: ["Tag", [["", "Any tag"], ...values("tags")]],
    rating: ["Minimum rating", [["", "Any rating"], 3, 3.5, 4, 4.5, 5]],
    length: ["Maximum minutes", [["", "Any runtime"], 90, 120, 150, 180]],
    year: [
      "Release year",
      [["", "Any year"], ...[...new Set(data.map((e) => e.year).concat(Number(r.year) || 0).filter(Boolean))].sort().reverse()],
    ],
    fav: [
      "Favourites",
      [
        ["", "All titles"],
        ["yes", "Favourites only"],
      ],
    ],
  };
  popup(
    l ? "Edit Smart List" : "New Smart List",
    '<div class="f"><label for="smart-name">Name</label><input type="text" id="smart-name" maxlength="80" value="' +
      esc(l?.name || "") +
      '"></div><div class="two">' +
      Object.entries(fields)
        .map(
          ([k, [name, choices]]) =>
            "<label>" + name + '<select id="rule-' + k + '">' + opts(choices) + "</select></label>",
        )
        .join("") +
      '</div><p id="matches"></p><div class="pair-head"><button id="smart-save" class="btn pri">Save list</button>' +
      (l ? '<button class="btn dng" id="smart-delete">Delete list</button>' : "") +
      "</div>",
  );
  const rule = () => Object.fromEntries(Object.keys(fields).map((k) => [k, $("#rule-" + k).value]));
  function count() {
    const n = smartRows(rule()).length;
    $("#matches").textContent = n + (n === 1 ? " title matches" : " titles match") + " all rules. Updates automatically.";
  }
  for (const k in fields) {
    const node = $("#rule-" + k);
    node.value = r[k] || "";
    node.onchange = count;
  }
  count();
  const safe = () => !l || smartLists().some((x) => x.id === l.id && x.u === l.u);
  $("#smart-save").onclick = () => {
    const name = cleanName($("#smart-name").value);
    if (!name) return $("#smart-name").focus();
    if (!safe()) return toolFailure();
    if (saveList({ ...l, id: l?.id || uid(), name, rule: rule(), items: [] })) {
      if (!l) revealListType("smart");
      tool.close();
      render();
    }
  };
  if (l)
    $("#smart-delete").onclick = () => {
      if (!safe()) return toolFailure();
      if (confirm("Delete this Smart List? Your titles will stay in the library.") && removeList(l.id)) {
        tool.close();
        render();
      }
    };
}

export { smartEdit, smartLists, smartRows, smartShelf };
