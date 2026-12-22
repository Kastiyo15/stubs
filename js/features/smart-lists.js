import { opts, popup, tool } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { cleanName, uid } from "../core/format.js";
import { raw } from "../core/library.js";
import { normList } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState, ui } from "../core/state.js";
import { toolFailure } from "./library-manager.js";
import { removeList, saveList } from "../services/writes.js";

function smartLists() {
  return appState.store.lists.filter((l) => l.rule).map(normList);
}

function smartRows(rule) {
  return raw()
    .filter(
      (e) =>
        (!rule.source || (rule.source === "watch") === e.wl) &&
        (!rule.kind || e.kind === rule.kind) &&
        (!rule.genre || e.genres.includes(rule.genre)) &&
        (!rule.tag || e.tags.includes(rule.tag)) &&
        (!rule.rating || e.rating >= +rule.rating) &&
        (!rule.length || (e.runtime > 0 && e.runtime <= +rule.length)) &&
        (!rule.fav || e.fav) &&
        (!rule.year || e.year === +rule.year),
    )
    .sort((a, b) => b.watched.localeCompare(a.watched));
}

function smartShelf() {
  const q = ui.lq.toLowerCase();
  $("#smart").innerHTML =
    '<div class="pair-head"><h2>Smart Lists</h2><button class="btn sm" id="smart-add">+ Smart List</button></div><div class="frow">' +
    smartLists()
      .map((l) => {
        const rows = smartRows(l.rule);
        return q &&
          !l.name.toLowerCase().includes(q) &&
          !rows.some((e) => e.title.toLowerCase().includes(q))
          ? ""
          : '<button class="chip" data-smart="' +
              esc(l.id) +
              '">' +
              esc(l.name) +
              " · " +
              rows.length +
              "</button>";
      })
      .join("") +
    "</div>";
  $("#smart-add").onclick = () => smartEdit();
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
      [["", "Any year"], ...[...new Set(data.map((e) => e.year).filter(Boolean))].sort().reverse()],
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
    $("#matches").textContent =
      smartRows(rule()).length + " entries match all rules. Updates automatically.";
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
    if (saveList({ id: l?.id || uid(), name, rule: rule(), items: [] })) {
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
