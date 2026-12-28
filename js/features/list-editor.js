import { bindFranchiseOrder, orderControls, orderKey } from "../components/franchise-order.js";
import { candidateFromItem } from "../core/title-candidates.js";
import { suggestionInfo } from "./suggestion-details.js";
import { collectionItems, franchiseProgressFor, franchiseReleaseOrder, mergeFranchiseItems, moveFranchiseItem } from "../core/franchise-model.js";
import { collectionSnapshot } from "../services/collections.js";
import { tmdb } from "../services/tmdb.js";
import { locationFromResult } from "../core/title-location.js";
import { yearOf } from "../core/format.js";
import { openFranchiseDetail } from "../pages/smart-list-detail.js";
import { reflow } from "../core/reflow.js";
import { popup, tool } from "../components/dialog.js";
import { stars } from "../components/ratings.js";
import { toast } from "../components/toast.js";
import { STATUS } from "../core/validation.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { cleanName, uid } from "../core/format.js";
import { keyer, norm, raw } from "../core/library.js";
import { normItem, normList, handpickedLists } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState, editor, ui, viewState } from "../core/state.js";
import { drawAddResults, listPick, loadSrc, pasteAdd } from "./list-search.js";
import { openSheet } from "./review-editor.js";
import { openDetail } from "./title-details.js";
import { listStats, revealListType } from "../pages/lists.js";
import { observeScores, tileScore } from "../services/scores.js";
import { removeList, saveList } from "../services/writes.js";
import { canLookUp } from "../services/film-access.js";

function addToList(id, item) {
  const l = handpickedLists().find((x) => x.id === id);
  if (!l) return "none";
  if (l.franchise) {
    const result = mergeFranchiseItems(l, [item], raw());
    if (!result.added) return result.full ? "full" : "dup";
    return saveList(result.list) ? "added" : "failed";
  }
  const kf = keyer(raw().concat(l.items, [item]));
  if (l.items.some((x) => kf(x) === kf(item))) return "dup";
  if (l.items.length >= 500) return "full";
  l.items.push(normItem(item));
  return saveList(l) ? "added" : "failed";
}

function collectionPicker() {
  const collections = collectionSnapshot().collections.filter(c => c.parts?.length).sort((a,b) => a.name.localeCompare(b.name));
  return { collections, html: collections.length ? '<div class="franchise-collection-picker"><label for="franchise-source-collection">Add a whole collection</label><div class="frow"><select id="franchise-source-collection" aria-label="Choose a film collection">' +
    collections.map((c,i) => '<option value="' + i + '">' + esc(c.name) + ' (' + c.parts.length + ' films)</option>').join("") +
    '</select><button type="button" class="btn" id="franchise-add-collection">Add</button></div></div>' : "" };
}
function announceMerge(result) {
  toast("Added " + result.added + (result.added === 1 ? " title" : " titles") +
    (result.skipped ? " · " + result.skipped + " already included" : "") +
    (result.full ? " · 500-title limit reached" : "") + ".");
}
function bindCollectionPicker(picker, add) {
  const b = $("#franchise-add-collection");
  if (b) b.onclick = () => {
    const c = picker.collections[Number($("#franchise-source-collection").value)];
    if (c) add(collectionItems(c));
  };
}

function newList(item, { franchise = false, name = "" } = {}) {
  // Like Smart Lists, creation is a draft in the shared modal. Nothing is
  // persisted until Create is pressed, including quick actions from a title.
  const selected = item ? (Array.isArray(item) ? item : [item]).map(normItem) : [];
  const picker = franchise ? collectionPicker() : { html: "" };
  const pool = raw(), key = keyer(pool.concat(selected)), library = new Map();
  for (const e of pool) {
    const k = key(e);
    if (!library.has(k) || (!library.get(k).po && e.po)) library.set(k, normItem(e));
  }
  popup(franchise ? "New Franchise" : "New Custom List",
    '<form class="smart-builder custom-create-builder">' +
    '<div class="f"><label for="custom-name">Name</label><input id="custom-name" type="text" required maxlength="80" placeholder="' + (franchise ? "e.g. Marvel Cinematic Universe" : "e.g. Weekend watchlist") + '"></div>' +
    '<div class="f"><label for="custom-desc">Description</label><textarea id="custom-desc" rows="2" maxlength="500" placeholder="Optional"></textarea></div>' +
    (franchise ? '<p class="hint">Titles follow your chosen watch order. Films and TV shows can belong to multiple franchises.</p>' : '<label class="custom-create-rank"><input type="checkbox" id="custom-ranked"> Ranked list</label>') +
    '<section class="custom-create-titles" aria-labelledby="custom-titles-heading">' +
    '<div class="smart-builder-heading"><h3 id="custom-titles-heading">Titles</h3><span id="custom-selected-count" role="status"></span></div>' +
    (franchise ? '<p class="hint franchise-order-hint">Drag titles or enter a watch position to reorder.</p><button type="button" class="btn sm" id="draft-release-order">Use release order</button><div id="custom-selected-items" class="franchise-draft-order"></div>' : '<div id="custom-selected-items"></div>') +
    picker.html +
    '<input type="search" id="custom-title-search" aria-label="Search titles" autocomplete="off" placeholder="' + (franchise ? "Search library or TMDB" : "Search diary or watchlist") + '">' +
    '<div id="custom-title-results"></div><p class="hint custom-add-hint">' + (franchise ? "Edit the franchise anytime to change the watch order or add more titles." : "Add more titles anytime through Edit list.") + '</p></section>' +
    '<div class="smart-builder-actions"><button type="submit" class="btn pri" id="custom-save">' + (franchise ? "Create Franchise" : "Create Custom List") + '</button></div></form>'
  );
  const form = $(".custom-create-builder"), search = $("#custom-title-search");
  $("#custom-name").value = name.slice(0,80);
  const picks = $("#custom-selected-items"), results = $("#custom-title-results");
  const row = (e, action, i, label) => '<button type="button" class="tool-row custom-pick" data-custom-' + action + '="' + i + '"' +
    ' aria-label="' + esc(label + " " + e.title) + '">' +
    (e.po ? '<img class="tiny" alt="" loading="lazy" src="' + IMG + "w92" + esc(e.po) + '">' : '<span class="tiny custom-pick-placeholder" aria-hidden="true">▤</span>') +
    '<span><b>' + esc(e.title) + '</b><small>' + esc([e.year || "", e.kind === "tv" ? "TV" : "Film"].filter(Boolean).join(" · ")) +
    '</small></span><span class="custom-pick-action">' + label + '</span></button>';
  let matches = [], remote = [], remoteQuery = "", timer = 0, seq = 0, loading = false, searchError = "";
  function drawSearch() {
    const q = search.value.trim().toLowerCase(), candidates = [...library.values(), ...(q === remoteQuery ? remote : [])];
    const identify = franchise ? keyer(pool.concat(selected, candidates)) : key;
    const have = new Set(selected.map(identify));
    matches = q ? candidates.filter(e => {
      const k = identify(e);
      if (have.has(k) || !e.title.toLowerCase().includes(q) && !remote.includes(e)) return false;
      have.add(k); return true;
    }).slice(0, franchise ? 12 : 8) : [];
    results.innerHTML = selected.length >= 500 ? '<p class="hint">A list can hold up to 500 titles.</p>' :
      matches.length ? matches.map((e, i) => row(e, "add", i, "Add")).join("") :
      q ? '<p class="hint">' + (loading ? "Searching TMDB…" : searchError || (franchise && canLookUp() ? "No matching titles." : "No more matching titles in your library.")) + '</p>' : "";
  }
  function drawSelected() {
    $("#custom-selected-count").textContent = selected.length + (selected.length === 1 ? " title" : " titles") + " selected";
    picks.innerHTML = franchise ? selected.map((e,i)=>'<div class="li franchise-order-row" data-k="'+esc(orderKey(e))+'" data-fr-pos="'+i+'">'+orderControls(i,e.title,selected.length)+
      (e.po?'<img alt="" loading="lazy" src="'+IMG+'w92'+esc(e.po)+'">':'<span class="nopost"></span>')+
      '<div class="lt"><b>'+esc(e.title)+'</b><small>'+esc([e.year||"",e.kind==="tv"?"TV":"Film"].filter(Boolean).join(" · "))+'</small></div>'+
      '<button type="button" class="btn sm dng fr-draft-remove" data-custom-remove="'+i+'" aria-label="'+esc("Remove "+e.title)+'">✕</button></div>').join("") :
      selected.map((e, i) => row(e, "remove", i, "Remove")).join("");
    if(franchise) $("#draft-release-order").disabled=selected.length<2;
    drawSearch();
  }
  search.oninput = () => {
    clearTimeout(timer);
    const q = search.value.trim(), n = ++seq;
    remote = []; remoteQuery = q.toLowerCase(); searchError = "";
    loading = franchise && q.length >= 2 && canLookUp();
    drawSearch();
    if (!loading) return;
    timer = setTimeout(async () => {
      try {
        const response = await tmdb("/search/multi", { query: q, include_adult: "false" });
        if (n !== seq || !form.isConnected || !tool.open) return;
        remote = (response.results || []).filter(r => !r.adult && ["movie","tv"].includes(r.media_type)).slice(0,12).map(r => normItem({
          title: r.title || r.name, kind: r.media_type === "tv" ? "tv" : "film",
          tmdb: r.id, po: r.poster_path, year: yearOf(r), releaseDate: r.release_date || r.first_air_date, genre_ids:r.genre_ids, adult:r.adult,
          ...locationFromResult(r)
        })).filter(e => e.title);
      } catch { if (n === seq) searchError = "Couldn’t reach TMDB. Try again."; }
      finally {
        if (n === seq && form.isConnected && tool.open) { loading = false; drawSearch(); }
      }
    },350);
  };
  results.onclick = (event) => {
    const button = event.target.closest("[data-custom-add]");
    const e = button && matches[+button.dataset.customAdd];
    if (!e || selected.length >= 500) return;
    const identify = franchise ? keyer(pool.concat(selected,[e])) : key;
    if (selected.some(x => identify(x) === identify(e))) return;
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
  if (franchise) {
    const token=()=>JSON.stringify(selected);
    bindFranchiseOrder(picks,{token,move:(from,to,expected)=>{
      if(expected!==token()) return false;
      const next=moveFranchiseItem(selected,from,to);
      if(!next) return false;
      reflow("custom-selected-items",()=>{selected.splice(0,selected.length,...next);drawSelected();});
      return true;
    }});
    $("#draft-release-order").onclick=()=>reflow("custom-selected-items",()=>{
      selected.splice(0,selected.length,...franchiseReleaseOrder(selected));drawSelected();
    });
  }
  if (franchise) bindCollectionPicker(picker, items => {
    const result = mergeFranchiseItems({id:"draft",name:"Draft",franchise:true,items:selected}, items, pool);
    selected.splice(0, selected.length, ...result.list.items);
    announceMerge(result);
    drawSelected();
  });
  form.onsubmit = (event) => {
    event.preventDefault();
    const name = cleanName($("#custom-name").value);
    if (!name) return $("#custom-name").focus();
    const l = normList({ id: "l" + uid().slice(1), name, desc: $("#custom-desc").value,
      ...(franchise ? { franchise: true } : {}), ranked: franchise || $("#custom-ranked").checked, items: selected });
    if (!saveList(l)) return;
    revealListType(franchise ? "franchises" : "custom");
    tool.close();
    if (franchise && ui.view === "lists" && !editor.sheetKind && !viewState.smartDetail) openFranchiseDetail(l.id);
    else render();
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
  const it=l.items[i], progress=S.franchise?.titles.find(e=>e.itemIndex===i),
    rep=l.franchise ? progress : S.reps.get(S.kf(it)), n=l.items.length;
  const label=l.franchise ? (progress ? progress.upcoming?"Upcoming":progress.completed?"Completed":progress.seen?STATUS[progress.status]||"In progress":progress.watchlisted?"Watchlist":"Not logged" : "Shared title · counted once") :
    rep ? "✓ "+(rep.rating?stars(rep.rating):"logged") : "";
  const status=label?" · "+label:"";
  const controls=l.franchise&&mv ? orderControls(i,it.title,n) : l.ranked ? '<span class="rk">'+(i+1)+'</span>' : "";
  const titleAction=rep?.id ? '<button type="button" class="btn sm" data-detail="'+esc(rep.id)+'">View</button>' :
    '<button type="button" class="btn sm" data-act="'+(l.franchise?"fr-view":"l-log")+'" data-i="'+i+'">'+(l.franchise?"View":"Log it")+'</button>';
  return '<div class="li'+(l.franchise?" franchise-order-row":"")+'" data-k="'+esc(l.franchise?orderKey(it):it.kind+"|"+it.title+"|"+it.year)+'"'+(l.franchise&&mv?' data-fr-pos="'+i+'"':'')+'>'+controls+
    (it.po?'<img alt="" loading="lazy" src="'+IMG+'w92'+esc(it.po)+'">':'<span class="nopost"></span>')+
    '<div class="lt"><b>'+esc(it.title)+'</b><small>'+esc((it.year?it.year+" · ":"")+(it.kind==="tv"?"TV":"Film")+status)+'</small>'+
    tileScore(it.tmdb?it:rep||it)+'</div><div class="lb">'+titleAction+
    (mv?'<button type="button" class="btn sm" data-act="l-up" data-i="'+i+'" aria-label="Move up"'+(i?"":" disabled")+'>↑</button><button type="button" class="btn sm" data-act="l-down" data-i="'+i+'" aria-label="Move down"'+(i<n-1?"":" disabled")+'>↓</button>':"")+
    '<button type="button" class="btn sm dng" data-act="l-rm" data-i="'+i+'" aria-label="'+(l.franchise?"Remove from franchise":"Remove from list")+'">✕</button></div></div>';
}

function lfilterItems(l,S) {
  const p=new Map((S.franchise?.titles||[]).map(e=>[e.itemIndex,e]));
  let rows=l.items.map((it,i)=>({it,i,rep:l.franchise?p.get(i):S.reps.get(S.kf(it))}));
  const f=viewState.list.filt, so=viewState.list.sort;
  if(f==="film"||f==="tv") rows=rows.filter(r=>r.it.kind===f);
  else if(l.franchise) {
    if(f==="todo") rows=rows.filter(r=>r.rep&&!r.rep.completed&&!r.rep.upcoming);
    else if(f==="done") rows=rows.filter(r=>r.rep?.completed);
    else if(f==="upcoming") rows=rows.filter(r=>r.rep?.upcoming);
    else if(f==="watchlist") rows=rows.filter(r=>r.rep?.watchlisted&&!r.rep.completed);
  } else if(f==="todo") rows=rows.filter(r=>!r.rep);
  else if(f==="done") rows=rows.filter(r=>r.rep);
  if(so==="title") rows.sort((a,b)=>a.it.title.localeCompare(b.it.title));
  else if(so==="year") rows.sort((a,b)=>b.it.year-a.it.year||a.it.title.localeCompare(b.it.title));
  else if(so==="rating") rows.sort((a,b)=>(b.rep?.rating||0)-(a.rep?.rating||0)||a.it.title.localeCompare(b.it.title));
  return rows;
}

function listHas(c) {
  const l = handpickedLists().find((x) => x.id === (viewState.list && viewState.list.id));
  if (!l) return false;
  const kf = keyer(raw().concat(l.items, [c]));
  return l.items.some((x) => kf(x) === kf(c));
}

function paintListBody() {
  return reflow("l-items", drawBody);
}

function drawBody() {
  if (!viewState.list) return;
  const l = handpickedLists().find((x) => x.id === viewState.list.id);
  if (!l) return;
  const S = listStats(l), n = l.items.length;
  if (l.franchise) S.franchise = franchiseProgressFor(l,raw());
  const p = $("#l-prog");
  if (p) {
    const pr = S.franchise;
    p.textContent = pr ? pr.completed + " of " + pr.total + " completed" : n ? S.watched + " of " + n + " watched" : "0 titles";
  }
  const fb = $("#l-fbar");
  if (fb) {
    fb.hidden = l.franchise ? !n : n < 4 && viewState.list.filt === "all" && viewState.list.sort === "manual";
    fb.querySelectorAll("[data-lfilt]").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.lfilt === viewState.list.filt)),
    );
    const so = $("#l-sort");
    if (so) so.value = viewState.list.sort;
  }
  const undo=$("#fr-order-undo");
  if(undo) {
    if(viewState.list.orderUndo?.expected!==JSON.stringify(l.items)) viewState.list.orderUndo=null;
    undo.hidden=!viewState.list.orderUndo;
    $("#fr-release-order").disabled=n<2;
  }
  const rank = $("#l-ranked");
  if (rank) rank.checked = l.ranked;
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

function openList(id) {
  const l = handpickedLists().find((x) => x.id === id);
  if (!l) return;
  // The shared modal owns this editing session (not the review side sheet).
  const ctx = { id, src: "", filt: "all", sort: "manual", trigger: document.activeElement, listeners: new AbortController() };
  viewState.list = ctx;
  viewState.lres = [];
  viewState.listQuery = "";
  const picker = l.franchise ? collectionPicker() : { html: "" };
  const h =
    '<div class="smart-builder custom-edit-builder"><div id="custom-edit-notice" hidden></div>' +
    '<div class="f"><label for="l-name">Name</label><input type="text" id="l-name" data-lf="name" maxlength="80" value="' +
    esc(l.name) +
    '"></div>' +
    '<div class="f"><label for="l-desc">Description</label><textarea id="l-desc" data-lf="desc" rows="2" maxlength="500" placeholder="Optional">' +
    esc(l.desc) +
    "</textarea></div>" +
    (l.franchise ? '<div class="franchise-edit-order"><span>Watch order</span><div class="frow"><button type="button" class="btn sm" id="fr-order-undo" data-act="fr-undo-order" hidden>Undo order</button><button type="button" class="btn sm" id="fr-release-order" data-act="fr-release-order">Use release order</button></div></div><p class="hint franchise-order-hint">Drag a handle, use the arrows or enter a watch position. Show all titles in watch order to reorder.</p><span id="fr-order-status" class="sr-only" role="status"></span>' : '<label class="custom-create-rank"><input type="checkbox" id="l-ranked"' + (l.ranked ? " checked" : "") + '> Ranked list</label>') +
    '<details class="custom-edit-add"' + (l.items.length ? "" : " open") + '><summary>Add titles</summary>' +
    '<div class="f ladd">' + picker.html + '<input type="text" id="l-q" aria-label="Search titles" autocomplete="off" enterkeyhint="search" placeholder="Search titles, then press Enter" value="' +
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
    "" +
    '</textarea><div class="eprow"><button type="button" class="btn pri sm" data-act="l-paste-go">Find and add</button><span class="hint" style="margin:0">Checks your own titles first, then TMDB.</span></div></div>' +
    '<div id="l-res" class="rows"></div></div></details>' +
    '<div class="smart-builder-heading custom-edit-items-heading"><h3>Titles</h3><span id="l-prog" role="status"></span></div>' +
    '<div class="lfbar" id="l-fbar" hidden><div class="chips" style="margin:0"><button type="button" class="c" data-lfilt="all" aria-pressed="true">All</button><button type="button" class="c" data-lfilt="film" aria-pressed="false">Films</button><button type="button" class="c" data-lfilt="tv" aria-pressed="false">TV</button><button type="button" class="c" data-lfilt="todo" aria-pressed="false">' + (l.franchise?"Remaining":"Not logged") + '</button><button type="button" class="c" data-lfilt="done" aria-pressed="false">' + (l.franchise?"Completed":"Logged") + '</button>' + (l.franchise?'<button type="button" class="c" data-lfilt="watchlist" aria-pressed="false">Watchlist</button><button type="button" class="c" data-lfilt="upcoming" aria-pressed="false">Upcoming</button>':"") + '</div><select id="l-sort" aria-label="Sort this list"><option value="manual">' + (l.franchise?"Watch order":"Your order") + '</option><option value="title">Title A–Z</option><option value="year">Newest first</option><option value="rating">My rating</option></select></div>' +
    '<div class="f" id="l-items"></div>' +
    '<div class="smart-builder-actions"><button class="btn dng" data-act="l-del" id="l-del" type="button">' + (l.franchise?"Delete franchise":"Delete list") + '</button><button type="button" class="btn pri" data-act="l-done">Done</button></div></div>';
  popup(l.franchise ? "Edit Franchise" : "Edit Custom List", h);
  ctx.form = $(".custom-edit-builder");
  const signal = ctx.listeners.signal;
  tool.querySelector("[data-exit]").onclick = () => closeList(ctx);
  tool.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeList(ctx);
  }, { signal });
  // Fallback for any programmatic close. Keep the captured form available
  // even if the dialog's generic close handler has cleared its contents.
  tool.addEventListener("close", () => {
    if (viewState.list !== ctx) return;
    flushList(ctx);
    releaseList(ctx);
    render();
  }, { signal });
  ctx.form.addEventListener("click", (event) => {
    const t = event.target.closest("button");
    if (!t) return;
    if (t.dataset.detail) {
      if (closeList(ctx)) openDetail(t.dataset.detail);
      return;
    }
    if (t.dataset.act === "l-done") return closeList(ctx);
    if (t.dataset.act === "l-keep") return clearListNotice();
    handleList(t, t.dataset.act);
  });
  if(l.franchise) bindFranchiseOrder($("#l-items"),{token:()=>JSON.stringify(handpickedLists().find(x=>x.id===ctx.id)?.items),move:(from,to,expected)=>moveSavedOrder(from,to,expected)});
  if ($("#l-ranked")) $("#l-ranked").onchange = () => handleList($("#l-ranked"), "l-rank");
  if (l.franchise) bindCollectionPicker(picker, items => {
    const latest = handpickedLists().find(x => x.id === ctx.id);
    if (!latest) return;
    const result = mergeFranchiseItems(latest, items, raw());
    if (!result.added || saveList(result.list)) { paintListBody(); announceMerge(result); }
  });
  $("#l-q").onkeydown = (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const i = viewState.lres.findIndex((c) => !listHas(c));
    if (i >= 0) listPick(i);
  };
  paintListBody();
  paintAddArea();
}

function flushList(ctx = viewState.list) {
  const n = ctx?.form?.querySelector("#l-name"), d = ctx?.form?.querySelector("#l-desc");
  if (!n || !d) return true;
  const l = handpickedLists().find((x) => x.id === ctx.id);
  if (!l) return true;
  const next = normList({ ...l, name: n.value, desc: d.value });
  if (next.name === l.name && next.desc === l.desc) return true;
  return saveList(next);
}

function releaseList(ctx) {
  ctx.listeners.abort();
  clearTimeout(viewState.listTimer);
  viewState.list = null;
  viewState.lres = [];
  viewState.listQuery = "";
}

function closeList(ctx = viewState.list) {
  if (!ctx || viewState.list !== ctx || !flushList(ctx)) return false;
  releaseList(ctx);
  tool.close();
  render();
  // Restore focus to the new collection card/menu after the overview redraw.
  const original = ctx.trigger;
  const replacement = original?.matches(".qa[data-qa-list]")
    ? document.querySelector('.qa[data-qa-list][data-qa="' + CSS.escape(ctx.id) + '"]') : original;
  if (replacement?.isConnected && replacement.getClientRects().length) replacement.focus({ preventScroll: true });
  else if ($("#fab").getClientRects().length) $("#fab").focus({ preventScroll: true });
  return true;
}

function showListNotice(html) {
  const el = viewState.list?.form?.querySelector("#custom-edit-notice");
  if (!el) return;
  el.hidden = false;
  el.innerHTML = '<div class="notice" role="alert">' + html + '</div>';
  tool.scrollTop = 0;
}
function clearListNotice() {
  const el = viewState.list?.form?.querySelector("#custom-edit-notice");
  if (el) { el.hidden = true; el.replaceChildren(); }
}

function saveWatchOrder(l,items,message) {
  if(!items || JSON.stringify(l.items)===JSON.stringify(items)) return false;
  if(!saveList({...l,items})) return false;
  const ctx=viewState.list;
  ctx.orderUndo={items:l.items,expected:JSON.stringify(items)};
  ctx.filt="all";ctx.sort="manual";
  paintListBody();
  $("#fr-order-status").textContent=message;
  return true;
}
function moveSavedOrder(from,to,expected) {
  const l=handpickedLists().find(x=>x.id===viewState.list?.id);
  if(!l?.franchise || viewState.list.filt!=="all" || viewState.list.sort!=="manual" || JSON.stringify(l.items)!==expected) {
    toast("The franchise changed. Try again.");return false;
  }
  return saveWatchOrder(l,moveFranchiseItem(l.items,from,to),"Moved "+(l.items[from]?.title||"title")+" to position "+(to+1)+".");
}

function handleList(t, a) {
  if (viewState.list) {
    const l = handpickedLists().find((x) => x.id === viewState.list.id);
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
      if (a === "fr-release-order" && l.franchise) {
        const ordered=franchiseReleaseOrder(l.items);
        if(JSON.stringify(ordered)===JSON.stringify(l.items)) toast("Already in release order.");
        else if(saveWatchOrder(l,ordered,"Watch order updated by release date or year.")) toast("Watch order updated.");
        return;
      }
      if(a==="fr-undo-order"&&l.franchise) {
        const undo=viewState.list.orderUndo;
        if(!undo||undo.expected!==JSON.stringify(l.items)) return toast("The franchise changed. Undo cancelled.");
        if(!saveList({...l,items:undo.items})) return;
        viewState.list.orderUndo=null;paintListBody();
        $("#fr-order-status").textContent="Previous watch order restored.";
        $("#fr-release-order").focus({preventScroll:true});
        return;
      }
      if(l.franchise && (a==="l-up"||a==="l-down")) {
        const to=i+(a==="l-up"?-1:1);
        if(moveSavedOrder(i,to,JSON.stringify(l.items))) {
          const row=$("#l-items [data-fr-pos='"+to+"']");
          const button=row?.querySelector('[data-act="'+a+'"]:not(:disabled)')||row?.querySelector("[data-fr-position]");
          button?.focus({preventScroll:true});row?.scrollIntoView({block:"nearest"});
        }
        return;
      }
      if(a==="fr-view"&&l.franchise) {
        const it=l.items[i];
        if(it&&closeList()) suggestionInfo(candidateFromItem(it),{feedback:false});
        return;
      }
      if (a === "l-rank") {
        l.ranked = t.checked;
        if (!saveList(l)) { t.checked = !l.ranked; return; }
        return paintListBody();
      }
      if (a === "l-up" && i > 0) {
        const x = l.items.splice(i, 1)[0];
        l.items.splice(i - 1, 0, x);
        if (!saveList(l)) return;
        return paintListBody();
      }
      if (a === "l-down" && i < l.items.length - 1) {
        const x = l.items.splice(i, 1)[0];
        l.items.splice(i + 1, 0, x);
        if (!saveList(l)) return;
        return paintListBody();
      }
      if (a === "l-rm") {
        const go = () => {
          if (viewState.list?.id !== l.id || handpickedLists().find((x) => x.id === l.id)?.u !== l.u)
            return;
          const original = structuredClone(l);
          l.items.splice(i, 1);
          if (!saveList(l)) return;
          const version = appState.store.lists.find((x) => x.id === l.id).u;
          paintListBody();
          showListNotice(
            '<p>Removed from '+(l.franchise?'franchise':'list')+'.</p><button class="btn sm" id="restore-item">Undo</button>',
          );
          $("#restore-item").onclick = () => {
            if (appState.store.lists.find((x) => x.id === l.id)?.u !== version)
              return showListNotice("<p>The list changed. Undo cancelled.</p>");
            if (saveList(original)) { clearListNotice(); paintListBody(); }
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
        if (closeList()) return openSheet(null, { fromWl: obj });
        return;
      }
      if (a === "l-del") {
        const n = l.items.length;
        showListNotice(
          "<p>Delete <b>" +
            esc(l.name) +
            "</b>" +
            (n ? " and its " + n + (n === 1 ? " title" : " titles") : "") +
            "? Your diary and watchlist will stay unchanged.</p>" +
            '<div class="nbtns"><button class="btn sm" data-act="l-keep" type="button">Cancel</button><button class="btn sm dng" data-act="l-del-yes" type="button">' + (l.franchise?"Delete franchise":"Delete list") + '</button></div>',
        );
        setTimeout(() => {
          const b = document.querySelector('#custom-edit-notice [data-act="l-keep"]');
          if (b) b.focus({ preventScroll: true });
        }, 0);
        return;
      }
      if (a === "l-del-yes") {
        if (!removeList(l.id)) return;
        closeList();
        return toast(l.franchise?"Franchise deleted.":"List deleted.");
      }
    }
  }
  return false;
}

export {
  addToList,
  showListNotice,
  listHas,
  newList,
  openList,
  paintAddArea,
  paintListBody,
};
