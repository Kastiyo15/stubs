import { trail } from "../components/dialog.js";
import { gotoFacet } from "../components/filters.js";
import { stars } from "../components/ratings.js";
import { closeSheet, showSheet, trailBack } from "../components/sheets.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { cleanName, today } from "../core/format.js";
import { all, raw, titleKey, uniq } from "../core/library.js";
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
          : null,
    lc = name.toLowerCase();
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
  const u = uniq(pool)
    .filter((e) => e[field].some((x) => x.toLowerCase() === lc))
    .sort((a, b) => b.rating - a.rating || b.last.localeCompare(a.last));
  const rated = u.filter((e) => e.rating > 0),
    avg = rated.length
      ? (rated.reduce((s, e) => s + e.rating, 0) / rated.length).toFixed(1).replace(/\.0$/, "")
      : "–";
  editor.person = { name: name, field: field, back: back, cred: [], filtered };
  editor.sheetKind = "person";
  let h =
    '<h2><span id="sh-title">' +
    esc(name) +
    '</span><button class="x" data-act="close" aria-label="Close">×</button></h2><div id="notice"></div>' +
    '<p class="dmeta">' +
    (field === "directors" ? "Director or creator" : "Actor") +
    (filtered
      ? " · " +
        (ui.year === "all" ? "All time" : ui.year) +
        " · " +
        { all: "All titles", tv: "TV", film: "Films" }[ui.skind]
      : " in your diary") +
    "</p>" +
    '<div class="nums"><div><b>' +
    u.length +
    "</b><span>Titles</span></div><div><b>" +
    avg +
    "</b><span>Avg ★</span></div><div><b>" +
    (rated[0] ? stars(rated[0].rating) : "–") +
    "</b><span>Best</span></div></div>" +
    (u.length
      ? '<div class="f" style="margin-top:14px"><span class="lab">Watched</span>' +
        u
          .map(
            (e) =>
              '<button type="button" class="hrow" data-detail="' +
              esc(e.id) +
              '"><b>' +
              esc(e.title) +
              "</b>" +
              (e.year ? "<span>" + e.year + "</span>" : "") +
              (e.rating ? '<span class="stars">' + stars(e.rating) + "</span>" : "") +
              '<span class="kind ' +
              e.kind +
              '">' +
              (e.kind === "tv" ? "TV" : "Film") +
              "</span></button>",
          )
          .join("") +
        "</div>"
      : '<p class="hint">Nothing in your diary yet.</p>') +
    '<div id="p-tmdb" style="margin-top:14px"><button type="button" class="btn" data-act="p-load">Find more from TMDB</button></div>' +
    '<div class="actions"><span></span><div class="grp">' +
    (back ? '<button type="button" class="btn" data-act="p-back">Back</button>' : "") +
    (u.length ? '<button type="button" class="btn pri" data-act="p-diary">View in diary</button>' : "") +
    "</div></div>";
  $("#sheet").innerHTML = h;
  showSheet(null);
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
    const sr = await tmdb("/search/person", { query: ctx.name, include_adult: "false" });
    if (editor.person !== ctx) return;
    const people = (sr.results || []).slice(0, 5);
    if (!people.length) {
      box.innerHTML = '<p class="hint">TMDB has no match for this name.</p>';
      return;
    }
    const pool = raw(),
      mine = new Set(pool.filter((e) => e.tmdb).map((e) => e.kind + e.tmdb)),
      tk = new Set(pool.map(titleKey));
    const pick =
      people.find((x) =>
        (x.known_for || []).some((k) => mine.has((k.media_type === "tv" ? "tv" : "film") + k.id)),
      ) ||
      people.find((x) => x.name.toLowerCase() === ctx.name.toLowerCase()) ||
      people[0];
    const cr = await tmdb("/person/" + pick.id + "/combined_credits", {});
    if (editor.person !== ctx) return;
    const rows =
      ctx.field === "directors"
        ? (cr.crew || []).filter((c) => c.job === "Director")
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
    if (editor.person === ctx)
      box.innerHTML =
        '<p class="hint err">' + esc((e && e.message) || "Couldn’t load from TMDB.") + "</p>";
  }
}

function handlePerson(t, a) {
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
