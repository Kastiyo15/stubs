// "Up next": the part of the watchlist that has an order.
import { plural } from "../core/format.js";
import { CANCEL, popup, thumb, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { entryById, raw, wlAll } from "../core/library.js";
import { render } from "../core/navigation.js";
import { makeSearch } from "./search.js";
import { lastPlace, PRIORITIES, queueOf, reorderQueue } from "../core/viewing-context.js";
import { saveEntry, transaction } from "../services/writes.js";

const length = (m) => (m >= 60 ? Math.floor(m / 60) + "h" + (m % 60 ? " " + (m % 60) + "m" : "") : m + "m");
const about = (e) => (e.kind === "tv" ? "TV" + (e.ns ? " · " + plural(e.ns, "season") : "") : "Film" + (e.runtime ? " · " + length(e.runtime) : ""));

export function paintUpNext(rows) {
  const el = $("#upnext"), queue = queueOf(rows);
  if (!rows.length) { el.innerHTML = ""; return queue; }
  if (!queue.length) {
    el.innerHTML = '<button type="button" class="upnext-start" data-upnext="order"><span class="upnext-ic" aria-hidden="true"><svg class="i" viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11M4 5v2M4 11v2M4 17v2"/></svg></span><span class="upnext-copy"><b>Up next</b><small>Choose what to watch first</small></span></button>';
    return queue;
  }
  const at = el.querySelector(".upnext-row")?.scrollLeft || 0, films = queue.reduce((n, e) => n + (e.kind === "film" ? e.runtime : 0), 0);
  el.innerHTML = '<div class="upnext-head"><h2>Up next</h2><small>' + queue.length + (queue.length > 1 ? " titles" : " title") + (films ? " · " + length(films) + (queue.every((e) => e.kind === "film") ? "" : " of films") : "") + '</small><button type="button" class="part-link" data-upnext="order">Change order</button></div>' +
    '<ol class="upnext-row">' + queue.map((e, i) => '<li class="panel"><button type="button" class="upnext-main" data-detail="' + esc(e.id) + '"><span class="upnext-art"' + (e.bd || e.po ? " style=\"--img:url('" + IMG + (e.bd ? "w300" + e.bd : "w342" + e.po) + "')\"" : "") + "><b>" + (i + 1) + '</b></span><span class="upnext-t">' + esc(e.title) + "</span><small>" + esc(about(e)) + '</small></button><button type="button" class="btn sm' + (i ? "" : " pri") + '" data-upnext="log" data-id="' + esc(e.id) + '" aria-label="' + esc("Log " + e.title) + '">Log</button></li>').join("") + "</ol>";
  if (at) el.querySelector(".upnext-row")?.scrollTo({ left: at, behavior: "instant" });
  return queue;
}

export function toggleUpNext(id) {
  const rows = raw(), e = rows.find((x) => x.id === id && x.wl);
  if (!e) return;
  const { upnext, ...rest } = e;
  if (!saveEntry(upnext ? rest : { ...rest, upnext: lastPlace(rows) })) return;
  render();
  toast(upnext ? "Removed from Up next." : "Added to Up next.");
}
export function setPriority(id, value) {
  const e = entryById(id, true);
  if (!e) return;
  const { prio, ...rest } = e;
  if (!saveEntry(value === "normal" ? rest : { ...rest, prio: value })) return;
  render();
  toast(PRIORITIES[value] + " priority.");
}

export function openOrder() {
  let ids = queueOf(raw()).map((e) => e.id);
  const from = new Set(ids);
  popup("Up next", '<ol class="order-list" id="order-list"></ol><div class="f"><label for="order-find">Add from your watchlist</label><input type="search" id="order-find" autocomplete="off" placeholder="Search your watchlist"></div><div id="order-found"></div><p class="note err" id="order-error" role="alert"></p><div class="act-row">' + CANCEL + '<button type="button" class="btn pri" id="order-save">Save order</button></div>');
  const box = tool.querySelector("#order-list"), find = tool.querySelector("#order-find"), found = tool.querySelector("#order-found");
  const move = (i, by, label, icon, off) => '<button type="button" class="btn sm" data-order-move="' + by + '" data-at="' + i + '" aria-label="' + label + '"' + (off ? " disabled" : "") + ">" + icon + "</button>";
  const draw = () => {
    const by = new Map(wlAll().map((e) => [e.id, e])), rows = ids.map((id) => by.get(id)).filter(Boolean);
    ids = rows.map((e) => e.id);
    box.innerHTML = rows.map((e, i) => '<li class="tool-row">' + thumb(e) + "<span>" + esc(e.title) + "<small>" + esc(about(e)) + "</small></span>" + move(i, -1, esc("Move " + e.title + " up"), "↑", !i) + move(i, 1, esc("Move " + e.title + " down"), "↓", i === rows.length - 1) + move(i, 0, esc("Remove " + e.title + " from Up next"), "×") + "</li>").join("") || '<li class="hint">Nothing in Up next yet.</li>';
    const text = find.value.trim().toLowerCase(), rank = (e) => (e.prio === "high" ? 0 : e.prio === "low" ? 2 : 1);
    const free = [...by.values()].filter((e) => !ids.includes(e.id)), hits = (text ? free.filter(makeSearch(text)) : free).sort((a, b) => rank(a) - rank(b) || b.added - a.added).slice(0, 6);
    found.innerHTML = hits.map((e) => '<button type="button" class="tool-row" data-order-add="' + esc(e.id) + '">' + thumb(e) + "<span>" + esc(e.title) + "<small>" + esc(about(e)) + '</small></span><b aria-hidden="true">+</b></button>').join("") || '<p class="hint">' + (text ? "No matches." : "Everything on your watchlist is already here.") + "</p>";
  };
  find.oninput = draw;
  box.onclick = (ev) => {
    const b = ev.target.closest("[data-order-move]");
    if (!b) return;
    const i = +b.dataset.at, by = +b.dataset.orderMove, [id] = ids.splice(i, 1);
    if (by) ids.splice(i + by, 0, id);
    draw();
    const next = box.querySelector('[data-at="' + (by ? i + by : Math.min(i, ids.length - 1)) + '"][data-order-move="' + by + '"]');
    (next && !next.disabled ? next : box.querySelector('[data-at="' + (by ? i + by : 0) + '"]:not([disabled])') || find).focus({ preventScroll: true });
  };
  found.onclick = (ev) => { const b = ev.target.closest("[data-order-add]"); if (b) { ids.push(b.dataset.orderAdd); find.value = ""; draw(); find.focus({ preventScroll: true }); } };
  tool.querySelector("#order-save").onclick = () => {
    // Anything queued elsewhere since this window opened goes to the end.
    const rows = raw(), listed = new Set(rows.filter((e) => e.wl).map((e) => e.id)), wanted = [...ids.filter((id) => listed.has(id)), ...queueOf(rows).map((e) => e.id).filter((id) => !from.has(id) && !ids.includes(id))];
    const changed = reorderQueue(rows, wanted);
    if (changed.length && !transaction(() => changed.forEach((e) => saveEntry(e, true)))) { tool.querySelector("#order-error").textContent = "Couldn’t save. This browser’s storage may be full."; return; }
    tool.close();
    render();
    toast("Up next saved.");
  };
  draw();
}
