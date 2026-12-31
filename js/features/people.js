import { plural } from "../core/format.js";
import { trail } from "../components/dialog.js";
import { gotoFacet } from "../components/filters.js";
import { filmographyControls, filmographyResults, insightsMarkup } from "../components/person-filmography.js";
import { personalStars } from "../components/ratings.js";
import { closeSheet, showSheet, trailBack } from "../components/sheets.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { all, raw } from "../core/library.js";
import { matchPerson, personAge, personSummary, titleCredit } from "../core/person-profile.js";
import { personFilmography } from "../core/person-filmography.js";
import { render } from "../core/navigation.js";
import { editor, ui } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { addWl } from "./metadata.js";
import { suggestionInfo } from "./suggestion-details.js";
import { openDetail } from "./title-details.js";
import { statSection } from "../pages/stats.js";
import { tmdb } from "../services/tmdb.js";
import { canLookUp, lookupHelp } from "../services/film-access.js";

function openPerson(name, field, restore, opts = {}) {
  if (field !== "cast" && field !== "directors") return;
  if (!editor.sheetKind) editor.lastFocus = document.activeElement;
  const back = restore
      ? restore.back
      : editor.sheetKind === "detail" && editor.detail
        ? editor.detail.id
        : editor.sheetKind === "person" && editor.person
          ? editor.person.back
          : null;
  const filtered = restore
    ? restore.filtered
    : ui.view === "stats" && statSection === "People" && !editor.sheetKind;
  const pool = filtered
    ? all().filter(
        (e) =>
          (ui.skind === "all" || ui.skind === e.kind) &&
          (ui.year === "all" || e.watched.startsWith(ui.year)),
      )
    : all();
  const summary = personSummary(pool, name, field, all());
  const known = personSummary(raw(), name, field).titles;
  const view = restore?.filmView || {};
  const filmView = { status: view.status || "all", kind: view.kind || "all", sort: view.sort || "popular", limit: view.limit || 12 };
  if (editor.sheetKind === "detail" && editor.detail) known.push(editor.detail);
  // Discover knows the exact TMDB person, so the profile need not be guessed from the name.
  const ctx = { name, field, back, filtered, summary, known, filmView, tmdbId: restore?.tmdbId ?? opts.tmdbId,
    watchedLimit: restore?.watchedLimit || 5, bioOpen: !!restore?.bioOpen,
    insightsOpen: !!restore?.insightsOpen, profileState: "loading" };
  editor.person = ctx;
  editor.sheetKind = "person";
  const role = field === "directors" ? "Director or creator" : "Actor";
  const scope = filtered
    ? (ui.year === "all" ? "All time" : ui.year) + " · " + { all: "All titles", tv: "TV", film: "Films" }[ui.skind]
    : "All time";
  const initials = name.trim().split(/\s+/).slice(0, 2).map(x => x[0] || "").join("").toUpperCase();
  const { titles, average, best, ratedCount } = summary;
  const score = (value) => value == null ? "–" : Number(value).toFixed(1);
  const stat = (label, value, rating = false) => '<div class="person-stat"><strong>' + value +
    (rating && value !== "–" ? '<span aria-hidden="true">★</span>' : "") + '</strong><span>' + label + '</span></div>';
  $("#sheet").innerHTML =
    '<div class="person-header"><span class="person-portrait" id="person-portrait" aria-hidden="true">' + esc(initials) +
    '</span><div class="person-identity"><h2 id="sh-title">' + esc(name) +
    '</h2><button class="x" data-act="close" aria-label="Close">×</button><p class="person-role">' + role +
    '</p><div id="person-facts" class="person-facts" aria-live="polite"></div><button type="button" class="plink person-film-jump" data-act="p-film-jump">Browse filmography <span aria-hidden="true">↓</span></button></div></div><div id="notice"></div>' +
    '<div id="person-bio"></div><section class="person-section"><header class="person-section-head"><h3>Your stats</h3><span>' +
    esc(scope) + '</span></header><div class="person-stats">' +
    stat("Titles logged", titles.length) + stat("Average rating", score(average), true) +
    stat("Highest rating", score(best?.rating), true) + '</div>' +
    (ratedCount ? '<p class="person-rating-note">Based on ' + ratedCount + (ratedCount === 1 ? ' rated title' : ' rated titles') + '</p>' : '') +
    (best ? '<div class="person-best"><span class="person-best-label">Your highest-rated title</span>' + watchedRow(best, ctx) + '</div>' : '') +
    '<div class="person-insights" id="person-insights"></div></section><section class="person-section"><header class="person-section-head"><h3>Watched</h3><span>' +
    plural(titles.length, "title") + '</span></header><div id="person-watched">' +
    '</div><div id="person-watched-more"></div></section>' +
    '<section class="person-section person-filmography" aria-labelledby="person-filmography-heading"><header class="person-section-head">' +
    '<h3 id="person-filmography-heading" tabindex="-1">Filmography</h3><span>' + (field === "cast" ? "Acting credits" : "Director & creator credits") + '</span></header>' +
    '<div id="person-film-notice" aria-live="polite"></div>' + filmographyControls(filmView) +
    '<div class="person-film-result-head"><span id="person-film-count" role="status"></span><span>All-time library status</span></div>' +
    '<div id="person-film-results"></div><div id="person-film-more"></div></section>' +
    '<div class="actions"><span></span><div class="grp">' +
    (back || trail.length ? '<button type="button" class="btn" data-act="p-back">Back</button>' : "") +
    (titles.length ? '<button type="button" class="btn pri" data-act="p-diary">View in diary</button>' : "") + '</div></div>';
  showSheet(null);
  paintWatched(ctx);
  bindFilmography(ctx);
  if (restore?.profile?.combined_credits) {
    paintProfile(ctx, restore.profile);
  } else {
    ctx.profileState = canLookUp() ? "loading" : "no-key";
    paintFilmography(ctx);
    if (ctx.profileState === "loading") enrichProfile(ctx);
  }
}

function watchedRow(e, ctx) {
  const credit = titleCredit(e, ctx.profile?.combined_credits, ctx.field);
  const poster = safeImg(e.po);
  return '<button type="button" class="person-title-row" data-detail="' + esc(e.id) + '">' +
    '<span class="person-title-poster" aria-hidden="true">' +
    '<span>' + (e.kind === "tv" ? "TV" : "Film") + '</span>' +
    (poster ? '<img alt="" loading="lazy" src="' + IMG + 'w185' + poster + '">' : "") +
    '</span><span class="person-title-info"><b>' + esc(e.title) + '</b><small>' +
    [e.year, e.kind === "tv" ? "TV" : "Film", credit].filter(Boolean).map(esc).join(" · ") +
    '</small>' + (personalStars(e.rating) || '<small class="person-unrated">Not rated</small>') +
    '</span><span class="person-chevron" aria-hidden="true">›</span></button>';
}

const profileCache = new Map();
function profileFor(ctx) {
  const key = ctx.tmdbId
    ? "id:" + ctx.tmdbId
    : JSON.stringify([ctx.name.toLowerCase(), ctx.known.filter(e => e.tmdb).map(e => e.kind + e.tmdb).sort()]);
  if (profileCache.has(key)) return profileCache.get(key);
  const request = (async () => {
    let pick = ctx.tmdbId ? { id: ctx.tmdbId } : null;
    if (!pick) {
      const data = await tmdb("/search/person", { query: ctx.name, include_adult: "false" });
      pick = matchPerson(data.results || [], ctx.name, ctx.known);
    }
    if (!pick) return null;
    const profile = await tmdb("/person/" + pick.id, { append_to_response: "combined_credits" });
    if (!profile.combined_credits) {
      try { profile.combined_credits = await tmdb("/person/" + pick.id + "/combined_credits", {}); } catch {}
    }
    return { ...profile, profile_path: safeImg(profile.profile_path) || safeImg(pick.profile_path) };
  })();
  if (profileCache.size >= 40) profileCache.delete(profileCache.keys().next().value);
  profileCache.set(key, request);
  request.then(result => { if ((!result || !result.combined_credits) && profileCache.get(key) === request) profileCache.delete(key); },
    () => { if (profileCache.get(key) === request) profileCache.delete(key); });
  return request;
}

const activePerson = ctx => !!ctx && editor.person === ctx && editor.sheetKind === "person";

function paintWatched(ctx) {
  const titles = ctx.summary.titles;
  $("#person-watched").innerHTML = titles.length
    ? titles.slice(0, ctx.watchedLimit).map(e => watchedRow(e, ctx)).join("")
    : '<p class="hint">Nothing in your diary yet.</p>';
  const more = $("#person-watched-more");
  more.innerHTML = titles.length > ctx.watchedLimit
    ? '<button type="button" class="btn person-more" data-act="p-watched-more">Show more watched titles (' +
      (titles.length - ctx.watchedLimit) + ' remaining)</button>' : "";
}

function paintFilmography(ctx, focusKey) {
  if (!activePerson(ctx)) return;
  ctx.filmography = personFilmography(ctx.profile?.combined_credits, raw(), ctx.name, ctx.field);
  const insight = $("#person-insights");
  const priorOpen = insight.querySelector("details")?.open ?? ctx.insightsOpen;
  const active = document.activeElement;
  focusKey ||= active?.closest("#person-film-results [data-credit-row]")?.dataset.creditRow;
  const wasRatingFocus = active?.closest(".person-rating-details") && insight.contains(active);
  insight.innerHTML = insightsMarkup(ctx.summary.titles, ctx.filmography, priorOpen);
  ctx.insightsOpen = priorOpen;
  if (wasRatingFocus) insight.querySelector("summary")?.focus({ preventScroll: true });
  const messages = {
    loading: '<p class="hint loading">Loading TMDB credits…</p>',
    "no-key": '<p class="hint">Showing your library only. ' + lookupHelp("see more") + ' <button type="button" class="plink" data-act="goto-lookups">Open Settings</button></p>',
    unmatched: '<p class="hint">No unambiguous TMDB match. Showing your library only.</p><button type="button" class="btn sm" data-act="p-load">Try again</button>',
    error: '<p class="hint">TMDB credits unavailable. Showing your library only.</p><button type="button" class="btn sm" data-act="p-load">Try again</button>',
  };
  $("#person-film-notice").innerHTML = messages[ctx.profileState] || "";
  paintFilmographyResults(ctx, focusKey);
}

function paintFilmographyResults(ctx, focusKey) {
  const { html, count, visible } = filmographyResults(ctx.filmography || [], ctx.filmView);
  const box = $("#person-film-results");
  box.innerHTML = html;
  $("#person-film-count").textContent = count ? "Showing " + visible.length + " of " + count : "0 titles";
  $("#person-film-more").innerHTML = visible.length < count
    ? '<button class="btn person-more" data-act="p-film-more" type="button">Show more (' +
      (count - visible.length) + ' remaining)</button>' : "";
  if (focusKey) {
    const row = Array.from(box.children).find(n => n.dataset.creditRow === focusKey);
    const fallback = $("#person-film-status");
    (row?.querySelector("button") || fallback)?.focus({ preventScroll: true });
  }
}

function bindFilmography(ctx) {
  for (const [id, key] of [["person-film-status", "status"], ["person-film-kind", "kind"], ["person-film-sort", "sort"]]) {
    $("#" + id).onchange = (ev) => {
      if (!activePerson(ctx)) return;
      ctx.filmView[key] = ev.target.value;
      ctx.filmView.limit = 12;
      paintFilmographyResults(ctx);
    };
  }
}

function paintProfile(ctx, profile) {
  if (!activePerson(ctx) || ctx.profile === profile) return;
  ctx.profile = profile;
  ctx.profileState = profile.combined_credits ? "ready" : "error";
  if (profile.profile_path) {
    const img = new Image();
    img.alt = "";
    img.onload = () => { if (activePerson(ctx)) $("#person-portrait")?.replaceChildren(img); };
    img.src = IMG + "w342" + profile.profile_path;
  }
  const age = personAge(profile.birthday, profile.deathday);
  $("#person-facts").textContent = [age == null ? "" : profile.deathday ? "Died aged " + age : "Age " + age,
    profile.place_of_birth ? "Born in " + profile.place_of_birth : ""].filter(Boolean).join(" · ");
  const bio = String(profile.biography || "").trim();
  if (bio) {
    const excerpt = bio.length > 200 ? bio.slice(0, 200).replace(/\s+\S*$/, "") + "…" : bio;
    $("#person-bio").innerHTML = '<section class="person-bio"><p id="person-bio-text">' + esc(ctx.bioOpen ? bio : excerpt) + '</p>' +
      (excerpt !== bio ? '<button type="button" class="plink" data-act="p-bio" aria-expanded="' +
        ctx.bioOpen + '" aria-controls="person-bio-text">' + (ctx.bioOpen ? "Read less" : "Read more") + '</button>' : '') + '</section>';
    ctx.bio = { full: bio, excerpt };
  }
  // Add credit text without replacing existing focused diary buttons.
  for (const row of $("#sheet").querySelectorAll(".person-title-row[data-detail]")) {
    const title = ctx.summary.titles.find(e => e.id === row.dataset.detail);
    if (!title || row.closest("#person-film-results")) continue;
    const credit = titleCredit(title, profile.combined_credits, ctx.field);
    const label = row.querySelector(".person-title-info > small");
    if (credit && label) label.textContent += " · " + credit;
  }
  paintFilmography(ctx);
}

async function enrichProfile(ctx) {
  try {
    const profile = await profileFor(ctx);
    if (!activePerson(ctx)) return;
    if (profile) return paintProfile(ctx, profile);
    ctx.profileState = "unmatched";
  } catch {
    if (!activePerson(ctx)) return;
    ctx.profileState = "error";
  }
  paintFilmography(ctx);
}

function handlePerson(t, a) {
  if (a === "p-bio" && editor.person?.bio) {
    const open = t.getAttribute("aria-expanded") !== "true";
    $("#person-bio-text").textContent = open ? editor.person.bio.full : editor.person.bio.excerpt;
    editor.person.bioOpen = open;
    t.setAttribute("aria-expanded", String(open));
    t.textContent = open ? "Read less" : "Read more";
    return;
  }
  const ctx = editor.person;
  if (a === "p-load" && activePerson(ctx)) {
    ctx.profileState = canLookUp() ? "loading" : "no-key";
    paintFilmography(ctx);
    if (ctx.profileState === "loading") return enrichProfile(ctx);
    return;
  }
  if (a === "p-film-jump" && activePerson(ctx)) {
    const heading = $("#person-filmography-heading");
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
    return;
  }
  if (a === "p-watched-more" && activePerson(ctx)) {
    ctx.watchedLimit += 10;
    const count = $("#person-watched").children.length;
    paintWatched(ctx);
    $("#person-watched").children[count]?.focus();
    return;
  }
  if (a === "p-film-more" && activePerson(ctx)) {
    const count = $("#person-film-results").children.length;
    ctx.filmView.limit += 12;
    paintFilmographyResults(ctx);
    $("#person-film-results").children[count]?.querySelector("button")?.focus();
    return;
  }
  if (a === "p-info" && activePerson(ctx)) {
    const item = ctx.filmography.find(c => c.key === t.dataset.credit);
    if (!item || item.record || item.ambiguous) return;
    return suggestionInfo(item, { feedback: false, redraw: () => {
      if (activePerson(ctx)) paintFilmography(ctx, item.key);
      render();
    } });
  }
  if (a === "p-back" && trail.length) return trailBack();
  if (a === "p-back" && editor.person && editor.person.back) {
    const id = editor.person.back;
    return openDetail(id);
  }
  if (a === "p-diary" && editor.person) {
    const f = editor.person.field,
      n = editor.person.name,
      filtered = editor.person.filtered;
    editor.lastFocus = null;
    closeSheet();
    return gotoFacet(f, n, filtered);
  }
  if (a === "p-wl" && activePerson(ctx)) {
    const c = ctx.filmography.find(row => row.key === t.dataset.credit);
    if (!c || c.record || c.ambiguous) return;
    if (!addWl(c)) return;
    paintFilmography(ctx, c.key);
    render();
    return toast("Added to your watchlist.");
  }
  return false;
}

export { handlePerson, openPerson };
