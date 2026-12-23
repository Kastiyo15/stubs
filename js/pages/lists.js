import { reflow } from "../core/reflow.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { today, uid } from "../core/format.js";
import { all, keyer, uniq, wlAll } from "../core/library.js";
import { normItem, rawLists } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState, ui } from "../core/state.js";
import { openList } from "../features/list-editor.js";
import { smartLists, smartShelf } from "../features/smart-lists.js";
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

function renderLists(switching = false) {
  if (switching === true) return drawBody();
  return reflow("llist", drawBody);
}

function drawBody() {
  smartShelf();
  const el = $("#llist"),
    ls = rawLists(),
    qs = quickSources().filter((x) => !ls.some((l) => l.name.toLowerCase() === x.name.toLowerCase()));
  $("#ltools").hidden = !appState.store.lists.length;
  $("#lsort").value = ui.lsort;
  const qk = $("#lquick");
  qk.hidden = !qs.length;
  qk.innerHTML = qs.length
    ? "<span>Quick start</span>" +
      qs
        .map(
          (x) =>
            '<button type="button" class="chip" data-act="l-quick" data-k="' +
            x.k +
            '">' +
            esc(x.name) +
            " · " +
            x.items.length +
            "</button>",
        )
        .join("")
    : "";
  if (!ls.length && smartLists().length) {
    el.innerHTML = "";
    return;
  }
  if (!ls.length) {
    el.innerHTML =
      '<div class="empty"><h2>No lists yet</h2><p>Make a list of favourites, a marathon, or a director’s films, and track how many you’ve watched.</p><button class="btn pri" data-act="new-list">Create a list</button></div>';
    return;
  }
  let rows = ls.map((l) => ({ l: l, S: listStats(l) }));
  const q = ui.lq.trim().toLowerCase();
  if (q)
    rows = rows.filter((r) =>
      (r.l.name + " " + r.l.desc + " " + r.l.items.map((x) => x.title).join(" "))
        .toLowerCase()
        .includes(q),
    );
  const so = ui.lsort;
  rows.sort(
    so === "name"
      ? (a, b) => a.l.name.localeCompare(b.l.name)
      : so === "size"
        ? (a, b) => b.l.items.length - a.l.items.length || b.l.u - a.l.u
        : so === "progress"
          ? (a, b) => listPct(b.l, b.S) - listPct(a.l, a.S) || b.l.u - a.l.u
          : (a, b) => b.l.u - a.l.u,
  );
  if (!rows.length) {
    el.innerHTML =
      '<div class="empty"><h2>No matches</h2><p>No list or title matches that search.</p></div>';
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

export { listPct, listStats, quickList, renderLists };
