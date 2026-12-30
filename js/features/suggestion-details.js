import { tool, trail } from "../components/dialog.js";
import { closeSheet, saveTrail, trailBack, openEntryWithCollectionReturn } from "../components/sheets.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { editor } from "../core/state.js";
import { candidateTitle, libraryMatch } from "../core/title-candidates.js";
import { knownLocation } from "../core/title-location.js";
import { request } from "../services/discovery-requests.js";
import { detailsFrom } from "../services/tmdb.js";
import { countTo } from "../core/feedback.js";
import { addWl } from "./metadata.js";
import { badge, match, profile, rememberChoice } from "./discovery-taste.js";
import { openCandidateLog } from "./candidate-actions.js";
import { openDetail } from "./title-details.js";

const path = c => (c.kind === "tv" ? "/tv/" : "/movie/") + (c.tmdb || c.id);
const live = ctx => editor.sheetKind === "detail" && editor.suggestion === ctx;

export function suggestionInfo(input, opts = {}) {
  const c = { ...input, id: Number(input.tmdb || input.id) || 0, genres: input.genres || [], ov: input.ov || "" };
  const lookup = opts.lookup || (value => libraryMatch(value, raw()));
  const known = lookup(c);
  const ctx = { input, opts, lookup, candidate: c, metadata: {}, preview: !known,
    taste: opts.recommendations === false ? null : profile(), collection: null };
  const origin = document.activeElement;
  if (tool.open) tool.close();
  if (["detail", "person", "collection"].includes(editor.sheetKind)) saveTrail();
  openDetail(known?.id, { suggestion: ctx, source: origin?.closest("#tools") ? null : origin });
}

function explanation(ctx, value) {
  return value ? badge(value) + " " + esc(value.reasons.join(" · ")) +
    '<p class="hint">Estimated from your ratings and feedback, not a predicted star rating.</p>' : "";
}

export function recommendationMarkup(ctx) {
  if (!ctx) return "";
  const c = ctx.candidate;
  const feedback = c.id && ctx.opts.feedback !== false;
  const info = ctx.taste ? explanation(ctx, c.match || match(c, ctx.taste, c.reason || "")) : "";
  return '<div id="match-info">' + info + '</div>' + (feedback ?
    '<details class="disc-feedback"><summary>Recommendation feedback</summary><div class="frow">' +
    [["more","More like this"],["hide","Not interested"],["watched","Already watched (hide only)"],["later","Remind me in 7 days"],["series","Hide this collection"]]
      .map(([a,label]) => '<button type="button" class="chip" data-act="suggestion-feedback" data-feedback="' + a + '"' +
        (a === "series" && !ctx.collection?.id ? " hidden" : "") + '>' + label + '</button>').join("") +
    '<p class="hint">Feedback does not change your diary or watchlist.</p></div></details>' : "") +
    (ctx.opts.repeat ? '<div class="frow"><button type="button" class="btn" data-act="suggestion-repeat">Another pick</button></div>' : "");
}

export function previewActions() {
  return '<div class="actions one-line suggestion-actions"><div class="lgrp"><button type="button" class="btn" data-act="d-list">+ List</button></div>' +
    '<div class="grp"><button type="button" class="btn" data-act="suggestion-add">+ Watchlist</button>' +
    '<button type="button" class="btn" data-act="suggestion-watched">+ Watched</button>' +
    '<button type="button" class="btn pri" data-act="suggestion-log">Log title</button></div></div>';
}

export function suggestionListItem(ctx, entry) {
  if (!ctx?.preview) return entry;
  const c = ctx.candidate;
  return { ...entry, ...candidateTitle(c), releaseDate: c.date || c.releaseDate, gids: c.gids, adult: c.adult };
}

export function updateSuggestion(ctx, d) {
  if (!ctx || !live(ctx)) return;
  const c = ctx.candidate, meta = detailsFrom(d, c.kind === "tv");
  ctx.metadata = meta;
  Object.assign(c, knownLocation(meta), {
    genres: meta.genres.length ? meta.genres : c.genres,
    gids: Array.isArray(d.genres) ? d.genres.map(g => g.id) : c.gids,
    adult: typeof d.adult === "boolean" ? d.adult : c.adult,
    date: d.release_date || d.first_air_date || c.date,
    po: meta.po || c.po, backdrop: meta.bd || c.backdrop,
    year: meta.year || c.year, ov: String(d.overview || c.ov),
    va: Number(d.vote_average) || c.va
  });
  ctx.collection = d.belongs_to_collection;
  const series = $("#sheet [data-feedback='series']");
  if (series) series.hidden = !ctx.collection?.id;
  const summary = $("#match-info");
  if (!ctx.taste || !summary) return;
  const explain = seeds => {
    if (!live(ctx) || !summary.isConnected) return;
    const value = match(c, ctx.taste, c.reason || "", d, seeds);
    summary.innerHTML = explanation(ctx, value);
    countTo(summary.querySelector(".match-badge"), c.match?.score, "--panel-time");
  };
  explain([]);
  if (ctx.taste.seeds.length) Promise.all(ctx.taste.seeds.map(e => request(path(e), { append_to_response: "keywords" }).catch(() => ({})))).then(explain).catch(() => {});
}

function finish(ctx, action, extra = {}) {
  if (trail.length) trailBack();
  else closeSheet();
  const { opts, input } = ctx;
  if (opts.remove && action !== "more" && action !== "list") opts.remove(input, extra.parts, action === "add");
  else if (opts.redraw) opts.redraw(action);
  else render();
  if (action === "more") toast("More like this in your next recommendations.");
}

async function feedback(ctx, button) {
  const action = button.dataset.feedback, extra = {};
  if (action === "later") extra.until = Date.now() + 7 * 86400000;
  if (action === "series") {
    if (!ctx.collection?.id) return;
    button.disabled = true;
    try {
      const d = await request("/collection/" + ctx.collection.id);
      if (!d.parts?.length) throw Error();
      extra.parts = d.parts.map(x => "film" + x.id);
      extra.title = ctx.collection.name || ctx.candidate.title;
    } catch { toast("Couldn’t load the collection."); return; }
    finally { button.disabled = false; }
    if (!live(ctx) || !button.isConnected) return;
  }
  if (rememberChoice(ctx.candidate, action, extra)) finish(ctx, action, extra);
}

export function handleSuggestionDetail(t, a) {
  const ctx = editor.suggestion;
  if (!ctx || !live(ctx) || !a?.startsWith("suggestion-")) return false;
  const { opts, candidate: c, metadata } = ctx;
  if (a === "suggestion-add") {
    if (ctx.lookup(c)) return toast("Already in your library.");
    if (!(opts.add ? opts.add(c, metadata) : addWl(c, { undo: !trail.length }))) return;
    finish(ctx, "add"); return toast("Added to Watchlist.");
  }
  if (a === "suggestion-log" || a === "suggestion-watched") {
    if (a === "suggestion-log" && opts.openLog) return opts.openLog(c, metadata);
    return openEntryWithCollectionReturn(() => openCandidateLog(c, metadata, { watchedOnly: a === "suggestion-watched" }));
  }
  if (a === "suggestion-repeat") { closeSheet(); return opts.repeat?.(); }
  if (a === "suggestion-feedback") return feedback(ctx, t);
  return false;
}
