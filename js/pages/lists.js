import { reflow } from "../core/reflow.js";
import { popup, tool } from "../components/dialog.js";
import { closeQM, qm } from "../components/quick-actions.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { today, uid } from "../core/format.js";
import { all, keyer, raw, uniq, wlAll } from "../core/library.js";
import { normItem, rawLists } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState, ui, viewState } from "../core/state.js";
import { newList, openList } from "../features/list-editor.js";
import { smartEdit, smartLists, smartRows, smartShelf } from "../features/smart-lists.js";
import { compareLists, matchesSearch, smartIndex } from "../core/smart-list-model.js";
import { editSmartDetail, renderSmartDetail } from "./smart-list-detail.js";
import { saveList } from "../services/writes.js";

function listStats(l) {
  const diary = all(),
    kf = keyer(diary.concat(l.items)),
    reps = new Map(uniq(diary).map((r) => [kf(r), r]));
  return { kf: kf, reps: reps, watched: l.items.filter((i) => reps.has(kf(i))).length };
}

function listPct(l, S) {
  return l.items.length ? Math.round((S.watched / l.items.length) * 100) : 0;
}

function quickSources() {
  const d = uniq(all()),
    yr = today().slice(0, 4),
    byR = (a, b) => b.rating - a.rating || b.last.localeCompare(a.last),
    pick = (a) => a.slice(0, 500).map((e) => normItem(e));
  return [
    { k: "fav", name: "Favourites", items: pick(d.filter((e) => e.fav).sort(byR)) },
    { k: "top", name: "Rated 4½★ and up", items: pick(d.filter((e) => e.rating >= 4.5).sort(byR)) },
    {
      k: "year",
      name: "Best of " + yr,
      items: pick(d.filter((e) => e.last.startsWith(yr) && e.rating >= 4).sort(byR)),
    },
    { k: "wl", name: "To watch", items: pick(wlAll().sort((a, b) => b.added - a.added)) },
  ].filter((x) => x.items.length);
}

function quickList(k) {
  const sc = quickSources().find((x) => x.k === k);
  if (!sc) return;
  const ex = rawLists().find((l) => l.name.toLowerCase() === sc.name.toLowerCase());
  if (ex) return openList(ex.id);
  const l = { id: "l" + uid().slice(1), name: sc.name, desc: "", ranked: false, items: sc.items };
  if (!saveList(l)) return;
  revealListType("custom");
  render();
  toast(
    "Created “" +
      sc.name +
      "” with " +
      sc.items.length +
      (sc.items.length === 1 ? " title." : " titles."),
  );
  openList(l.id);
}

function revealListType(type) {
  if (ui.view !== "lists" || viewState.smartDetail) return;
  if (ui.ltab !== "all") ui.ltab = type;
  ui.lq = "";
  $("#lsq").value = "";
}

function createList() {
  if (viewState.smartDetail) return editSmartDetail();
  if (ui.ltab === "smart") return smartEdit();
  if (ui.ltab === "custom") return newList();
  popup("Create a list", `<div class="list-create-choices">
    <button type="button" id="create-custom" class="list-choice"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span><strong>Custom list</strong><small>Choose titles and track your progress.</small></span><span aria-hidden="true">›</span></button>
    <button type="button" id="create-smart" class="list-choice"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6.5 7.5v6l-3 1.5v-7.5z"/></svg><span><strong>Smart List</strong><small>Automatically collect titles that match your rules.</small></span><span aria-hidden="true">›</span></button>
  </div>`);
  $("#create-custom").onclick = () => { tool.close(); newList(); };
  $("#create-smart").onclick = () => smartEdit();
}

function selectListTab(tab) {
  if (!["all", "custom", "smart"].includes(tab) || tab === ui.ltab) return;
  ui.ltab = tab;
  renderLists(true);
}

function renderLists(switching = false) {
  if (viewState.smartDetail) {
    const l = smartLists().find((x) => x.id === viewState.smartDetail.id);
    if (l) return renderSmartDetail(l, switching);
    viewState.smartDetail = null;
  }
  $("#lists-overview").hidden = false;
  $("#smart-detail").hidden = true;
  $("#ptitle").textContent = "Lists";
  $("#ptitle").removeAttribute("title");
  $("#ptitle").removeAttribute("tabindex");
  $("#ptitle").closest(".pagehead").classList.remove("smart-pagehead", "smart-pagehead-long");
  $("#smart-titles").replaceChildren();
  if (switching === true) return drawBody();
  return reflow("smart-grid", () => reflow("llist", drawBody));
}

function drawBody() {
  if (qm?.smart) closeQM(false);
  const el = $("#llist"), ls = rawLists(), smart = smartLists(),
    q = ui.lq.trim().toLowerCase(), tab = ui.ltab, so = ui.lsort;
  for (const b of document.querySelectorAll("[data-list-tab]"))
    b.setAttribute("aria-pressed", String(b.dataset.listTab === tab));
  $("#fab").textContent = "+ Create";
  const count = tab === "smart" ? smart.length : tab === "custom" ? ls.length : smart.length + ls.length;
  $("#count").textContent = count + (tab === "smart" ? " smart" : tab === "custom" ? " custom" : "") +
    (count === 1 ? " list" : " lists");
  $("#ltools").hidden = !appState.store.lists.length && !ui.lq;
  $("#lsort").value = so;
  const includeCustom = tab !== "smart", includeSmart = tab !== "custom";
  const rows = includeCustom ? ls.filter((l) => !q ||
    (l.name + " " + l.desc + " " + l.items.map((x) => x.title).join(" ")).toLowerCase().includes(q)
  ).map((l) => {
    const S = listStats(l);
    return { l, S, size: l.items.length, progress: listPct(l, S) };
  }).sort((a, b) => compareLists(a, b, so)) : [];

  const index = smartIndex(includeSmart ? raw() : []);
  const smartRowsView = includeSmart ? smart.map((l) => {
    const matches = smartRows(l.rule, index);
    const size = matches.length, done = matches.filter((e) => e.seen).length;
    return { l, matches, size, progress: size ? Math.round(done / size * 100) : 0 };
  }).filter(({ l, matches }) => matchesSearch(l, matches, q))
    .sort((a, b) => compareLists(a, b, so)) : [];

  const showCustom = includeCustom && (!q || rows.length > 0);
  const showSmart = includeSmart && (!q || smartRowsView.length > 0);
  $("#smart").hidden = !showSmart;
  $("#custom-lists").hidden = !showCustom;
  const noResults = $("#lists-empty");
  noResults.hidden = showCustom || showSmart;
  noResults.innerHTML = noResults.hidden ? "" :
    '<div class="empty"><h2>No matching lists</h2><p>Try another list name, rule or title.</p><button type="button" class="btn" data-act="lists-clear">Clear search</button></div>';

  if (showSmart) smartShelf(smartRowsView, tab === "smart" && !q);
  else $("#smart-grid").replaceChildren();

  const qs = showCustom && !q ? quickSources().filter((x) => !ls.some((l) => l.name.toLowerCase() === x.name.toLowerCase())) : [];
  const qk = $("#lquick");
  qk.hidden = !qs.length;
  qk.innerHTML = qs.length
    ? "<span>Quick start</span>" +
      qs.map((x) => '<button type="button" class="chip" data-act="l-quick" data-k="' +
        esc(x.k) + '">' + esc(x.name) + " · " + x.items.length + "</button>").join("")
    : "";
  if (!showCustom) {
    el.replaceChildren();
    return;
  }
  if (!rows.length) {
    el.innerHTML =
      '<div class="smart-empty"><div><strong>No custom lists yet</strong><p>Handpick titles and track how many you’ve watched.</p></div><button type="button" class="btn" data-act="new-list">Create a list</button></div>';
    return;
  }
  el.innerHTML = rows
    .map((r) => {
      const l = r.l,
        S = r.S,
        pct = listPct(l, S),
        covers = l.items.filter((x) => x.po).slice(0, 3);
      return (
        '<div class="card"><button class="cmain" data-lid="' +
        esc(l.id) +
        '"><div class="cimg">' +
        covers
          .map(
            (x) =>
              '<span class="cover"><img alt="" loading="lazy" src="' + IMG + "w342" + x.po + '"></span>',
          )
          .join("") +
        '<span class="cdate"><b>' +
        l.items.length +
        "</b> " +
        (l.items.length === 1 ? "title" : "titles") +
        '</span></div><div class="cbody"><div class="t"><span class="title">' +
        esc(l.name) +
        "</span></div>" +
        (l.desc ? '<p class="rev">' + esc(l.desc) + "</p>" : "") +
        '<div class="bar" style="margin-top:10px"><i style="width:' +
        pct +
        '%"></i></div><p class="hint" style="margin:6px 0 0">' +
        S.watched +
        " of " +
        l.items.length +
        " watched · " +
        pct +
        "%</p></div></button></div>"
      );
    })
    .join("");
}

export { createList, listPct, listStats, quickList, renderLists, revealListType, selectListTab };
