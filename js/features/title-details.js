import { contextText, PRIORITIES } from "../core/viewing-context.js";
import { suggestionPreview } from "../core/suggestion-preview.js";
import { handleSuggestionDetail, previewActions, recommendationMarkup, suggestionListItem, updateSuggestion } from "./suggestion-details.js";
import { refreshTitleFranchises } from "./franchise-integrations.js";
import { refreshTitleCollection } from "./collection-integrations.js";
import { fillLocation, locationFromResult } from "../core/title-location.js";
import { aboutMarkup, aboutNote, fold, foldBody, forgetFolds, keepFolds, setNote } from "../components/detail-folds.js";
import { barMarks, markLabel, markPills } from "../components/viewing-marks.js";
import { isPrivate } from "../core/profile.js";
import { dimensions } from "../core/review-data.js";
import { reviewActs } from "./review-talk.js";
import { reviewActions } from "../components/finishing.js";
import { accent } from "../components/review-motion.js";
import { trail } from "../components/dialog.js";
import { stars } from "../components/ratings.js";
import {
  clearNotice,
  closeSheet,
  openEntryWithCollectionReturn,
  sBody,
  saveTrail,
  showNotice,
  showSheet,
} from "../components/sheets.js";
import { toast } from "../components/toast.js";
import { IMG, PROMPTS } from "../core/constants.js";
import { creditsFor, needsCast, updateCast } from "../core/credits.js";
import { $, bump, esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { entryById, libraryDomains, norm, raw } from "../core/library.js";
import { seenCheck } from "../core/title-identity.js";
import { handpickedLists } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState, editor } from "../core/state.js";
import { STATUS } from "../core/validation.js";
import { hideEpisodes, hideStories, synopsis } from "../core/spoilers.js";
import { isFav, setFav } from "./favourites.js";
import { addToList, newList } from "./list-editor.js";
import { epProgress } from "./progress.js";
import { openSheet } from "./review-editor.js";
import { compareViews, scoreBreakdown, tagPills } from "./review-fields.js";
import { queueRelated } from "./similar-titles.js";
import { episodesOf, hasEpisodes } from "../services/episodes.js";
import { scorePath, showPublicScore } from "../services/scores.js";
import { regionCode, showProviders } from "../services/streaming.js";
import { mediaDetails } from "../services/tmdb.js";
import { saveEntry } from "../services/writes.js";
import { statNote } from "../stats/charts.js";
import { showTitleFriends } from "./title-friends.js";
import { canLookUp } from "../services/film-access.js";

/* ---------- detail view ---------- */
function tvBlock(e) {
  if (e.kind !== "tv" || e.wl) return "";
  const id2 = esc(e.id);
  let h =
    '<div class="f"><span class="lab">Status</span><div class="toggles">' +
    Object.keys(STATUS)
      .map(
        (k) =>
          '<button type="button" class="tg" data-act="d-status" data-v="' +
          k +
          '" data-id="' +
          id2 +
          '" aria-pressed="' +
          (e.status === k) +
          '">' +
          STATUS[k] +
          "</button>",
      )
      .join("") +
    "</div></div>";
  const data = episodesOf(e);
  if (data) {
    const pr = epProgress(e, data);
    if (pr.t)
      h +=
        '<div class="f"><div class="bar" role="img" aria-label="' +
        pr.w +
        " of " +
        pr.t +
        ' episodes watched"><i style="width:' +
        Math.round((pr.w / pr.t) * 100) +
        '%"></i></div><p class="dmeta" style="margin-top:6px">' +
        pr.w +
        " of " +
        pr.t +
        " episodes" +
        (pr.next
          ? " · Next: S" +
            pr.next.s +
            " E" +
            pr.next.e +
            (pr.next.t && !hideEpisodes() ? " “" + esc(pr.next.t) + "”" : "")
          : " · Caught up") +
        "</p></div>";
  } else if (hasEpisodes(e))
    h += '<p class="dmeta">Open Episodes to load the episode list and track progress.</p>';
  const ks = [...new Set(Object.keys(e.sr).concat(Object.keys(e.srev)))].sort((a, b) => a - b);
  if (ks.length)
    h +=
      '<div style="margin:8px 0">' +
      ks
        .map(
          (k) =>
            '<div class="dr"><span>Season ' +
            k +
            "</span><p>" +
            (e.sr[k] ? '<span class="stars">' + stars(e.sr[k]) + "</span> " : "") +
            esc(e.srev[k] || "") +
            "</p></div>",
        )
        .join("") +
      "</div>";
  return h;
}

function detailMeta(e) {
  return [e.kind === "tv" ? "TV" + (e.seasons ? " · " + e.seasons : e.ns ? " · " + e.ns + (e.ns === 1 ? " season" : " seasons") : "") : "Film",
    e.year || "", e.runtime ? e.runtime + " min" : ""].filter(Boolean).join(" · ");
}
// photos: the cast from TMDB, once it has loaded.
function paintAbout(e, box, photos) {
  const html = aboutMarkup(e, photos);
  foldBody(box).innerHTML = html;
  setNote(box, aboutNote(e));
  box.hidden = !html;
}
// Like and favourite change in place, so nothing else on the panel moves.
function paintMarks(e, act, on) {
  const button = $('#sheet [data-act="' + act + '"]');
  button.setAttribute("aria-pressed", String(on));
  button.setAttribute("aria-label", markLabel(act, on));
  button.title = markLabel(act, on);
  $("#detail-pills").innerHTML = pillsMarkup(e);
  accent(button, on);
}
const pillsMarkup = (e, preview = false) => [
  e.wl ? "On your watchlist" : "",
  ...(e.wl ? [] : markPills(e, !preview && isFav(e))),
  ...contextText(e),
  e.wl && e.prio ? PRIORITIES[e.prio] + " priority" : "",
  e.wl && e.upnext ? "Up next" : "",
].filter(Boolean).map((x) => "<span>" + esc(x) + "</span>").join("");

function historyMarkup(e, hist) {
  return hist.map((x) =>
    '<button type="button" class="hrow" data-act="d-hist" data-id="' + esc(x.id) + '"><b>' + esc(fmtDate(x.watched) || "Undated") + "</b>" +
    (x.rating ? '<span class="stars">' + stars(x.rating) + "</span>" : "") +
    (x.rewatch ? "<span>↻</span>" : "") +
    (x.id === e.id ? "<small>shown above</small>" : "") +
    (x.review ? "<small>" + esc(x.review.slice(0, 90)) + (x.review.length > 90 ? "…" : "") + "</small>" : "") + "</button>").join("") +
    (hist.length > 1 ? '<button type="button" class="btn sm" id="compare-views">Compare viewings</button>' : "");
}

function openDetail(id, opts) {
  opts = opts || {};
  const ctx = Object.hasOwn(opts, "suggestion") ? opts.suggestion :
    (editor.sheetKind === "detail" && editor.detail?.id === id ? editor.suggestion : null);
  const preview = !!ctx?.preview;
  const e = preview ? suggestionPreview(ctx.candidate, ctx.metadata) : entryById(id);
  if (!e) return;
  const re =
      editor.sheetKind === "detail" &&
      editor.detail &&
      editor.detail.id === e.id &&
      $("#sheet").classList.contains("on"),
    keep = re ? sBody().scrollTop : 0;
  if (!editor.sheetKind) {
    editor.lastFocus = opts.source?.isConnected ? opts.source : document.activeElement;
    trail.length = 0;
    forgetFolds();
  }
  editor.detail = e;
  editor.suggestion = ctx;
  editor.sheetKind = "detail";
  const p = e.bd || e.po,
    img = p ? " style=\"--img:url('" + IMG + (e.bd ? "w780" : "w500") + p + "')\"" : "";
  const domains = libraryDomains(), kf = domains.key,
    hist = preview || e.wl ? [] : (domains.history.get(kf(e))?.viewings || []);
  const text = e.wl ? e.note : e.review,
    id2 = esc(e.id);
  const sec = (label, body) =>
    body
      ? '<section class="dsec">' +
        (label ? '<span class="lab">' + label + "</span>" : "") +
        body +
        "</section>"
      : "";
  const scores = !preview && !e.wl ? scoreBreakdown(e) : "";
  const refl =
    !e.wl && Object.keys(e.gp).length
      ? PROMPTS.filter((q) => e.gp[q[0]])
          .map(
            (q) =>
              '<p class="dmeta" style="margin:10px 0 0">' +
              q[1] +
              '</p><p class="drev" style="margin-top:2px">' +
              esc(e.gp[q[0]]) +
              "</p>",
          )
      : [];
  let h =
    '<h2 class="dh"><span id="sh-title" class="sr">Details</span><button class="x" data-act="close" aria-label="Close">×</button></h2><div id="notice"></div>' +
    '<div class="hero tall' +
    (p ? "" : " noimg") +
    '"' +
    img +
    '><div class="hero-t"><div><b>' +
    esc(e.title) +
    '</b><div class="hero-info"><small class="hero-m">' +
    esc(detailMeta(e)) +
    '</small><span class="public-score" role="status">' +
    (preview && Number(ctx.candidate.va) > 0 ? "TMDB <strong>" + Number(ctx.candidate.va).toFixed(1) + "/10</strong>" : e.tmdb && canLookUp() ? "TMDB …" : "TMDB · Unavailable") +
    "</span></div></div></div></div>" +
    (preview || e.wl
      ? ""
      : '<div class="drate">' +
        (e.rating
          ? '<span class="stars big" aria-label="' +
            e.rating +
            ' out of 5">' +
            stars(e.rating) +
            "</span>"
          : '<span class="dmeta">Not rated</span>') +
        (e.watched ? '<span class="dmeta">' + esc(fmtDate(e.watched)) + "</span>" : '<span class="dmeta">Watched · No log date</span>') +
        "</div>") +
    '<div class="pills" id="detail-pills">' + pillsMarkup(e, preview) + "</div>" +
    (e.kind === "film" && e.tmdb ? '<div class="detail-collection" id="detail-collection" hidden></div>' : "") +
    '<div id="detail-franchises" class="franchise-member-links" hidden></div>' +
    sec("", e.tags.length ? '<div class="frow">' + tagPills(e) + "</div>" : "") +
    sec("", preview ? "" : tvBlock(e)) +
    sec(
      e.wl ? "Your note" : "Your review",
      text ? '<p class="drev" id="entry-review">' + esc(text) + "</p>" + (e.wl || preview || isPrivate(e) ? "" : reviewActs(null, e.id)) : "",
    ) +
    sec(
      "Watchlist note",
      !e.wl && e.note ? '<p class="drev" id="entry-note">' + esc(e.note) + "</p>" : "",
    ) +
    recommendationMarkup(ctx) +
    '<div class="dfolds">' +
    (scores ? fold("d-scores", "Detailed ratings", dimensions.filter((k) => e.scores[k]).map((k) => k + " " + e.scores[k]).join(", "), scores) : "") +
    (refl.length ? fold("d-reflections", "Reflections", refl.length + (refl.length === 1 ? " answer" : " answers"), refl.join("")) : "") +
    (hist.length > 1 || (!e.watched && hist.length) ? fold("d-history", "Viewing history", hist.length + (hist.length === 1 ? " viewing" : " viewings"), historyMarkup(e, hist)) : "") +
    fold("detail-friends", "Friends", "", "", { hidden: true }) +
    fold("detail-about", "About", aboutNote(e), aboutMarkup(e), { hidden: !aboutMarkup(e) }) +
    (e.tmdb && canLookUp()
      ? fold("d-prov", "Where to watch", "Checking…", "") + fold("d-similar", "Similar titles", "Matched by cast, series and theme", "")
      : "") +
    "</div>";
  h += preview ? previewActions() :
    '<div class="actions one-line"><div class="lgrp"><button class="btn" data-act="d-list" data-id="' +
    id2 +
    '" type="button" aria-label="Add to list" title="Add to list"><span>+<span class="bar-word"> List</span></span></button>' +
    (e.wl
      ? ""
      : barMarks(e, isFav(e))) +
    '</div><div class="grp">' +
    (e.wl
      ? (ctx ? '<button class="btn" data-act="suggestion-watched" type="button">+ Watched</button>' : '') + '<button class="btn" data-act="d-edit" data-id="' +
        id2 +
        '" type="button">Edit</button><button class="btn pri" data-act="d-log" data-id="' +
        id2 +
        '" type="button">Log it</button>'
      : (hasEpisodes(e)
          ? '<button class="btn" data-act="eps" type="button">Episodes</button>'
          : "") +
        '<button class="btn" data-act="d-again" data-id="' +
        id2 +
        '" type="button">' + (e.watched ? "Rewatch" : '<span>Log<span class="bar-word"> a viewing</span></span>') + '</button><button class="btn pri" data-act="d-edit" data-id="' +
        id2 +
        '" type="button">Edit</button>') +
    "</div></div>";
  $("#sheet").innerHTML = h;
  showSheet(opts.refocus || null, re);
  keepFolds(sBody(), e.tmdb ? e.kind + e.tmdb : e.id);
  if ($("#compare-views")) $("#compare-views").onclick = () => compareViews(hist);
  const hero = $("#sheet .hero");
  hero.classList.add("detail-cover");
  hero.style.setProperty("--fy", e.focus + "%");
  if (e.po)
    hero
      .querySelector(".hero-t")
      .insertAdjacentHTML(
        "afterbegin",
        '<img class="detail-poster" alt="" src="' + IMG + "w185" + e.po + '">',
      );
  if (trail.length)
    hero.insertAdjacentHTML(
      "afterbegin",
      '<button class="btn sm go-back" data-new="back">‹ Back</button>',
    );
  if (e.tmdb && canLookUp()) {
    hero.insertAdjacentHTML("afterend", '<div id="detail-extra"></div>');
  }
  reviewActions($("#entry-review"), e.wl ? "note" : "review");
  reviewActions($("#entry-note"), "note");
  if (re) sBody().scrollTop = keep;
  if (opts.refocus) {
    const focus = $(opts.refocus);
    bump(focus);
  }
  refreshTitleCollection();
  refreshTitleFranchises();
  if ($("#detail-extra")) enhanceDetail(e);
  if (e.tmdb && canLookUp()) showProviders(e);
  void showTitleFriends(e);
  if (preview && !$("#detail-extra") && ctx.candidate.ov) hero.insertAdjacentHTML("afterend", synopsis(ctx.candidate.ov, storyCovered(e)));
}

const storyCovered = (e) => hideStories() && !seenCheck(raw())(e);
function trailerLink(d) {
  const clips = (d.videos?.results || [])
    .filter((v) => v.site === "YouTube" && /^[\w-]{11}$/.test(v.key) && v.type === "Trailer")
    .sort((a, b) => Number(b.official) - Number(a.official));
  return clips.length
    ? '<a class="btn sm" href="https://www.youtube.com/watch?v=' +
        clips[0].key +
        '" target="_blank" rel="noopener noreferrer">▷ Trailer ↗</a>'
    : "";
}

async function enhanceDetail(e) {
  const box = $("#detail-extra"),
    about = $("#detail-about"),
    score = $("#sheet .public-score");
  const ctx = editor.suggestion, preview = !!ctx?.preview;
  const initialOverview = preview ? synopsis(ctx.candidate.ov, storyCovered(e)) : "";
  const live = () => box.isConnected && editor.sheetKind === "detail" && editor.detail === e;
  box.innerHTML = initialOverview + statNote("Loading title information…");
  try {
    const d = await mediaDetails(scorePath(e));
    if (!live()) return;
    updateSuggestion(ctx, d);
    if (preview) {
      Object.assign(e, suggestionPreview(ctx.candidate, ctx.metadata));
      const hero = $("#sheet .hero"), p = e.bd || e.po;
      hero.classList.toggle("noimg", !p);
      if (p) hero.style.setProperty("--img", "url('" + IMG + (e.bd ? "w780" : "w500") + p + "')");
      const poster = hero.querySelector(".detail-poster");
      if (poster && e.po) poster.src = IMG + "w185" + e.po;
      else if (e.po) hero.querySelector(".hero-t").insertAdjacentHTML("afterbegin", '<img class="detail-poster" alt="" src="' + IMG + "w185" + e.po + '">');
      hero.querySelector(".hero-t b").textContent = e.title;
      hero.querySelector(".hero-m").textContent = detailMeta(e);
    }
    refreshTitleCollection();
    refreshTitleFranchises();
    const locMeta = locationFromResult(d);
    const locEntry = { ...e };
    fillLocation(locEntry, locMeta);
    if (!preview && live()) {
      const current = appState.store.entries.find((x) => x.id === e.id);
      if (current && Number(current.u || 0) === e.u) {
        const next = norm(current);
        const locationChanged = fillLocation(next, locMeta);
        const castChanged = needsCast(e) && updateCast(next, creditsFor(d, e.kind === "tv"));
        if ((locationChanged || castChanged) && saveEntry(next)) {
          Object.assign(e, next, {
            u: appState.store.entries.find((x) => x.id === e.id).u,
          });
          render();
        }
      }
    }
    showPublicScore(e, score, d);
    const region = regionCode(),
      cert =
        e.kind === "tv"
          ? d.content_ratings?.results?.find((x) => x.iso_3166_1 === region)?.rating
          : d.release_dates?.results
              ?.find((x) => x.iso_3166_1 === region)
              ?.release_dates?.find((x) => x.certification)?.certification;
    box.innerHTML =
      '<div class="frow">' +
      (cert ? '<span class="tag">' + esc(region + " " + cert) + "</span>" : "") +
      trailerLink(d) +
      (preview ? "" : '<button class="btn sm" data-new="art">Change artwork</button>') + "</div>" +
      (synopsis(d.overview, storyCovered(e)) || initialOverview);
    const cast = (d.credits?.cast?.length ? d.credits.cast : d.aggregate_credits?.cast || []).slice(
      0,
      12,
    );
    paintAbout(locEntry, about, cast);
    queueRelated(e, d, $("#d-similar"));
    if (box.dataset.restore) sBody().scrollTop = +box.dataset.restore;
  } catch {
    if (!live()) return;
    $("#d-similar").hidden = true;
    box.innerHTML =
      initialOverview + statNote("Title information unavailable.") +
      (preview ? "" : '<button class="btn sm" data-new="art">Change artwork</button>');
    showPublicScore(e, score);
  }
}

function handleDetails(t, a) {
  const suggestion = handleSuggestionDetail(t, a);
  if (suggestion !== false) return suggestion;
  if (a === "d-prov" && editor.detail && editor.detail.tmdb) return showProviders(editor.detail);
  if (a === "d-list" && editor.detail) {
    const ls = handpickedLists();
    return showNotice(
      "<p>Add <b>" +
        esc(editor.detail.title) +
        '</b> to a list:</p><div class="nbtns">' +
        ls
          .map(
            (l) =>
              '<button type="button" class="btn sm" data-act="d-list-add" data-l="' +
              esc(l.id) +
              '">' +
              esc(l.name + (l.franchise ? " · Franchise" : "")) +
              "</button>",
          )
          .join("") +
        '<button type="button" class="btn sm pri" data-act="d-list-new">New list…</button><button type="button" class="btn sm" data-act="d-franchise-new">New franchise…</button><button type="button" class="btn sm" data-act="keep">Cancel</button></div>',
    );
  }
  if (a === "d-list-add" && editor.detail) {
    const r = addToList(t.dataset.l, suggestionListItem(editor.suggestion, editor.detail)),
      nm = (handpickedLists().find((x) => x.id === t.dataset.l) || {}).name || "list";
    clearNotice();
    if (r === "failed") return;
    if (r === "added" && handpickedLists().some(l=>l.id===t.dataset.l && l.franchise)) render();
    else refreshTitleFranchises();
    return toast(
      r === "added"
        ? "Added to “" + nm + "”."
        : r === "dup"
          ? "Already in “" + nm + "”."
          : "Couldn’t add to that list.",
    );
  }
  if (["d-list-new","d-franchise-new"].includes(a) && editor.detail) {
    const it = suggestionListItem(editor.suggestion, editor.detail);
    editor.lastFocus = null;
    closeSheet();
    return newList(it,{franchise:a === "d-franchise-new"});
  }
  if (a === "d-status") {
    const e = entryById(t.dataset.id);
    if (!e || !STATUS[t.dataset.v]) return;
    if (
      !saveEntry(
        Object.assign({}, e, {
          status: t.dataset.v,
          ongoing: t.dataset.v === "watching",
        }),
      )
    )
      return;
    render();
    return openDetail(e.id, {
      refocus: '[data-act="d-status"][data-v="' + t.dataset.v + '"]',
    });
  }
  if (a === "d-hist") {
    if (t.dataset.id !== editor.detail.id) saveTrail();
    return openDetail(t.dataset.id);
  }
  if (a === "d-fav") {
    const e = entryById(t.dataset.id);
    if (!e || e.wl) return;
    const on = !isFav(e);
    if (!setFav(e, on)) return;
    render();
    toast(on ? "Added to favourites." : "Removed from favourites.");
    Object.assign(editor.detail, entryById(e.id));
    return paintMarks(editor.detail, a, on);
  }
  if (a === "d-like") {
    const e = entryById(t.dataset.id);
    if (!e || e.wl || !saveEntry({ ...e, liked: !e.liked })) return;
    render();
    toast(e.liked ? "Removed the like." : "Marked as liked.");
    Object.assign(editor.detail, entryById(e.id));
    return paintMarks(editor.detail, a, !e.liked);
  }
  if (a === "d-edit") {
    return openEntryWithCollectionReturn(() => openSheet(t.dataset.id));
  }
  if (a === "d-again") {
    const src = entryById(t.dataset.id, false);
    if (!src) return;
    return openEntryWithCollectionReturn(() => src.watched ? openSheet(null, { again: src }) : openSheet(src.id, { logHistory: true }));
  }
  if (a === "d-log") {
    const src = entryById(t.dataset.id, true);
    if (!src) return;
    return openEntryWithCollectionReturn(() => openSheet(null, { fromWl: src }));
  }
  return false;
}

export { handleDetails, openDetail };
