import { locationFromResult, locationText } from "../core/title-location.js";
import { fallbackQueries, rankSearchRows, searchRelevance } from "../core/discover-search-ranking.js";
import { IMG, TAGS } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { cleanName, yearOf } from "../core/format.js";
import { seasonInfo } from "../core/season-data.js";
import { editor } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { paintGenres, paintKind, paintTags } from "./review-editor.js";
import { paintSeasons, refreshSeasons } from "./seasons.js";
import { detailsFrom, tmdb } from "../services/tmdb.js";
import { canLookUp, lookupHelp } from "../services/film-access.js";

let searchSeq = 0;

async function doSearch() {
  if (!editor.draft) return;
  clearTimeout(editor.searchTimer);
  const note = $("#fill-note"),
    box = $("#results"),
    title = cleanName($("#f-title").value);
  if (!title) {
    note.textContent = "Enter a title first.";
    return;
  }
  if (!canLookUp()) {
    note.textContent = lookupHelp();
    return;
  }
  const d0 = editor.draft,
    my = ++searchSeq,
    btn = document.querySelector('[data-act="search"]');
  btn.disabled = true;
  note.textContent = "Searching…";
  box.innerHTML = '<div class="skel" aria-hidden="true"></div>';
  try {
    const yr = parseInt($("#f-year").value, 10),
      j = await tmdb("/search/multi", { query: title, include_adult: "false" });
    if (editor.draft !== d0 || my !== searchSeq) return;
    const media = rows => (rows || []).filter(r => r.media_type === "movie" || r.media_type === "tv");
    let results = media(j.results);
    // Typo/spacing suggestions are only offered to the user, never auto-saved.
    if (!results.some(r => searchRelevance(title, r) >= 4 && (!yr || yearOf(r) === yr))) {
      for (const query of fallbackQueries(title)) {
        const extra = await tmdb("/search/multi", { query, include_adult: "false" }).catch(() => ({}));
        if (editor.draft !== d0 || my !== searchSeq) return;
        if (cleanName($("#f-title").value) !== title) { btn.disabled = false; box.replaceChildren(); note.textContent = "Search again for the updated title."; return; }
        results.push(...media(extra.results).filter(r => searchRelevance(title, r) > 0));
      }
    }
    editor.results = rankSearchRows(title, results);
    if (yr) editor.results.sort((a, b) =>
      (yearOf(b) === yr && searchRelevance(title, b) > 0) -
      (yearOf(a) === yr && searchRelevance(title, a) > 0));
    editor.results = editor.results.slice(0, 8);
    note.textContent = editor.results.length
      ? "Tap the right one."
      : "No matches. Add the details by hand.";
    box.innerHTML = editor.results
      .map(
        (r, i) =>
          '<button type="button" class="res" data-act="pick-res" data-i="' +
          i +
          '">' +
          (safeImg(r.poster_path)
            ? '<img alt="" loading="lazy" src="' + IMG + "w92" + r.poster_path + '">'
            : '<span class="nopost"></span>') +
          "<span><b>" +
          esc(r.title || r.name) +
          "</b><small>" +
          (yearOf(r) || "Year unknown") +
          " · " +
          (r.media_type === "tv" ? "TV" : "Film") +
          (locationText(locationFromResult(r)) ? " · " + esc(locationText(locationFromResult(r))) : "") +
          "</small></span></button>",
      )
      .join("");
  } catch (e) {
    if (editor.draft === d0 && my === searchSeq) {
      box.replaceChildren();
      note.textContent = (e && e.message) || "Search failed.";
    }
  }
  if (editor.draft === d0 && my === searchSeq) btn.disabled = false;
}

let selectionSeq = 0;

async function pickResult(i) {
  const r = editor.results[i];
  if (!r || !editor.draft) return;
  const d0 = editor.draft,
    seq = ++selectionSeq;
  const note = $("#fill-note");
  note.textContent = "Loading details…";
  try {
    const tv = r.media_type === "tv",
      d = await tmdb("/" + (tv ? "tv" : "movie") + "/" + r.id, {
        append_to_response: tv ? "credits,aggregate_credits,external_ids" : "credits,external_ids",
      });
    if (editor.draft !== d0 || seq !== selectionSeq) return;
    const o = detailsFrom(d, tv);
    editor.draft.kind = o.kind;
    editor.draft.tmdb = o.tmdb;
    editor.draft.imdb = o.imdb;
    editor.draft.bd = o.bd;
    editor.draft.po = o.po;
    editor.draft.ns = o.ns;
    $("#f-title").value = o.title;
    if (o.year) $("#f-year").value = o.year;
    if (o.runtime) $("#f-run").value = o.runtime;
    editor.draft.genres = o.genres;
    editor.draft.cast = o.cast;
    editor.draft.castSource = o.castSource;
    editor.draft.showCast = false;
    editor.draft.directors = o.directors;
    editor.draft.countries = o.countries;
    editor.draft.languages = o.languages;
    editor.draft.originalLanguage = o.originalLanguage;
    $("#results").innerHTML = "";
    editor.results = [];
    editor.draft.availableSeasons = [];
    editor.draft.manualCount = 1;
    if (tv && !seasonInfo(editor.draft, d)) refreshSeasons(editor.draft, true);
    paintKind();
    paintGenres();
    for (const k in TAGS) paintTags(k);
    paintSeasons();
    $("#more").open = true;
    note.textContent = "Filled in from TMDB. Check the details before saving.";
  } catch (e) {
    if (editor.draft === d0 && seq === selectionSeq)
      note.textContent = (e && e.message) || "Couldn’t load that title.";
  }
}

export { doSearch, pickResult };
