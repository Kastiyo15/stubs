import { reflow } from "../core/reflow.js";
import { popup, tool } from "../components/dialog.js";
import { stars } from "../components/ratings.js";
import { closeSheet, sBody, showNotice, showSheet } from "../components/sheets.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { cleanName, uid } from "../core/format.js";
import { keyer, norm, raw } from "../core/library.js";
import { normItem, normList, rawLists } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState, editor, viewState } from "../core/state.js";
import { drawAddResults, listPick, loadSrc, pasteAdd } from "./list-search.js";
import { openSheet } from "./review-editor.js";
import { listStats, revealListType } from "../pages/lists.js";
import { observeScores, tileScore } from "../services/scores.js";
import { removeList, saveList } from "../services/writes.js";

function addToList(id, item) {
  const l = rawLists().find((x) => x.id === id);
  if (!l) return "none";
  const kf = keyer(raw().concat(l.items, [item]));
  if (l.items.some((x) => kf(x) === kf(item))) return "dup";
  if (l.items.length >= 500) return "full";
  l.items.push(normItem(item));
  return saveList(l) ? "added" : "failed";
}

function newList(item) {
  // Like Smart Lists, creation is a draft in the shared modal. Nothing is
  // persisted until Create is pressed, including quick actions from a title.
  const selected = item ? [normItem(item)] : [];
  const pool = raw(), key = keyer(pool.concat(selected)), library = new Map();
  for (const e of pool) {
    const k = key(e);
    if (!library.has(k) || (!library.get(k).po && e.po)) library.set(k, normItem(e));
  }
  popup("New Custom List",
    '<form class="smart-builder custom-create-builder">' +
    '<div class="f"><label for="custom-name">Name</label><input id="custom-name" type="text" required maxlength="80" placeholder="e.g. Weekend watchlist"></div>' +
    '<div class="f"><label for="custom-desc">Description</label><textarea id="custom-desc" rows="2" maxlength="500" placeholder="Optional"></textarea></div>' +
    '<label class="custom-create-rank"><input type="checkbox" id="custom-ranked"> Ranked list</label>' +
    '<section class="custom-create-titles" aria-labelledby="custom-titles-heading">' +
    '<div class="smart-builder-heading"><h3 id="custom-titles-heading">Titles</h3><span id="custom-selected-count" role="status"></span></div>' +
    '<div id="custom-selected-items"></div>' +
    '<input type="search" id="custom-title-search" aria-label="Search your library" autocomplete="off" placeholder="Search diary or watchlist">' +
    '<div id="custom-title-results"></div><p class="hint custom-add-hint">Add more titles anytime through Edit list.</p></section>' +
    '<div class="smart-builder-actions"><button type="submit" class="btn pri" id="custom-save">Create Custom List</button></div></form>'
  );
  const form = $(".custom-create-builder"), search = $("#custom-title-search");
  const picks = $("#custom-selected-items"), results = $("#custom-title-results");
  const row = (e, action, i, label) => '<button type="button" class="tool-row custom-pick" data-custom-' + action + '="' + i + '"' +
    ' aria-label="' + esc(label + " " + e.title) + '">' +
    (e.po ? '<img class="tiny" alt="" loading="lazy" src="' + IMG + "w92" + esc(e.po) + '">' : '<span class="tiny custom-pick-placeholder" aria-hidden="true">▤</span>') +
    '<span><b>' + esc(e.title) + '</b><small>' + esc([e.year || "", e.kind === "tv" ? "TV" : "Film"].filter(Boolean).join(" · ")) +
    '</small></span><span class="custom-pick-action">' + label + '</span></button>';
  let matches = [];
  function drawSearch() {
    const q = search.value.trim().toLowerCase(), have = new Set(selected.map(key));
    matches = q ? [...library.values()].filter((e) => e.title.toLowerCase().includes(q) && !have.has(key(e))).slice(0, 8) : [];
    results.innerHTML = selected.length >= 500 ? '<p class="hint">A list can hold up to 500 titles.</p>' :
      matches.length ? matches.map((e, i) => row(e, "add", i, "Add")).join("") :
      q ? '<p class="hint">No more matching titles in your library.</p>' : "";
  }
  function drawSelected() {
    $("#custom-selected-count").textContent = selected.length + (selected.length === 1 ? " title" : " titles") + " selected";
    picks.innerHTML = selected.map((e, i) => row(e, "remove", i, "Remove")).join("");
    drawSearch();
  }
  search.oninput = drawSearch;
  results.onclick = (event) => {
    const button = event.target.closest("[data-custom-add]");
    const e = button && matches[+button.dataset.customAdd];
    if (!e || selected.length >= 500 || selected.some((x) => key(x) === key(e))) return;
    selected.push(e);
    drawSelected();
    search.focus({ preventScroll: true });
  };
  picks.onclick = (event) => {
    const button = event.target.closest("[data-custom-remove]");
    if (!button || !selected[+button.dataset.customRemove]) return;
    selected.splice(+button.dataset.customRemove, 1);
    drawSelected();
    search.focus({ preventScroll: true });
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    const name = cleanName($("#custom-name").value);
    if (!name) return $("#custom-name").focus();
    const l = normList({ id: "l" + uid().slice(1), name, desc: $("#custom-desc").value,
      ranked: $("#custom-ranked").checked, items: selected });
    if (!saveList(l)) return;
    revealListType("custom");
    tool.close();
    render();
    toast("Created “" + l.name + "”.");
  };
  // Enter while searching should not accidentally submit the creation form.
  search.onkeydown = (event) => { if (event.key === "Enter") event.preventDefault(); };
  drawSelected();
}

const LSRC = [
  ["wl", "From watchlist"],
  ["diary", "Recently watched"],
  ["fav", "Favourites"],
  ["sug", "Suggestions"],
  ["paste", "Paste titles"],
];

function listRow(l, i, S, mv) {
  const it = l.items[i],
    rep = S.reps.get(S.kf(it)),
    n = l.items.length;
  return (
    '<div class="li" data-k="' +
    esc(it.kind + "|" + it.title + "|" + it.year) +
    '">' +
    (l.ranked ? '<span class="rk">' + (i + 1) + "</span>" : "") +
    (it.po
      ? '<img alt="" loading="lazy" src="' + IMG + "w92" + it.po + '">'
      : '<span class="nopost"></span>') +
    '<div class="lt"><b>' +
    esc(it.title) +
    "</b><small>" +
    (it.year ? it.year + " · " : "") +
    (it.kind === "tv" ? "TV" : "Film") +
    (rep ? " · ✓ " + (rep.rating ? stars(rep.rating) : "watched") : "") +
    "</small>" +
    tileScore(it.tmdb ? it : rep || it) +
    "</div>" +
    '<div class="lb">' +
    (rep
      ? '<button type="button" class="btn sm" data-detail="' + esc(rep.id) + '">View</button>'
      : '<button type="button" class="btn sm" data-act="l-log" data-i="' +
        i +
        '">Log it</button>') +
    (mv
      ? '<button type="button" class="btn sm" data-act="l-up" data-i="' +
        i +
        '" aria-label="Move up"' +
        (i ? "" : " disabled") +
        '>↑</button><button type="button" class="btn sm" data-act="l-down" data-i="' +
        i +
        '" aria-label="Move down"' +
        (i < n - 1 ? "" : " disabled") +
        ">↓</button>"
      : "") +
    '<button type="button" class="btn sm dng" data-act="l-rm" data-i="' +
    i +
    '" aria-label="Remove from list">✕</button></div></div>'
  );
}

function lfilterItems(l, S) {
  let rows = l.items.map((it, i) => ({ it: it, i: i, rep: S.reps.get(S.kf(it)) }));
  const f = viewState.list.filt,
    so = viewState.list.sort;
  if (f === "film" || f === "tv") rows = rows.filter((r) => r.it.kind === f);
  else if (f === "todo") rows = rows.filter((r) => !r.rep);
  else if (f === "done") rows = rows.filter((r) => r.rep);
  if (so === "title") rows.sort((a, b) => a.it.title.localeCompare(b.it.title));
  else if (so === "year")
    rows.sort((a, b) => b.it.year - a.it.year || a.it.title.localeCompare(b.it.title));
  else if (so === "rating")
    rows.sort(
      (a, b) =>
        ((b.rep && b.rep.rating) || 0) - ((a.rep && a.rep.rating) || 0) ||
        a.it.title.localeCompare(b.it.title),
    );
  return rows;
}

function listHas(c) {
  const l = rawLists().find((x) => x.id === (viewState.list && viewState.list.id));
  if (!l) return false;
  const kf = keyer(raw().concat(l.items, [c]));
  return l.items.some((x) => kf(x) === kf(c));
}

function paintListBody() {
  return reflow("l-items", drawBody);
}

function drawBody() {
  if (!viewState.list) return;
  const l = rawLists().find((x) => x.id === viewState.list.id);
  if (!l) return;
  const S = listStats(l), n = l.items.length;
  const p = $("#l-prog");
  if (p) p.innerHTML = n ? '<p class="dmeta">' + S.watched + " of " + n + " watched</p>" : "";
  const fb = $("#l-fbar");
  if (fb) {
    fb.hidden = n < 4;
    fb.querySelectorAll("[data-lfilt]").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.lfilt === viewState.list.filt)),
    );
    const so = $("#l-sort");
    if (so) so.value = viewState.list.sort;
  }
  const box = $("#l-items");
  if (box) {
    const rows = lfilterItems(l, S),
      mv = viewState.list.filt === "all" && viewState.list.sort === "manual";
    box.innerHTML = !n
      ? '<p class="hint">No titles yet. Search above, or add from your watchlist or diary.</p>'
      : !rows.length
        ? '<p class="hint">Nothing matches this filter.</p>'
        : rows.map((r) => listRow(l, r.i, S, mv)).join("") +
          (rows.length < n ? '<p class="hint">Showing ' + rows.length + " of " + n + ".</p>" : "");
  }
  drawAddResults("");
  observeScores();
}

function paintAddArea(msg) {
  if (!viewState.list) return;
  document
    .querySelectorAll("#l-src [data-s]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.s === viewState.list.src)));
  const pa = $("#l-paste");
  if (pa) pa.hidden = viewState.list.src !== "paste";
  drawAddResults(msg || "");
}

function openList(id, opts) {
  if (editor.sheetKind === "list" && viewState.list?.id === id)
    return reflow("l-items", () => drawList(id, opts));
  return drawList(id, opts);
}

function drawList(id, opts) {
  opts = opts || {};
  const l = rawLists().find((x) => x.id === id);
  if (!l) return;
  if (!editor.sheetKind) editor.lastFocus = document.activeElement;
  const same = editor.sheetKind === "list" && viewState.list && viewState.list.id === id,
    old = same ? viewState.list : null,
    keep = same ? sBody().scrollTop : 0;
  if (same) {
    const qi = $("#l-q");
    if (qi) viewState.listQuery = qi.value;
  } else {
    viewState.lres = [];
    viewState.listQuery = "";
  }
  viewState.list = {
    id: id,
    src: old ? old.src : "",
    filt: old ? old.filt : "all",
    sort: old ? old.sort : "manual",
  };
  editor.sheetKind = "list";
  const pasteKeep = same && $("#l-paste-t") ? $("#l-paste-t").value : "";
  const h =
    '<h2><span id="sh-title">Edit list</span><button class="x" data-act="close" aria-label="Close">×</button></h2><div id="notice"></div>' +
    '<div class="f"><label for="l-name">Name</label><input type="text" id="l-name" data-lf="name" maxlength="80" value="' +
    esc(l.name) +
    '"></div>' +
    '<div class="f"><label for="l-desc">Description</label><textarea id="l-desc" data-lf="desc" rows="2" maxlength="500" placeholder="Optional">' +
    esc(l.desc) +
    "</textarea></div>" +
    '<div class="f"><div class="toggles"><button type="button" class="tg" data-act="l-rank" aria-pressed="' +
    l.ranked +
    '">Ranked list</button></div></div>' +
    '<div id="l-prog"></div>' +
    '<div class="f ladd"><label for="l-q">Add titles</label><input type="text" id="l-q" autocomplete="off" enterkeyhint="search" placeholder="Search titles, then press Enter" value="' +
    esc(viewState.listQuery) +
    '">' +
    '<div class="chips lsrc" id="l-src" role="group" aria-label="Quick add from">' +
    LSRC.map(
      (x) =>
        '<button type="button" class="c" data-act="l-src" data-s="' +
        x[0] +
        '" aria-pressed="false">' +
        x[1] +
        "</button>",
    ).join("") +
    "</div>" +
    '<div id="l-paste" hidden><textarea id="l-paste-t" rows="5" placeholder="One title per line. Add a year to be exact:&#10;Heat (1995)&#10;Severance">' +
    esc(pasteKeep) +
    '</textarea><div class="eprow"><button type="button" class="btn pri sm" data-act="l-paste-go">Find and add</button><span class="hint" style="margin:0">Checks your own titles first, then TMDB.</span></div></div>' +
    '<div id="l-res" class="rows"></div></div>' +
    '<div class="lfbar" id="l-fbar" hidden><div class="chips" style="margin:0"><button type="button" class="c" data-lfilt="all" aria-pressed="true">All</button><button type="button" class="c" data-lfilt="film" aria-pressed="false">Films</button><button type="button" class="c" data-lfilt="tv" aria-pressed="false">TV</button><button type="button" class="c" data-lfilt="todo" aria-pressed="false">Unwatched</button><button type="button" class="c" data-lfilt="done" aria-pressed="false">Watched</button></div><select id="l-sort" aria-label="Sort this list"><option value="manual">Your order</option><option value="title">Title A–Z</option><option value="year">Newest first</option><option value="rating">My rating</option></select></div>' +
    '<div class="f" id="l-items"></div>' +
    '<div class="actions"><button class="btn dng" data-act="l-del" id="l-del" type="button">Delete list</button><div class="grp"><button type="button" class="btn pri" data-act="close">Done</button></div></div>';
  $("#sheet").innerHTML = h;
  paintListBody();
  paintAddArea();
  showSheet(opts.focusName ? "#l-name" : null);
  if (keep) sBody().scrollTop = keep;
  if (opts.focusName)
    setTimeout(() => {
      const n = $("#l-name");
      if (n) n.select();
    }, 40);
}

function flushList() {
  const n = $("#l-name"),
    d = $("#l-desc");
  if (!viewState.list || !n || !d) return;
  const l = rawLists().find((x) => x.id === viewState.list.id);
  if (!l) return;
  if (n.value === l.name && d.value.trim() === l.desc) return;
  l.name = n.value;
  l.desc = d.value;
  saveList(normList(l));
}

function handleList(t, a) {
  if (viewState.list) {
    const l = rawLists().find((x) => x.id === viewState.list.id);
    if (l) {
      const i = +t.dataset.i;
      if (t.dataset.lfilt) {
        viewState.list.filt = t.dataset.lfilt;
        return paintListBody();
      }
      if (a === "l-src") return loadSrc(t.dataset.s);
      if (a === "l-addall") {
        let n = 0;
        for (const c of viewState.lres.slice()) {
          if (listHas(c)) continue;
          const r = addToList(l.id, c);
          if (r === "failed") break;
          if (r === "full") {
            toast("A list can hold up to 500 titles.");
            break;
          }
          if (r === "added") n++;
        }
        paintListBody();
        return toast("Added " + n + (n === 1 ? " title." : " titles."));
      }
      if (a === "l-paste-go") return pasteAdd();
      if (a === "l-rank") {
        l.ranked = !l.ranked;
        if (!saveList(l)) return;
        return openList(l.id);
      }
      if (a === "l-up" && i > 0) {
        const x = l.items.splice(i, 1)[0];
        l.items.splice(i - 1, 0, x);
        if (!saveList(l)) return;
        return openList(l.id);
      }
      if (a === "l-down" && i < l.items.length - 1) {
        const x = l.items.splice(i, 1)[0];
        l.items.splice(i + 1, 0, x);
        if (!saveList(l)) return;
        return openList(l.id);
      }
      if (a === "l-rm") {
        const go = () => {
          if (viewState.list?.id !== l.id || rawLists().find((x) => x.id === l.id)?.u !== l.u)
            return;
          const original = structuredClone(l);
          l.items.splice(i, 1);
          if (!saveList(l)) return;
          const version = appState.store.lists.find((x) => x.id === l.id).u;
          openList(l.id);
          showNotice(
            '<p>Removed from list.</p><button class="btn sm" id="restore-item">Undo</button>',
          );
          $("#restore-item").onclick = () => {
            if (appState.store.lists.find((x) => x.id === l.id)?.u !== version)
              return showNotice("<p>The list changed. Undo cancelled.</p>");
            if (saveList(original)) openList(l.id);
          };
        };
        return go();
      }
      if (a === "l-pick") return listPick(i);
      if (a === "l-log") {
        const it = l.items[i];
        if (!it) return;
        const obj = norm({
          id: uid(),
          title: it.title,
          kind: it.kind,
          year: it.year,
          tmdb: it.tmdb,
          po: it.po,
          wl: true,
        });
        editor.lastFocus = null;
        closeSheet();
        return openSheet(null, { fromWl: obj });
      }
      if (a === "l-del") {
        const n = l.items.length;
        showNotice(
          "<p>Delete <b>" +
            esc(l.name) +
            "</b>" +
            (n ? " and its " + n + (n === 1 ? " title" : " titles") : "") +
            "?</p>" +
            '<div class="nbtns"><button class="btn sm" data-act="keep" type="button">Cancel</button><button class="btn sm dng" data-act="l-del-yes" type="button">Delete list</button></div>',
        );
        setTimeout(() => {
          const b = document.querySelector('#notice [data-act="keep"]');
          if (b) b.focus({ preventScroll: true });
        }, 0);
        return;
      }
      if (a === "l-del-yes") {
        if (!removeList(l.id)) return;
        closeSheet();
        return toast("List deleted.");
      }
    }
  }
  return false;
}

export {
  addToList,
  flushList,
  handleList,
  listHas,
  newList,
  openList,
  paintAddArea,
  paintListBody,
};
