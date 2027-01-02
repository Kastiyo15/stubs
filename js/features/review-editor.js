import { openEpisodeLog, openCompletionChoice } from "./episode-log.js";
import { hideEpisodes } from "../core/spoilers.js";
import { freshTvProgress, logTvEpisode, nextLogEpisode } from "../core/tv-log.js";
import { seasonTogglePatch } from "../components/season-controls.js";
import { ask } from "../components/confirm-panel.js";
import { clearSeasonDates, datedInSeason } from "../core/episode-dates.js";
import { fieldVisible, accent, saving, markCard } from "../components/review-motion.js";
import { stars } from "../components/ratings.js";
import { opts } from "../components/dialog.js";
import { starInput, wireStars } from "../components/star-input.js";
import { closeEntryOrReturn, openEntryWithCollectionReturn, showNotice, showSheet } from "../components/sheets.js";
import { toast } from "../components/toast.js";
import { GENRES, IMG, PROMPTS, TAGS } from "../core/constants.js";
import { $, bump, esc } from "../core/dom.js";
import { addUnique, canonGenre, cleanName, fmtDate, today, uid } from "../core/format.js";
import { all, entryById, keyer, raw, wlAll } from "../core/library.js";
import { render } from "../core/navigation.js";
import { palette, personal } from "../core/review-data.js";
import { activeLibrary } from "../core/library-scope.js";
import { seasonIds } from "../core/season-data.js";
import { appState, editor } from "../core/state.js";
import { STATUS, okDate } from "../core/validation.js";
import { isFav, setFav } from "./favourites.js";
import { autoFill } from "./metadata.js";
import { airedEp, fmtSeasons, parseSeasons, resumeIncomplete } from "./progress.js";
import { flagButtons, hideSwitch } from "../components/viewing-marks.js";
import { contextFields, planFields, wireContext, wirePlan } from "../components/context-fields.js";
import { contextOf, planOf } from "../core/viewing-context.js";
import { reviewFields, wireTags } from "./review-fields.js";
import { completeDraftSeasons, paintSeasons, refreshSeasons } from "./seasons.js";
import { doSearch, pickResult } from "./title-search.js";
import { offerUndo } from "./undo.js";
import { episodesOf, loadEpisodes, episodeHelp } from "../services/episodes.js";
import { removeEntry, saveEntry } from "../services/writes.js";

function paintHero() {
  const el = $("#hero");
  if (!el || !editor.draft) return;
  const p = editor.draft.bd || editor.draft.po;
  if (!p && !editor.draft.imdb) {
    el.hidden = true;
    el.innerHTML = "";
    return;
  }
  el.hidden = false;
  el.className = "hero" + (p ? "" : " noimg");
  el.style.setProperty(
    "--img",
    p ? "url('" + IMG + (editor.draft.bd ? "w780" : "w500") + p + "')" : "none",
  );
  el.innerHTML =
    '<div class="hero-t"><b>' +
    esc(cleanName($("#f-title").value) || editor.draft.title) +
    "</b>" +
    (editor.draft.kind === "tv" && (editor.draft.tmdb || editor.draft.imdb)
      ? '<button type="button" class="btn sm" data-act="eps">Episodes</button>'
      : "") +
    "</div>";
}

/* ---------- sheet ---------- */
function tagField(key) {
  const t = TAGS[key];
  return (
    '<div class="f"><span class="lab">' +
    t.label +
    '</span><div class="chips" id="t-' +
    key +
    '"></div><input type="text" data-tin="' +
    key +
    '" list="dl-' +
    key +
    '" placeholder="' +
    t.ph +
    '" autocomplete="off" aria-label="' +
    t.ph +
    '"></div>'
  );
}

// Fixed geometry avoids font substitution and clipped generated text in
// the editor. The fill wrapper crops a full-size second star at any fraction.
const starIcon =
  '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 2 25.6 13.7 38.5 15.5 29 24.6 31.4 37.5 20 31.2 8.6 37.5 11 24.6 1.5 15.5 14.4 13.7Z"/></svg>';
const starRow = (
  '<span class="st" aria-hidden="true">' +
  starIcon +
  '<span class="star-fill">' +
  starIcon +
  "</span></span>"
).repeat(5);

function openSheet(id, opts) {
  opts = opts || {};
  if (opts.fromWl?.kind === "tv" && !opts.fromWl.wl) {
    const existing = entryById(opts.fromWl.id, false);
    if (existing) return ["watching", "caught"].includes(existing.status) ?
      openEpisodeLog(existing.id) : openSheet(null, { again: existing });
  }
  const found = id ? entryById(id) : null;
  const wl = opts.restore ? !!opts.restore.wl : !!opts.wl || !!(found && found.wl);
  const blank = {
    id: uid(),
    title: "",
    kind: "film",
    year: 0,
    watched: opts.watchedOnly ? "" : okDate(opts.date) || today(),
    rating: 0,
    review: "",
    genres: [],
    cast: [],
    directors: [],
    countries: [],
    languages: [],
    liked: false,
    rewatch: false,
    seasons: "",
    ongoing: false,
    runtime: 0,
    wl: wl,
    added: Date.now(),
  };
  if (opts.restore) editor.draft = { ...opts.restore, recovered: true };
  else if (found) editor.draft = JSON.parse(JSON.stringify(found));
  else if (opts.again) {
    editor.draft = JSON.parse(JSON.stringify(opts.again));
    editor.draft.id = uid();
    editor.draft.added = Date.now();
    editor.draft.watched = today();
    editor.draft.rating = 0;
    editor.draft.review = "";
    editor.draft.note = "";
    editor.draft.liked = false;
    editor.draft.rewatch = true;
    editor.draft.ongoing = false;
    editor.draft.status = "completed";
    editor.draft.eps = {};
    editor.draft.epr = {};
    editor.draft.epd = {};
    editor.draft.eprev = {};
    editor.draft.sr = {};
    editor.draft.srev = {};
    editor.draft.gp = {};
    editor.draft.sn = {};
    for (const k of ["place", "via", "company"]) delete editor.draft[k];
  } else if (opts.fromWl) {
    editor.draft = JSON.parse(JSON.stringify(opts.fromWl));
    editor.draft.wl = false;
    editor.draft.watched = opts.watchedOnly ? "" : today();
    editor.draft.rating = 0;
    delete editor.draft.prio;
    delete editor.draft.upnext;
    // What was already filled in on the quick log window.
    Object.assign(editor.draft, opts.quick);
  } else editor.draft = blank;
  Object.assign(editor.draft, personal(editor.draft));
  if (opts.again) editor.draft.scores = {};
  if (opts.logHistory && found && !found.watched && !found.wl) editor.draft.watched = today();
  editor.draft._watchedOnly = !!(opts.watchedOnly || (opts.restore && opts.restore._watchedOnly));
  editor.draft._new = opts.restore ? !!opts.restore._new : !found;
  editor.draft.sel = parseSeasons(editor.draft.seasons);
  editor.draft.gp = editor.draft.gp || {};
  editor.draft.sn = editor.draft.sn || {};
  if (!found && !wl && !opts.restore && !opts.again) {
    if (editor.draft.kind === "tv") Object.assign(editor.draft, freshTvProgress());
    else editor.draft.status = "watching";
    editor.draft._tvStart = true;
    if (editor.draft.kind === "tv" && !opts.date && !opts.quick) editor.draft.watched = "";
  }
  editor.draft.status = editor.draft.status || (found ? "completed" : "watching");
  editor.draft._logEpisode = opts.restore ? !!editor.draft._logEpisode : !!opts.logEpisode || (!!editor.draft._tvStart && !opts.watchedOnly);
  if (!opts.restore || !editor.draft._episode) {
    const next = nextLogEpisode(editor.draft, episodesOf(editor.draft));
    if (!next && opts.logEpisode) editor.draft._logEpisode = false;
    editor.draft._episode = { season: next?.season || 1, episode: next?.episode || 1, date: okDate(opts.date) || today(), rating: 0 };
  }
  editor.draft.sel = parseSeasons(editor.draft.seasons);
  editor.draft._completeSeasons = opts.restore ? !!editor.draft._completeSeasons : !found && !wl && editor.draft.status === "completed";
  editor.draft.eps = editor.draft.eps || {};
  editor.draft.epr = editor.draft.epr || {};
  editor.draft.epd = editor.draft.epd || {};
  editor.draft.eprev = editor.draft.eprev || {};
  editor.draft.sr = editor.draft.sr || {};
  editor.draft.srev = editor.draft.srev || {};
  editor.draft.manualCount = 1;
  editor.draft.fav = !editor.draft.wl && isFav(editor.draft);
  editor.draft._fav0 = editor.draft.fav;
  if (opts.restore) editor.draft.fav = !!opts.restore.fav;
  editor.sheetKind = "entry";
  editor.lastFocus = document.activeElement;
  const known = {
    genres: new Set(),
    cast: new Set(),
    directors: new Set(),
    countries: new Set(),
    languages: new Set(),
  };
  raw().forEach((x) => {
    for (const k in known) (k === "cast" ? x[k].slice(0, 8) : x[k]).forEach((v) => known[k].add(v));
  });
  for (const k in known)
    $("#dl-" + k).innerHTML = [...known[k]]
      .sort()
      .map((v) => '<option value="' + esc(v) + '">')
      .join("");
  const heading = wl
    ? found
      ? "Edit watchlist item"
      : "Add to watchlist"
    : found
      ? opts.logHistory ? "Log a viewing" : found.watched ? "Edit entry" : "Edit watched title"
      : opts.again
        ? "Watched again"
        : opts.watchedOnly ? "Add watched title" : "Log a title";
  const gpHtml = wl
    ? ""
    : '<details class="more" id="gp-more"' +
      (Object.keys(editor.draft.gp).length ? " open" : "") +
      "><summary>Guided reflection (optional)</summary>" +
      PROMPTS.map(
        (q) =>
          '<div class="f"><label for="gp-' +
          q[0] +
          '">' +
          q[1] +
          '</label><textarea id="gp-' +
          q[0] +
          '" rows="2" maxlength="1000">' +
          esc(editor.draft.gp[q[0]] || "") +
          "</textarea></div>",
      ).join("") +
      "</details>";
  const seasonFields = '<div class="f" id="f-seasons-w"><span class="lab">Seasons watched</span><div class="chips season-chips" id="s-chips"></div><p class="hint" id="season-note" hidden></p>' + (wl ? "" : '<div class="season-ratings" id="editor-season-ratings"></div>') + "</div>";
  let h =
    '<h2><span id="sh-title">' +
    heading +
    '</span><button class="x" data-act="close" aria-label="Close">×</button></h2><div id="notice"></div>' +
    '<div class="hero" id="hero" hidden></div><div class="f"><label for="f-title">Title</label><div class="titlerow"><input type="text" id="f-title" autocomplete="off" value="' +
    esc(editor.draft.title) +
    '"><button class="btn" data-act="search" type="button">Find</button></div><p class="note" id="fill-note">Find a title to fill in the details and artwork.</p><div id="results"></div></div>' +
    '<div class="f"><span class="lab">Type</span><div class="toggles"><button class="tg" data-kind-set="film" type="button">Film</button><button class="tg" data-kind-set="tv" type="button">TV show</button></div></div>' +
    (wl ? "" :
        '<div class="f" id="f-status-w"><span class="lab">Status</span><div class="toggles">' +
        Object.keys(STATUS)
          .map(
            (k) =>
              '<button class="tg" data-status="' +
              k +
              '" type="button" aria-pressed="false">' +
              STATUS[k] +
              "</button>",
          )
          .join("") +
        "</div></div>" +
      seasonFields +
      '<div class="f tv-episode-log" id="tv-episode-log" hidden><label class="switch"><span>Log an episode</span><input type="checkbox" id="tv-log-now"></label>' +
      '<div id="tv-episode-fields"><div class="two f" id="tv-episode-pick"></div><p class="note" id="tv-episode-name" aria-live="polite"></p>' +
      '<div class="two f"><div><label for="tv-episode-date">Date watched</label><input id="tv-episode-date" type="date" max="' + today() + '"></div>' +
      '<div><span class="lab">Episode rating</span>' + starInput("tv-episode-rating", "Episode rating") + '</div></div>' +
      '<textarea id="tv-episode-review" aria-label="Episode review" maxlength="2000" rows="2" placeholder="What did you think of this episode?"></textarea></div></div>') +
    (wl
      ? '<div class="f"><label for="f-year">Release year</label><input type="number" id="f-year" inputmode="numeric" min="1888" max="2100" value="' +
        (editor.draft.year || "") +
        '"></div>'
      : '<div class="two f"><div id="f-year-w"><label for="f-year">Release year</label><input type="number" id="f-year" inputmode="numeric" min="1888" max="2100" value="' +
        (editor.draft.year || "") +
        '"></div><div id="f-date-wrap"><label for="f-date">Date watched</label><input type="date" id="f-date" value="' +
        esc(editor.draft.watched) +
        '"></div></div><div class="f" id="f-log-wrap"><label for="f-log-mode">Save to</label><select id="f-log-mode"><option value="diary"' +
        (editor.draft.watched ? " selected" : "") + '>Diary + Watched</option><option value="watched"' +
        (!editor.draft.watched ? " selected" : "") + '>Watched only (no date)</option></select><p class="hint" id="f-log-hint"></p></div>' +
        (activeLibrary || editor.draft.priv ? hideSwitch(!!editor.draft.priv) : "") +
        '<div class="f" id="f-show-rating"><span class="lab" id="rate-l">Rating</span><div class="rate-row"><div class="rate" id="rate" role="slider" tabindex="0" aria-labelledby="rate-l" aria-valuemin="0" aria-valuemax="5">' +
        starRow +
        '</div><span class="rv" id="rv"></span><button class="btn sm" data-act="clear-rate" type="button">Clear</button></div></div>' +
        flagButtons()) +
    '<div class="f" id="f-review-wrap"><label for="f-rev">' +
    (wl ? "Note" : "Review") +
    '</label><textarea id="f-rev" rows="3" placeholder="' +
    (wl ? "Why you want to watch it…" : "Add a review…") +
    '">' +
    esc(wl ? editor.draft.note : editor.draft.review) +
    "</textarea></div>" +
    (wl ? planFields() : "") +
    reviewFields(wl) +
    (wl ? "" : '<details class="more"' + (Object.keys(contextOf(editor.draft)).length ? " open" : "") + "><summary>Where and with whom</summary>" + contextFields() + "</details>") +
    (opts.again
      ? '<details class="more"><summary>Reveal previous rating and review</summary><p class="stars">' +
        stars(opts.again.rating) +
        '</p><p class="drev">' +
        esc(opts.again.review) +
        "</p></details>"
      : "") +
    gpHtml +
    '<details class="more" id="more"><summary>More details</summary>' +
    (wl ? seasonFields : "") +
    '<div class="f" id="f-run-w"><label for="f-run">Runtime (minutes)</label><input type="number" id="f-run" inputmode="numeric" min="1" max="1000" value="' +
    (editor.draft.runtime || "") +
    '"></div>' +
    '<div class="f"><span class="lab">Genres</span><div class="chips" id="g-chips"></div><input type="text" data-tin="genres" list="dl-genres" placeholder="Add another genre" autocomplete="off" aria-label="Add another genre"></div>' +
    tagField("cast") +
    tagField("directors") +
    tagField("countries") +
    tagField("languages") +
    "</details>" +
    '<div class="actions">' +
    (found
      ? '<button class="btn dng" data-act="delete" id="del" type="button">Delete</button>'
      : "<span></span>") +
    '<div class="grp">' +
    (found && !wl && found.watched
      ? '<button class="btn" data-act="again" type="button">Watched again</button>'
      : "") +
    (found && wl
      ? '<button class="btn" data-act="login-sheet" type="button">Log</button>'
      : "") +
    (!found && !wl
      ? '<button class="btn" data-act="save-wl" type="button">Save to watchlist</button>'
      : "") +
    '<button class="btn pri" data-act="save" type="button">Save</button></div></div>';
  $("#sheet").innerHTML = h;
  if (!wl) {
    const mode = $("#f-log-mode"), date = $("#f-date"), hint = $("#f-log-hint");
    const update = () => {
      const undated = mode.value === "watched";
      date.disabled = undated;
      date.required = !undated;
      date.closest("div").hidden = undated;
      hint.textContent = undated ? (found?.watched ? "This removes the date from this viewing only." : "Rate and review without creating a diary entry.") : "This viewing will appear in your dated Diary.";
      $("#sheet [data-act=save]").textContent = undated ? "Save to Watched" : "Save to Diary";
    };
    mode.addEventListener("change", () => {
      if (mode.value === "diary" && !date.value) date.value = today();
      update();
      paintTvLog();
    });
    update();
    wireTvLog();
  }
  const hide = $("#f-priv");
  if (hide) hide.onchange = () => { editor.draft.priv = hide.checked; };
  paintKind();
  paintRate();
  paintGenres();
  for (const k in TAGS) paintTags(k);
  paintFlags();
  paintSeasons();
  wireTags();
  if (wl) wirePlan($("#sheet"), editor.draft);
  else wireContext($("#sheet"), editor.draft);
  if (opts.restore) {
    $("#tag-entry").value = opts.restore.pendingTag || "";
    $("#tag-color").value = opts.restore.pendingColor || palette[0];
    for (const n of document.querySelectorAll("[data-tin]"))
      n.value = opts.restore.pendingInputs?.[n.dataset.tin] || "";
  }
  editor.draft._snap = opts.restore ? "recovered" : JSON.stringify(readForm());
  showSheet(opts.again || found ? null : "#f-title");
  autoFill();
}

function readForm() {
  const v = (id) => {
    const e = $(id);
    return e ? e.value.trim() : "";
  };
  return {
    ...personal(editor.draft),
    title: cleanName(v("#f-title")),
    year: v("#f-year"),
    watched: isTvStart() || $("#f-log-mode")?.value === "watched" ? "" : v("#f-date"),
    logMode: v("#f-log-mode"),
    episodeLog: editor.draft._logEpisode,
    episodeRequest: editor.draft._episode,
    runtime: v("#f-run"),
    review: v("#f-rev"),
    gp: PROMPTS.reduce((o, q) => {
      const x = $("#gp-" + q[0]);
      if (x && x.value.trim()) o[q[0]] = x.value.trim();
      return o;
    }, {}),
    kind: editor.draft.kind,
    tmdb: editor.draft.tmdb || 0,
    rating: editor.draft.rating,
    liked: editor.draft.liked,
    fav: !!editor.draft.fav,
    rewatch: editor.draft.rewatch,
    priv: !!editor.draft.priv,
    context: JSON.stringify([contextOf(editor.draft), planOf(editor.draft)]),
    ongoing: editor.draft.ongoing,
    status: editor.draft.status || "",
    prog: JSON.stringify([
      editor.draft.eps,
      editor.draft.epr,
      editor.draft.epd,
      editor.draft.eprev,
      editor.draft.sr,
      editor.draft.srev,
      editor.draft.sn,
    ]),
    sel: [...editor.draft.sel].sort((a, b) => a - b),
    genres: editor.draft.genres,
    cast: editor.draft.cast,
    castSource: editor.draft.castSource || "",
    directors: editor.draft.directors,
    countries: editor.draft.countries,
    languages: editor.draft.languages,
    originalLanguage: editor.draft.originalLanguage || "",
    pendingTag: v("#tag-entry"),
    pend: [...document.querySelectorAll("[data-tin]")].map((i) => i.value.trim()).join("|"),
  };
}

function paintKind() {
  paintHero();
  document
    .querySelectorAll("[data-kind-set]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.kindSet === editor.draft.kind)),
    );
  fieldVisible($("#f-seasons-w"), editor.draft.kind === "tv");
  fieldVisible($("#f-run-w"), editor.draft.kind === "film");
  // A show's year is filled in with its details, so it waits in More details.
  const year = $("#f-year-w"), date = $("#f-date-wrap"), tv = editor.draft.kind === "tv";
  if (year && tv === (year.parentElement === date.parentElement)) {
    if (tv) $("#more > summary").after(year);
    else date.before(year);
    year.classList.toggle("f", tv);
  }
  const sw = $("#f-status-w");
  if (sw) fieldVisible(sw, editor.draft.kind === "tv");
  paintStatus();
}

function paintStatus() {
  paintTvLog();
  document
    .querySelectorAll("[data-status]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.status === editor.draft.status)),
    );
}

function isTvStart(d = editor.draft) {
  return d?.kind === "tv" && !d.wl && d._tvStart && d.status === "watching";
}

function paintTvLog() {
  const d = editor.draft, panel = $("#tv-episode-log");
  if (!d || !panel) return;
  const watching = d.kind === "tv" && !d.wl && d.status === "watching", start = isTvStart(d);
  panel.hidden = !watching;
  $("#tv-log-now").checked = !!d._logEpisode;
  $("#tv-episode-fields").hidden = !d._logEpisode;
  $("#f-log-wrap").hidden = start;
  $("#f-date-wrap").hidden = start || $("#f-log-mode").value === "watched";
  $("#f-date-wrap").parentElement.hidden = start && d.kind === "tv";
  $("#f-show-rating").hidden = start;
  const seasonRatings = $("#editor-season-ratings");
  if (seasonRatings) seasonRatings.hidden = start;
  $("#f-review-wrap").hidden = start;
  $("#rate-l").textContent = d.kind === "tv" ? "Overall show rating" : "Rating";
  const save = $("#sheet [data-act=save]");
  save.textContent = start ? (d._logEpisode ? "Log episode & start watching" : "Start watching") :
    watching && d._logEpisode ? "Save & log episode" : $("#f-log-mode").value === "watched" ? "Save to Watched" : "Save to Diary";
  if (!watching || !d._logEpisode) return;
  // Follows the seasons above until someone chooses an episode.
  if (!d._pickedEpisode) Object.assign(d._episode, nextLogEpisode({ ...d, seasons: fmtSeasons(d.sel) }, episodesOf(d)));
  paintTvPick();
  loadTvList(d);
}

// Menus when the episode list is here, or boxes for the numbers.
function paintTvPick() {
  const d = editor.draft, req = d._episode, box = $("#tv-episode-pick"), seasons = (episodesOf(d)?.seasons || []).map(s => ({ n: s.n, eps: s.eps.filter(airedEp) })).filter(s => s.eps.length);
  const at = seasons.find(s => s.n === Number(req.season)), ep = at?.eps.find(x => x.e === Number(req.episode)), listed = !!ep;
  const field = (id, label, inner) => '<div><label for="tv-' + id + '">' + label + "</label>" + inner + "</div>";
  const menu = (id, options) => '<select id="tv-' + id + '">' + opts(options) + "</select>";
  const number = (id, max) => '<input id="tv-' + id + '" type="number" inputmode="numeric" min="1" max="' + max + '" step="1">';
  const html = listed ? field("season", "Season", menu("season", seasons.map(s => [s.n, "Season " + s.n]))) + field("episode", "Episode", menu("episode", at.eps.map(x => [x.e, x.e + (x.t && !hideEpisodes() ? " · " + x.t : "")])))
    : field("season", "Season", number("season", 60)) + field("episode", "Episode", number("episode", 500));
  // Left alone while it is the same, so a box being typed in keeps its place.
  if (box.drawn !== html) { box.drawn = html; box.innerHTML = html; }
  for (const k of ["season", "episode"]) {
    const input = $("#tv-" + k);
    if (input.value !== String(req[k])) input.value = req[k];
    input.oninput = () => {
      req[k] = input.value;
      d._pickedEpisode = true;
      if (listed && k === "season") req.episode = seasons.find(s => s.n === Number(req.season)).eps[0].e;
      paintTvPick();
      if (listed) $("#tv-" + k).focus();
    };
  }
  $("#tv-episode-name").textContent = seasons.length && !listed ? "That episode isn’t in the list for this show." : "";
}

// The list loads by itself once the show is known. Without it, the numbers still work.
const askedFor = new Set();
function loadTvList(d) {
  const id = d.tmdb || d.imdb;
  if (!id || askedFor.has(id) || episodesOf(d) || episodeHelp(d)) return;
  askedFor.add(id);
  loadEpisodes(d).then(() => {
    if (editor.draft !== d || (d.tmdb || d.imdb) !== id) return;
    const clean = JSON.stringify(readForm()) === d._snap;
    paintTvLog();
    paintSeasons();
    if (clean) d._snap = JSON.stringify(readForm());
  }, () => askedFor.delete(id)).catch(() => {});
}

function wireTvLog() {
  const d = editor.draft, req = d._episode;
  $("#tv-log-now").onchange = e => { d._logEpisode = e.target.checked; paintTvLog(); };
  for (const [id, key] of [["tv-episode-date", "date"], ["tv-episode-review", "review"]]) {
    const input = $("#" + id);
    input.value = req[key] ?? "";
    input.oninput = () => { req[key] = input.value; };
  }
  wireStars($("#tv-episode-rating"), req.rating, v => { req.rating = v; });
}

function paintFlags() {
  document
    .querySelectorAll("[data-flag]")
    .forEach((b) => b.setAttribute("aria-pressed", String(!!editor.draft[b.dataset.flag])));
}

function paintRate(preview = editor.draft.rating) {
  const r = $("#rate");
  if (!r) return;
  const prev = r.hasAttribute("aria-valuenow")
    ? Number(r.getAttribute("aria-valuenow"))
    : undefined;
  r.querySelectorAll(".st").forEach((s, i) => {
    const fill = Math.max(0, Math.min(1, preview - i));
    s.querySelector(".star-fill").style.width = fill * 100 + "%";
    s.classList.toggle("tracking", editor.rateDrag && fill > 0 && fill < 1);
    if (
      !editor.rateDrag &&
      prev !== undefined &&
      prev !== editor.draft.rating &&
      i === Math.ceil(editor.draft.rating) - 1
    )
      accent(s);
  });
  if (prev === editor.draft.rating) return;
  $("#rv").textContent = editor.draft.rating ? stars(editor.draft.rating) : "Not rated";
  r.setAttribute("aria-valuenow", editor.draft.rating);
  r.setAttribute(
    "aria-valuetext",
    editor.draft.rating ? editor.draft.rating + " out of 5 stars" : "Not rated",
  );
}

function setRate(v, preview) {
  editor.draft.rating = Math.min(5, Math.max(0, v));
  paintRate(preview);
}

function rateFromX(x) {
  const b = $("#rate").getBoundingClientRect(),
    f = Math.min(1, Math.max(0, (x - b.left) / b.width));
  return f * 5;
}

function paintGenres() {
  const extra = editor.draft.genres.filter((g) => !GENRES.includes(g));
  $("#g-chips").innerHTML =
    GENRES.map(
      (g) =>
        '<button type="button" class="c" aria-pressed="' +
        editor.draft.genres.includes(g) +
        '" data-g="' +
        esc(g) +
        '">' +
        esc(g) +
        "</button>",
    ).join("") +
    extra
      .map(
        (g) =>
          '<button type="button" class="c on x2" data-g="' +
          esc(g) +
          '" aria-label="Remove ' +
          esc(g) +
          '">' +
          esc(g) +
          "</button>",
      )
      .join("");
}

function paintTags(k) {
  const el = $("#t-" + k);
  if (el)
    el.innerHTML = (
      k === "cast" && !editor.draft.showCast ? editor.draft[k].slice(0, 8) : editor.draft[k]
    )
      .map(
        (c) =>
          '<button type="button" class="c on x2" data-t="' +
          k +
          '" data-v="' +
          esc(c) +
          '" aria-label="Remove ' +
          esc(c) +
          '">' +
          esc(c) +
          "</button>",
      )
      .join("");
  if (el && k === "cast" && editor.draft.cast.length > 8)
    el.insertAdjacentHTML(
      "beforeend",
      '<button class="plink" type="button" data-act="toggle-cast">' +
        (editor.draft.showCast
          ? "Show less"
          : "Edit all " + editor.draft.cast.length + " cast members") +
        "</button>",
    );
}

function commitInput(inp) {
  const k = inp.dataset.tin,
    v = inp.value;
  if (!v.trim()) return;
  v.split(",").forEach((p) => addUnique(editor.draft[k], k === "genres" ? canonGenre(p) : p));
  inp.value = "";
  if (k === "genres") paintGenres();
  else paintTags(k);
}

function commitAll() {
  document.querySelectorAll("[data-tin]").forEach(commitInput);
}

function buildOut(forceWl) {
  commitAll();
  if (!forceWl) completeDraftSeasons(editor.draft);
  const f = readForm(),
    wl = !!(forceWl || editor.draft.wl),
    y = parseInt(f.year, 10),
    rt = parseInt(f.runtime, 10);
  const starting = !wl && isTvStart();
  const tvp = !wl && f.kind === "tv",
    tvst = tvp ? editor.draft.status || "watching" : "";
  return {
    ...personal(editor.draft),
    ...(editor.draft.lbTitle && editor.draft.lbYear ? { lbTitle: editor.draft.lbTitle, lbYear: editor.draft.lbYear } : {}),
    id: editor.draft.id,
    title: f.title,
    kind: f.kind,
    year: y >= 1888 && y <= 2100 ? y : 0,
    watched: wl || starting ? "" : okDate(f.watched),
    rating: wl || starting ? 0 : f.rating,
    review: wl || starting ? "" : f.review,
    gp: wl ? {} : f.gp,
    note: wl ? f.review : editor.draft.note || "",
    genres: editor.draft.genres,
    cast: editor.draft.cast,
    castSource: editor.draft.castSource || "",
    directors: editor.draft.directors,
    countries: editor.draft.countries,
    languages: editor.draft.languages,
    originalLanguage: editor.draft.originalLanguage || "",
    liked: wl ? false : f.liked,
    fav: wl ? false : !!editor.draft.fav,
    ...(typeof editor.draft.priv === "boolean" ? { priv: editor.draft.priv } : {}),
    rewatch: wl ? false : f.rewatch,
    seasons: f.kind === "tv" ? fmtSeasons(editor.draft.sel) : "",
    status: tvst,
    ongoing: tvst === "watching",
    eps: tvp ? editor.draft.eps : {},
    sn: tvp ? editor.draft.sn : {},
    epr: tvp ? editor.draft.epr : {},
    ...(f.kind === "tv" ? { epd: tvp ? editor.draft.epd : {}, eprev: tvp ? editor.draft.eprev : {} } : {}),
    sr: tvp ? editor.draft.sr : {},
    srev: tvp ? editor.draft.srev : {},
    runtime: f.kind === "film" && rt > 0 ? rt : 0,
    wl: wl,
    ...(wl ? planOf(editor.draft) : contextOf(editor.draft)),
    focus: editor.draft.focus ?? 22,
    added: editor.draft.added || Date.now(),
    bd: editor.draft.bd || "",
    po: editor.draft.po || "",
    tmdb: editor.draft.tmdb || 0,
    imdb: editor.draft.imdb || "",
    ns: f.kind === "tv" ? editor.draft.ns || 0 : 0,
    availableSeasons: f.kind === "tv" ? seasonIds(editor.draft.availableSeasons) : [],
  };
}

async function doSave(asWl) {
  if ($("#tag-entry")?.value.trim()) $("#tag-add").click();
  let out = buildOut(asWl === true);
  if (!out.title) {
    toast("Add a title first.");
    $("#f-title").focus();
    return;
  }
  if (!out.wl && !isTvStart() && $("#f-log-mode")?.value === "diary" && !out.watched) {
    toast("Choose a viewing date, or save to Watched only.");
    $("#f-date").focus();
    return;
  }
  if (!out.wl && out.kind === "tv" && out.status === "watching" && editor.draft._new && !editor.draft.rewatch) {
    const pool = all(), key = keyer([...pool, out]);
    const active = pool.find(e => ["watching", "caught"].includes(e.status) && e.id !== out.id && key(e) === key(out));
    if (active) {
      showNotice('<p>You are already watching this show. Log your episode on the existing entry instead.</p><button class="btn pri" data-act="tv-existing" data-id="' + esc(active.id) + '">Continue watching</button>');
      return;
    }
    const saved = wlAll().find(e => key(e) === key(out));
    if (saved) out.id = saved.id;
  }
  if (!out.wl && out.kind === "tv" && out.status === "watching" && editor.draft._logEpisode) {
    const result = logTvEpisode(out, editor.draft._episode, episodesOf(out));
    if (result.error) { toast(result.error); return; }
    out = result.entry;
  }
  if (!out.wl && editor.draft._new && (!out.watched || !out.rewatch && !editor.draft.dupOk)) {
    const pool = all(),
      kf = keyer(pool.concat([out])),
      ex = pool
        .filter((x) => x.id !== out.id && kf(x) === kf(out))
        .sort((a, b) => b.watched.localeCompare(a.watched));
    if (ex.length && !out.watched) {
      toast("This title is already in Watched.");
      return;
    }
    if (ex.length) {
      showNotice(
        "<p>You’ve already logged <b>" +
          esc(out.title) +
          "</b> (last on " +
          (ex[0].watched ? fmtDate(ex[0].watched) : "an unknown date") +
          '). Is this a rewatch?</p><div class="nbtns"><button class="btn sm" data-act="keep">Cancel</button><button class="btn sm" data-act="dup-anyway">Save as new</button><button class="btn sm pri" data-act="dup-rewatch">Save as rewatch</button></div>',
      );
      return;
    }
  }
  if (out.wl && editor.draft._new) {
    const pool = wlAll(),
      kw = keyer(pool.concat([out]));
    if (pool.some((x) => x.id !== out.id && kw(x) === kw(out))) {
      showNotice("<p><b>" + esc(out.title) + "</b> is already on your watchlist.</p>");
      return;
    }
  }
  const btn = document.querySelector(asWl ? '[data-act="save-wl"]' : '[data-act="save"]');
  const before = structuredClone(appState.store);
  if (
    editor.draft.recovered &&
    editor.draft.u &&
    appState.store.entries.find((e) => e.id === editor.draft.id)?.u !== editor.draft.u
  ) {
    return showNotice(
      "<p>This entry changed since recovery. Copy your review before reopening it.</p>",
    );
  }
  const complete = saving(btn);
  if (saveEntry(out)) {
    complete(true);
    if (!out.wl && !!out.fav !== !!editor.draft._fav0) setFav(out, !!out.fav);
    offerUndo(before, "Entry saved");
    const starting = isTvStart(), episodeLogged = out.kind === "tv" && out.status === "watching" && editor.draft._logEpisode;
    closeEntryOrReturn();
    render();
    markCard(out.id);
    toast(out.wl ? "Added to your watchlist." : starting ? (episodeLogged ? "Episode logged · added to Continue Watching." : "Added to Continue Watching.") : episodeLogged ? "Episode logged." : out.watched ? "Saved to Diary." : "Saved to Watched.");
    if (episodeLogged) openCompletionChoice(out.id, { logged: true });
  } else {
    render();
    complete(false);
  }
}

async function askDelete() {
  const draft = editor.draft;
  if (!draft) return;
  const name = draft.title || "this entry", done = draft.wl ? "Remove" : "Delete";
  const yes = await ask(done + " " + name + (draft.wl ? " from your watchlist?" : "?"), draft.wl ? "" : "Other viewings and lists stay unchanged.", done);
  if (yes && editor.draft === draft) doDelete();
}

let deleting = false;

function doDelete() {
  if (deleting || !editor.draft) return;
  deleting = true;
  try {
    const w = editor.draft.wl;
    if (removeEntry(editor.draft.id)) {
      closeEntryOrReturn();
      render();
      toast(w ? "Removed from your watchlist." : "Deleted.");
    }
  } finally {
    deleting = false;
  }
}

function handleEditor(t, a) {
  if (!editor.draft) return;
  if (t.dataset.status) {
    if (editor.draft._tvStart && editor.draft.status !== "completed" && t.dataset.status === "completed") {
      editor.draft._beforeComplete = { seasons: fmtSeasons(editor.draft.sel), eps: structuredClone(editor.draft.eps), sn: { ...editor.draft.sn } };
    } else if (editor.draft._tvStart && editor.draft.status === "completed" && t.dataset.status !== "completed" && editor.draft._beforeComplete) {
      Object.assign(editor.draft, editor.draft._beforeComplete);
      editor.draft.sel = parseSeasons(editor.draft.seasons);
      delete editor.draft._beforeComplete;
    }
    editor.draft.status = t.dataset.status;
    editor.draft.ongoing = editor.draft.status === "watching";
    editor.draft._completeSeasons = editor.draft.status === "completed";
    if (!editor.draft._completeSeasons) editor.draft._autoSeasons = [];
    paintStatus();
    paintSeasons();
    return bump(t);
  }
  if (a === "tv-existing") { closeEntryOrReturn(); return openEpisodeLog(t.dataset.id); }
  if (a === "save-wl") return doSave(true);
  if (a === "save") return doSave();
  if (a === "delete") return askDelete();
  if (a === "search") return doSearch();
  if (a === "pick-res") return pickResult(+t.dataset.i);
  if (a === "dup-rewatch") {
    editor.draft.rewatch = true;
    return doSave();
  }
  if (a === "dup-anyway") {
    editor.draft.dupOk = true;
    return doSave();
  }
  if (a === "clear-rate") return setRate(0);
  if (a === "again") {
    if (JSON.stringify(readForm()) !== editor.draft._snap)
      return showNotice("<p>Save or discard your changes first, then choose Watched again.</p>");
    const src = entryById(editor.draft.id, false);
    if (!src) return;
    return openEntryWithCollectionReturn(() => src.kind === "tv" && ["watching", "caught"].includes(src.status) ? openEpisodeLog(src.id) : openSheet(null, { again: src }));
  }
  if (a === "login-sheet") {
    if (JSON.stringify(readForm()) !== editor.draft._snap)
      return showNotice("<p>Save or discard your changes first, then choose Log.</p>");
    const src = entryById(editor.draft.id, true);
    if (!src) return;
    return openEntryWithCollectionReturn(() => openSheet(null, { fromWl: src }));
  }
  if (t.dataset.kindSet) {
    editor.draft.kind = t.dataset.kindSet;
    paintKind();
    paintSeasons();
    refreshSeasons(editor.draft);
    return bump(t);
  }
  if (t.dataset.flag) {
    editor.draft[t.dataset.flag] = !editor.draft[t.dataset.flag];
    paintFlags();
    if (t.dataset.flag === "rewatch") return bump(t);
    return accent(t, editor.draft[t.dataset.flag]);
  }
  if (t.dataset.s) {
    const n = +t.dataset.s, draft = editor.draft;
    const toggle = () => {
      if (editor.draft !== draft) return;
      if (!draft.wl) {
        const was = draft.sel.has(n), patch = seasonTogglePatch(draft, n, episodesOf(draft));
        if (!patch) return;
        if (was) {
          if (draft.status === "completed") { draft._logEpisode = false; delete draft._beforeComplete; }
          resumeIncomplete(draft);
        }
        Object.assign(draft, patch);
        draft.sel = parseSeasons(patch.seasons);
        paintStatus();
      } else if (draft.sel.has(n)) {
        draft.sel.delete(n);
        delete draft.sn[String(n)];
        clearSeasonDates(draft, n);
      } else {
        draft.sel.add(n);
        delete draft.eps[String(n)];
        delete draft.sn[String(n)];
      }
      paintSeasons();
      return accent(t, draft.sel.has(n));
    };
    if (!draft.wl && draft.sel.has(n) && datedInSeason(draft, n))
      return ask("Mark season " + n + " unwatched?", "This removes its episode viewing dates when you save. Season ratings and reviews are kept.", "Mark unwatched").then(ok => { if (ok && draft.sel.has(n)) toggle(); });
    return toggle();
  }
  if (t.dataset.sMore) {
    editor.draft.manualCount = $("#s-chips").querySelectorAll("[data-s]").length + 1;
    return paintSeasons();
  }
  if (t.dataset.g !== undefined) {
    const g = t.dataset.g,
      i = editor.draft.genres.indexOf(g);
    if (i >= 0) editor.draft.genres.splice(i, 1);
    else editor.draft.genres.push(g);
    return paintGenres();
  }
  if (t.dataset.t) {
    const k = t.dataset.t;
    editor.draft[k] = editor.draft[k].filter((c) => c !== t.dataset.v);
    return paintTags(k);
  }
  return false;
}

export {
  commitInput,
  handleEditor,
  openSheet,
  paintGenres,
  paintKind,
  paintStatus,
  paintTags,
  rateFromX,
  readForm,
  setRate,
};
