import { readPreferenceRaw, writePreferenceRaw } from "../core/preference-store.js";
import { animate, RM } from "../core/motion.js";
import { accent } from "../components/review-motion.js";
import { ratingOpts } from "../components/ratings.js";
import { showNotice, structureSheet } from "../components/sheets.js";
import { $, esc } from "../core/dom.js";
import { cleanName } from "../core/format.js";
import { raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { appState, editor } from "../core/state.js";
import {
  epDone,
  epProgress,
  epToggle,
  fmtSeasons,
  freezeSn,
  parseSeasons,
  seasonToggle,
} from "./progress.js";
import { readForm } from "./review-editor.js";
import { paintSeasons } from "./seasons.js";
import { openDetail } from "./title-details.js";
import { loadEps } from "../services/omdb.js";
import { saveProgress } from "../services/writes.js";

const epCol = (r) =>
  "hsl(" + Math.round(Math.max(0, Math.min(1, (r - 5.5) / 4)) * 125) + " 70% 68%)";

const myCol = (r) => "hsl(" + Math.round(Math.max(0, Math.min(1, (r - 1) / 4)) * 125) + " 70% 68%)";

let epsSeq = 0,
  epsMode = "imdb",
  epsSel = null,
  epsT = null,
  spoil = (() => {
    try {
      return readPreferenceRaw("spoil") === "1";
    } catch (e) {
      return false;
    }
  })();

function seasonHead(s, pr) {
  const q = pr.per[s.n] || { w: 0, t: 0 },
    dn = q.t > 0 && q.w === q.t;
  return (
    '<button type="button" class="eh' +
    (dn ? " wd" : "") +
    '" data-act="ep-season" data-sn="' +
    s.n +
    '" aria-label="Mark season ' +
    s.n +
    (dn ? " unwatched" : " watched") +
    '">S' +
    s.n +
    "</button>"
  );
}

function epsPanel(data, t) {
  if (!epsSel)
    return '<span class="hint">Tap an episode to see its details, mark it watched or rate it.</span>';
  const S = data.seasons.find((x) => x.n === epsSel.s),
    x = S && S.eps.find((y) => y.e === epsSel.e);
  if (!x) return "";
  const wd = epDone(t, t.sel, epsSel.s, epsSel.e),
    hide = spoil && !wd,
    key = epsSel.s + "." + epsSel.e;
  return (
    "<b>S" +
    epsSel.s +
    " E" +
    epsSel.e +
    (hide ? " · title hidden until watched" : x.t ? " · " + esc(x.t) : "") +
    "</b>" +
    (hide
      ? ""
      : "<br>" +
        (x.r ? x.r.toFixed(1) + " on IMDb" : "Not rated on IMDb yet") +
        (x.d && x.d !== "N/A" ? " · aired " + esc(x.d) : "")) +
    '<div class="eprow"><button type="button" class="btn sm' +
    (wd ? "" : " pri") +
    '" data-act="ep-toggle">' +
    (wd ? "Mark unwatched" : "Mark watched") +
    '</button><label>My rating <select data-eprate="' +
    key +
    '">' +
    ratingOpts(t.epr[key] || 0) +
    "</select></label></div>"
  );
}

function epsHtml(data, t, open) {
  const S = data.seasons.filter((s) => s.eps.length);
  if (!S.length) return '<p class="hint">OMDb has no episodes listed for this show yet.</p>';
  const pr = epProgress(t, data),
    wch = (s, n) => epDone(t, t.sel, s, n);
  const max = Math.max(...S.map((s) => Math.max(...s.eps.map((x) => x.e))));
  let h =
    '<div class="eprow" style="margin:0 0 10px">' +
    [
      ["imdb", "IMDb"],
      ["mine", "Mine"],
      ["prog", "Progress"],
    ]
      .map(
        (m) =>
          '<button type="button" class="chip" data-act="ep-mode" data-m="' +
          m[0] +
          '" aria-pressed="' +
          (epsMode === m[0]) +
          '">' +
          m[1] +
          "</button>",
      )
      .join("") +
    '<button type="button" class="chip" data-act="ep-spoil" aria-pressed="' +
    spoil +
    '">Spoiler-free</button></div>';
  h +=
    '<p class="hint" style="margin:0 0 8px">' +
    '<span id="ep-total">' +
    pr.w +
    "</span>" +
    " of " +
    pr.t +
    " aired episodes watched" +
    (pr.next
      ? " · Next: S" +
        pr.next.s +
        " E" +
        pr.next.e +
        (spoil || !pr.next.t ? "" : " “" + esc(pr.next.t) + "”")
      : pr.t
        ? " · Caught up"
        : "") +
    "</p>";
  if (pr.t)
    h +=
      '<div class="bar ep-progress" aria-hidden="true"><i style="width:' +
      (100 * pr.w) / pr.t +
      '%"></i></div>';
  h +=
    '<div class="escroll"><div class="egrid" style="grid-template-columns:34px repeat(' +
    S.length +
    ',44px)"><span></span>' +
    S.map((s) => seasonHead(s, pr)).join("");
  for (let e = 1; e <= max; e++) {
    h += '<b class="eh">' + e + "</b>";
    for (const s of S) {
      const x = s.eps.find((y) => y.e === e);
      if (!x) {
        h += '<span class="ec none"></span>';
        continue;
      }
      const wd = wch(s.n, e),
        hide = spoil && !wd,
        sel = epsSel && epsSel.s === s.n && epsSel.e === e;
      let cls = "ec",
        st = "",
        txt;
      if (epsMode === "prog") {
        txt = wd ? "✓" : "";
        if (wd) st = "background:var(--accent);color:var(--accent-ink)";
        else cls += " nr";
      } else if (epsMode === "mine") {
        const r = t.epr[s.n + "." + e] || 0;
        txt = r ? r.toFixed(1) : "–";
        if (r) st = "background:" + myCol(r);
        else cls += " nr";
      } else {
        txt = hide ? "·" : x.r ? x.r.toFixed(1) : "–";
        if (!hide && x.r) st = "background:" + epCol(x.r);
        else cls += " nr";
      }
      if (wd && epsMode !== "prog") cls += " w";
      if (sel) cls += " sel";
      h +=
        '<button type="button" class="' +
        cls +
        '" data-act="ep" data-sn="' +
        s.n +
        '" data-en="' +
        e +
        '"' +
        (st ? ' style="' + st + '"' : "") +
        ">" +
        txt +
        "</button>";
    }
  }
  h +=
    '<b class="eh">' +
    (epsMode === "prog" ? "Done" : "Avg") +
    "</b>" +
    S.map((s) => {
      if (epsMode === "prog") {
        const q = pr.per[s.n] || { w: 0, t: 0 };
        return '<span class="ec avg">' + q.w + "/" + q.t + "</span>";
      }
      const rs =
        epsMode === "mine"
          ? s.eps.map((x) => t.epr[s.n + "." + x.e] || 0).filter(Boolean)
          : s.eps.filter((x) => x.r && (!spoil || wch(s.n, x.e))).map((x) => x.r);
      return (
        '<span class="ec avg">' +
        (rs.length ? (rs.reduce((a, x) => a + x, 0) / rs.length).toFixed(1) : "–") +
        "</span>"
      );
    }).join("") +
    "</div></div>";
  h +=
    '<p class="hint" style="margin:6px 0 0">Tap a season heading to mark the whole season watched or unwatched.</p>';
  h += '<div class="ep-detail" id="ep-detail" aria-live="polite">' + epsPanel(data, t) + "</div>";
  if (epsMode === "imdb") {
    const flat = [];
    S.forEach((s) =>
      s.eps.forEach((x) => {
        if (x.r && (!spoil || wch(s.n, x.e))) flat.push({ s: s.n, e: x.e, t: x.t, r: x.r });
      }),
    );
    if (flat.length) {
      const best = flat.reduce((a, x) => (x.r > a.r ? x : a)),
        low = flat.reduce((a, x) => (x.r < a.r ? x : a)),
        f = (x) => "S" + x.s + " E" + x.e + " “" + esc(x.t) + "” " + x.r.toFixed(1);
      h +=
        '<p class="hint">Best: ' +
        f(best) +
        ". Lowest: " +
        f(low) +
        (spoil ? " (watched episodes only)" : "") +
        ".</p>";
    }
  }
  h +=
    '<div class="f" style="margin-top:14px"><span class="lab">Seasons</span>' +
    S.map((s) => {
      const q = pr.per[s.n] || { w: 0, t: 0 };
      return (
        '<details class="ssec" data-s="' +
        s.n +
        '"' +
        (open && open.has(String(s.n)) ? " open" : "") +
        "><summary>Season " +
        s.n +
        " · " +
        q.w +
        "/" +
        q.t +
        " watched" +
        (t.sr[s.n] ? " · " + t.sr[s.n] + " ★" : "") +
        '</summary><div class="eprow"><label>My rating <select data-sr="' +
        s.n +
        '">' +
        ratingOpts(t.sr[s.n] || 0) +
        '</select></label></div><textarea data-srev="' +
        s.n +
        '" rows="3" placeholder="Notes on this season…">' +
        esc(t.srev[s.n] || "") +
        "</textarea></details>"
      );
    }).join("") +
    "</div>";
  return h;
}

function paintEps(changed) {
  if (!editor.epsData || !epsT || !editor.epsOpen) return;
  const sc = document.querySelector("#eps .escroll"),
    sl = sc ? sc.scrollLeft : 0,
    open = new Set(
      [...document.querySelectorAll("#eps details.ssec[open]")].map((d) => d.dataset.s),
    );
  const oldBar = $("#eps-body .ep-progress i");
  const start =
    oldBar && oldBar.parentElement.clientWidth
      ? (oldBar.getBoundingClientRect().width / oldBar.parentElement.clientWidth) * 100
      : 0;
  const previous = Number($("#ep-total")?.textContent);
  $("#eps-body").innerHTML = epsHtml(editor.epsData, epsT, open);
  const n = document.querySelector("#eps .escroll");
  if (n) n.scrollLeft = sl;
  const bar = $("#eps-body .ep-progress i"),
    total = $("#ep-total");
  if (!changed || RM.matches || !bar || !total) return;
  const target = Number(total.textContent);
  const move = animate(
    bar,
    [{ width: start + "%" }, { width: bar.style.width }],
    "--fold-time",
    "--ease",
  );
  if (move && Number.isFinite(previous) && previous !== target) {
    function step() {
      if (!total.isConnected) return;
      const progress = move.effect.getComputedTiming().progress;
      total.textContent = Math.round(previous + (target - previous) * (progress ?? 1));
      if (move.playState === "running") requestAnimationFrame(step);
      else total.textContent = target;
    }
    step();
  }
  const cell = document.querySelector(changed);
  if (cell) accent(cell);
}

function epsCommit() {
  const t = epsT;
  if (!t) return;
  if (editor.draft && t === editor.draft) {
    paintSeasons();
    return;
  }
  const w = Object.assign({}, t);
  delete w.sel;
  w.seasons = fmtSeasons(t.sel);
  w.ongoing = w.status === "watching";
  if (!saveProgress(w.id,w,w.u)) {
    const fresh=raw().find(x=>x.id===w.id);
    if(fresh) {Object.assign(t,fresh,{sel:parseSeasons(fresh.seasons)});editor.detail=fresh;}
    else closeEps();
    return false;
  }
  editor.detail = raw().find((x) => x.id === w.id) || editor.detail;
  t.u = editor.detail.u;
  return true;
}

function showEp(s, e) {
  epsSel = { s: s, e: e };
  paintEps();
}

async function openEps(force) {
  const src = editor.draft || editor.detail;
  if (!src || !src.imdb) return;
  if (!appState.config.omdb.trim()) {
    showNotice(
      '<p>Add your OMDb API key first.</p><div class="nbtns"><button type="button" class="btn sm pri" data-act="goto-settings">Open Settings</button></div>',
    );
    return;
  }
  if (!editor.draft)
    ((editor.episodeDraft = JSON.parse(JSON.stringify(editor.detail))),
      (editor.episodeDraft.sel = parseSeasons(editor.episodeDraft.seasons)));
  epsT = editor.draft || editor.episodeDraft;
  if (force !== true) epsSel = null;
  const el = $("#eps"),
    imdb = src.imdb,
    ns = src.ns,
    name =
      (editor.draft && $("#f-title") ? cleanName($("#f-title").value) : src.title) ||
      "Episode ratings";
  editor.epsOpen = true;
  const my = ++epsSeq;
  el.innerHTML =
    "<h2><span>" +
    esc(name) +
    '</span><button class="x" data-act="eps-close" aria-label="Close episodes">×</button></h2><p class="hint loading" id="eps-note">Loading…</p><div id="eps-body"></div>';
  structureSheet(el);
  el.classList.add("on");
  $("#sheet").inert = true;
  el.focus({ preventScroll: true });
  try {
    const data = await loadEps(imdb, ns, force === true, (m) => {
      const n = $("#eps-note");
      if (editor.epsOpen && my === epsSeq && n) n.textContent = m;
    });
    if (!editor.epsOpen || my !== epsSeq) return;
    if (!editor.epsOpen || my !== epsSeq) return;
    editor.epsData = data;
    if (editor.draft && editor.draft === epsT) paintSeasons();
    {
      const viaDraft = editor.draft && epsT === editor.draft,
        clean = viaDraft && JSON.stringify(readForm()) === editor.draft._snap;
      if (freezeSn(epsT, data)) {
        if (viaDraft) {
          if (clean) editor.draft._snap = JSON.stringify(readForm());
        } else epsCommit();
      }
    }
    paintEps();
    $("#eps-note").className = "hint";
    $("#eps-note").innerHTML =
      '<span>IMDb ratings via OMDb, saved on this device.</span> <button type="button" class="btn sm" data-act="eps-refresh">Refresh</button>';
  } catch (e) {
    if (editor.epsOpen && my === epsSeq) {
      const n = $("#eps-note");
      n.className = "hint err";
      n.textContent = (e && e.message) || "Couldn’t load episodes.";
    }
  }
}

function closeEps() {
  editor.epsOpen = false;
  $("#eps").classList.remove("on");
  $("#sheet").inert = false;
  const t = epsT,
    viaDraft = editor.draft && t === editor.draft;
  epsT = null;
  editor.episodeDraft = null;
  if (!viaDraft && editor.sheetKind === "detail" && editor.detail) {
    const id = editor.detail.id;
    render();
    return openDetail(id);
  }
  $("#sheet").focus({ preventScroll: true });
}

function handleEpisodes(t, a) {
  if (a === "eps-close") return closeEps();
  if (a === "eps-refresh") return openEps(true);
  if (a === "ep") return showEp(+t.dataset.sn, +t.dataset.en);
  if (a === "eps") return openEps();
  if (a === "ep-mode") {
    epsMode = t.dataset.m;
    return paintEps();
  }
  if (a === "ep-spoil") {
    spoil = !spoil;
    try {
      writePreferenceRaw("spoil",spoil ? "1" : "0");
    } catch (e) {}
    return paintEps();
  }
  if (a === "ep-toggle" && epsT && editor.epsData && epsSel) {
    const S = editor.epsData.seasons.find((x) => x.n === epsSel.s);
    if (S) {
      epToggle(epsT, S, epsSel.e);
      if (epsCommit()===false && !editor.epsOpen) return;
      paintEps('[data-act="ep"][data-sn="' + S.n + '"][data-en="' + epsSel.e + '"]');
    }
    return;
  }
  if (a === "ep-season" && epsT && editor.epsData) {
    const S = editor.epsData.seasons.find((x) => x.n === +t.dataset.sn);
    if (S) {
      seasonToggle(epsT, S);
      if (epsCommit()===false && !editor.epsOpen) return;
      paintEps('[data-act="ep-season"][data-sn="' + S.n + '"]');
    }
    return;
  }
  return false;
}

export { closeEps, epsCommit, epsT, handleEpisodes, myCol, paintEps, spoil };
