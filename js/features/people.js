import { trail } from "../components/dialog.js";
import { gotoFacet } from "../components/filters.js";
import { personalStars } from "../components/ratings.js";
import { closeSheet, showSheet, trailBack } from "../components/sheets.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { cleanName, today } from "../core/format.js";
import { all, raw, titleKey } from "../core/library.js";
import { matchPerson, personAge, personSummary, titleCredit } from "../core/person-profile.js";
import { render } from "../core/navigation.js";
import { appState, editor, ui } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { addWl } from "./metadata.js";
import { openDetail } from "./title-details.js";
import { statSection } from "../pages/stats.js";
import { tmdb } from "../services/tmdb.js";

function openPerson(name, field, restore) {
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
  const known = personSummary(all(), name, field).titles;
  if (editor.sheetKind === "detail" && editor.detail) known.push(editor.detail);
  const ctx = { name, field, back, cred: [], filtered, summary, known };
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
    '</p><div id="person-facts" class="person-facts" aria-live="polite"></div></div></div><div id="notice"></div>' +
    '<div id="person-bio"></div><section class="person-section"><header class="person-section-head"><h3>Your stats</h3><span>' +
    esc(scope) + '</span></header><div class="person-stats">' +
    stat("Titles logged", titles.length) + stat("Average rating", score(average), true) +
    stat("Highest rating", score(best?.rating), true) + '</div>' +
    (ratedCount ? '<p class="person-rating-note">Based on ' + ratedCount + (ratedCount === 1 ? ' rated title' : ' rated titles') + '</p>' : '') +
    (best ? '<div class="person-best"><span class="person-best-label">Your highest-rated title</span>' + watchedRow(best, ctx) + '</div>' : '') +
    '</section><section class="person-section"><header class="person-section-head"><h3>Watched</h3><span>' +
    titles.length + (titles.length === 1 ? " title" : " titles") + '</span></header><div id="person-watched">' +
    (titles.length ? titles.map(e => watchedRow(e, ctx)).join("") : '<p class="hint">Nothing in your diary yet.</p>') +
    '</div></section><div id="p-tmdb" class="person-section"><button type="button" class="btn" data-act="p-load">Find more from TMDB</button></div>' +
    '<div class="actions"><span></span><div class="grp">' +
    (back || trail.length ? '<button type="button" class="btn" data-act="p-back">Back</button>' : "") +
    (titles.length ? '<button type="button" class="btn pri" data-act="p-diary">View in diary</button>' : "") + '</div></div>';
  showSheet(null);
  if (appState.config.tmdb.trim()) enrichProfile(ctx);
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
  const key = JSON.stringify([ctx.name.toLowerCase(), ctx.known.filter(e => e.tmdb).map(e => e.kind + e.tmdb).sort()]);
  if (profileCache.has(key)) return profileCache.get(key);
  const request = (async () => {
    const data = await tmdb("/search/person", { query: ctx.name, include_adult: "false" });
    const pick = matchPerson(data.results || [], ctx.name, ctx.known);
    if (!pick) return null;
    const profile = await tmdb("/person/" + pick.id, { append_to_response: "combined_credits" });
    return { ...profile, profile_path: safeImg(profile.profile_path) || safeImg(pick.profile_path) };
  })();
  if (profileCache.size >= 40) profileCache.delete(profileCache.keys().next().value);
  profileCache.set(key, request);
  request.then(result => { if (!result && profileCache.get(key) === request) profileCache.delete(key); },
    () => { if (profileCache.get(key) === request) profileCache.delete(key); });
  return request;
}

const activePerson = ctx => editor.person === ctx && editor.sheetKind === "person";

async function enrichProfile(ctx) {
  try {
    const profile = await profileFor(ctx);
    if (!activePerson(ctx) || !profile || ctx.profile === profile) return;
    ctx.profile = profile;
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
      $("#person-bio").innerHTML = '<section class="person-bio"><p id="person-bio-text">' + esc(excerpt) + '</p>' +
        (excerpt !== bio ? '<button type="button" class="plink" data-act="p-bio" aria-expanded="false" aria-controls="person-bio-text">Read more</button>' : '') + '</section>';
      ctx.bio = { full: bio, excerpt };
    }
    // Update credit labels in place so clicking or focusing a diary row is not interrupted.
    for (const row of $("#sheet").querySelectorAll(".person-title-row")) {
      const title = ctx.summary.titles.find(e => e.id === row.dataset.detail);
      if (!title) continue;
      const credit = titleCredit(title, profile.combined_credits, ctx.field);
      const label = row.querySelector(".person-title-info > small");
      if (credit && label) label.textContent += " · " + credit;
    }
  } catch {
    // Personal stats remain useful offline or when the API rejects the key.
  }
}

async function loadCredits() {
  const ctx = editor.person;
  if (!ctx) return;
  const box = $("#p-tmdb");
  if (!appState.config.tmdb.trim()) {
    box.innerHTML =
      '<p class="hint">Add a TMDB API key in <button type="button" class="plink" data-act="goto-settings">Settings</button> to see more.</p>';
    return;
  }
  box.innerHTML = '<p class="hint loading">Loading from TMDB…</p>';
  try {
    const pick = await profileFor(ctx);
    if (!activePerson(ctx)) return;
    if (!pick) {
      box.innerHTML = '<p class="hint">No unambiguous TMDB match for this name.</p><button type="button" class="btn" data-act="p-load">Try again</button>';
      return;
    }
    if (!ctx.profile) enrichProfile(ctx);
    const pool = raw(),
      mine = new Set(pool.filter((e) => e.tmdb).map((e) => e.kind + e.tmdb)),
      tk = new Set(pool.map(titleKey));
    const cr = pick.combined_credits || {};
    const rows =
      ctx.field === "directors"
        ? (cr.crew || []).filter((c) => ["Director", "Creator", "Series Creator"].includes(c.job))
        : (cr.cast || []).filter(
            (c) => !/\b(self|himself|herself|themselves)\b/i.test(c.character || ""),
          );
    const seen = new Set(),
      td = today(),
      items = [];
    for (const r of rows) {
      if (r.media_type !== "movie" && r.media_type !== "tv") continue;
      const kind = r.media_type === "tv" ? "tv" : "film",
        id = kind + r.id;
      if (seen.has(id)) continue;
      seen.add(id);
      const title = cleanName(r.title || r.name),
        date = String(r.release_date || r.first_air_date || ""),
        year = +date.slice(0, 4) || 0;
      if (!title || !date || mine.has(id) || tk.has(kind + "|" + title.toLowerCase() + "|" + year))
        continue;
      items.push({
        id: r.id,
        kind: kind,
        title: title,
        year: year,
        date: date,
        po: safeImg(r.poster_path),
        pop: r.popularity || 0,
      });
    }
    const up = items
        .filter((c) => c.date > td)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 8),
      un = items
        .filter((c) => c.date <= td)
        .sort((a, b) => b.pop - a.pop)
        .slice(0, 12);
    ctx.cred = up.concat(un);
    const row = (c, i) =>
      '<div class="res">' +
      (c.po
        ? '<img alt="" loading="lazy" src="' + IMG + "w92" + c.po + '">'
        : '<span class="nopost"></span>') +
      "<span><b>" +
      esc(c.title) +
      "</b><small>" +
      (c.year || "Year unknown") +
      " · " +
      (c.kind === "tv" ? "TV" : "Film") +
      '</small></span><button type="button" class="btn sm" style="margin-left:auto" data-act="p-wl" data-i="' +
      i +
      '">+ Watchlist</button></div>';
    box.innerHTML =
      (up.length
        ? '<div class="f"><span class="lab">Upcoming</span><div class="rows">' +
          up.map((c, i) => row(c, i)).join("") +
          "</div></div>"
        : "") +
      (un.length
        ? '<div class="f"><span class="lab">Not watched yet</span><div class="rows">' +
          un.map((c, i) => row(c, up.length + i)).join("") +
          "</div></div>"
        : '<p class="hint">Nothing else found.</p>') +
      '<p class="hint">Matched by name on TMDB (' +
      esc(pick.name) +
      "). Check it’s the right person.</p>";
  } catch (e) {
    if (activePerson(ctx))
      box.innerHTML =
        '<p class="hint err">' + esc((e && e.message) || "Couldn’t load from TMDB.") + '</p><button type="button" class="btn" data-act="p-load">Try again</button>';
  }
}

function handlePerson(t, a) {
  if (a === "p-bio" && editor.person?.bio) {
    const open = t.getAttribute("aria-expanded") !== "true";
    $("#person-bio-text").textContent = open ? editor.person.bio.full : editor.person.bio.excerpt;
    t.setAttribute("aria-expanded", String(open));
    t.textContent = open ? "Read less" : "Read more";
    return;
  }
  if (a === "p-load") return loadCredits();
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
  if (a === "p-wl" && editor.person) {
    const c = editor.person.cred[+t.dataset.i];
    if (!c) return;
    if (!addWl(c)) return;
    t.disabled = true;
    t.textContent = "Added";
    render();
    return toast("Added to your watchlist.");
  }
  return false;
}

export { handlePerson, openPerson };
