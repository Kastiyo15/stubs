import { nopeSet, savedDismissals } from "../core/discovery-feedback.js";
import { XSVG } from "../components/sheets.js";
import { GENRES, IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { cleanName, today, yearOf } from "../core/format.js";
import { GM, GT, NOPE, SUGK } from "../core/genre-ids.js";
import { raw, titleKey } from "../core/library.js";
import { appState } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { candidateKey, fromResult } from "../core/title-candidates.js";
import { suggestionRows } from "../components/suggestion-rows.js";
import { profile, match } from "./discovery-taste.js";
import { freshSuggestions, recSeeds, seedRecommendations } from "../services/recommendation-source.js";
import { sugKinds, sugParams } from "./suggestion-query.js";
import { tmdb } from "../services/tmdb.js";

const SUGO = {
  dec: [
    ["", "Any decade"],
    ["2020", "2020s"],
    ["2010", "2010s"],
    ["2000", "2000s"],
    ["1990", "1990s"],
    ["1980", "1980s"],
    ["pre", "Before 1980"],
  ],
  rate: [
    ["", "Any score"],
    ["6", "6+ on TMDB"],
    ["7", "7+ on TMDB"],
    ["8", "8+ on TMDB"],
  ],
  len: [
    ["", "Any length"],
    ["100", "Under 100 min"],
    ["130", "Under 130 min"],
    ["160", "Under 160 min"],
  ],
  lang: [
    ["", "Any language"],
    ["en", "English"],
    ["fr", "French"],
    ["es", "Spanish"],
    ["de", "German"],
    ["it", "Italian"],
    ["ja", "Japanese"],
    ["ko", "Korean"],
    ["hi", "Hindi"],
    ["sv", "Swedish"],
    ["da", "Danish"],
  ],
  sort: [
    ["pop", "Most popular"],
    ["top", "Top rated"],
    ["new", "Newest"],
    ["gem", "Hidden gems"],
  ],
};

const SUGL = {
  dec: "Decade",
  rate: "TMDB score",
  len: "Film length",
  lang: "Original language",
  sort: "Order by",
};

const sugDef = () => ({
  kind: "all",
  genres: [],
  dec: "",
  rate: "",
  len: "",
  lang: "",
  sort: "pop",
  mode: "disc",
});

function sugLoad() {
  const d = sugDef();
  try {
    const o = JSON.parse(localStorage.getItem(SUGK) || "{}");
    if (["all", "film", "tv"].includes(o.kind)) d.kind = o.kind;
    if (Array.isArray(o.genres)) d.genres = o.genres.filter((g) => GENRES.includes(g));
    for (const k in SUGO) if (SUGO[k].some((x) => x[0] === o[k])) d[k] = o[k];
    if (o.mode === "rec") d.mode = "rec";
  } catch (e) {}
  return d;
}

const sug = Object.assign(
  { items: [], page: 1, busy: false, seq: 0, msg: "", err: false, more: false },
  sugLoad(),
);

function saveSug() {
  try {
    localStorage.setItem(
      SUGK,
      JSON.stringify({
        kind: sug.kind,
        genres: sug.genres,
        dec: sug.dec,
        rate: sug.rate,
        len: sug.len,
        lang: sug.lang,
        sort: sug.sort,
        mode: sug.mode,
      }),
    );
  } catch (e) {}
}

function nopeAdd(k) {
  try {
    const a = [...savedDismissals()];
    a.push(k);
    localStorage.setItem(NOPE, JSON.stringify(a.slice(-600)));
  } catch (e) {}
}

function sugHtml() {
  const tg = (attr, val, label) =>
    '<button type="button" class="tg" data-' +
    attr +
    '="' +
    val +
    '" aria-pressed="false">' +
    label +
    "</button>";
  return (
    '<details class="panel sugp" id="sug-d"><summary>Find something to watch</summary>' +
    '<p class="hint" style="margin:0 0 14px">Pick some filters and get suggestions from TMDB. Anything you’ve logged or saved is left out.</p>' +
    '<div class="f"><span class="lab">Based on</span><div class="toggles">' +
    tg("sm", "disc", "Filters only") +
    tg("sm", "rec", "My ratings & feedback") +
    "</div></div>" +
    '<div class="f"><span class="lab">Type</span><div class="toggles">' +
    tg("sk", "all", "Film or TV") +
    tg("sk", "film", "Films") +
    tg("sk", "tv", "TV") +
    "</div></div>" +
    '<div class="f"><span class="lab">Genres</span><div class="chips" style="margin-bottom:0">' +
    GENRES.map(
      (g) =>
        '<button type="button" class="c" data-sg="' + g + '" aria-pressed="false">' + g + "</button>",
    ).join("") +
    "</div></div>" +
    '<div class="sgrid">' +
    Object.keys(SUGO)
      .map(
        (k) =>
          '<div><label for="sg-' +
          k +
          '">' +
          SUGL[k] +
          '</label><select id="sg-' +
          k +
          '">' +
          SUGO[k].map((o) => '<option value="' + o[0] + '">' + o[1] + "</option>").join("") +
          "</select></div>",
      )
      .join("") +
    "</div>" +
    '<p class="hint" id="sug-note" style="margin:0 0 12px"></p>' +
    '<div class="eprow" style="margin:0 0 4px"><button type="button" class="btn pri" data-act="sug-go">Get suggestions</button><button type="button" class="btn" data-act="sug-clear">Reset</button></div>' +
    '<button class="plink" data-act="sug-feedback">Recommendation feedback</button><div id="sug-res"></div></details>'
  );
}

function sugNote() {
  const b = [];
  if (sug.mode === "rec")
    b.push(
      "Uses your highly rated titles and More like this feedback, then applies the filters. Film length isn’t available here.",
    );
  if (sug.genres.length) {
    const noT = sug.genres.filter((g) => !GT[g]),
      noF = sug.genres.filter((g) => !GM[g]);
    if (noT.length && sug.kind !== "film")
      b.push(
        "TMDB has no TV genre for " +
          noT.join(", ") +
          (sug.kind === "tv" ? ", so nothing will match." : ", so TV is left out."),
      );
    if (noF.length && sug.kind !== "tv")
      b.push(
        "TMDB has no film genre for " +
          noF.join(", ") +
          (sug.kind === "film" ? ", so nothing will match." : ", so films are left out."),
      );
    if (sug.genres.length > 1) b.push("Titles must match every genre you pick.");
  }
  return b.join(" ");
}

function paintSug() {
  const box = $("#wsug");
  if (!box) return;
  if (!box.firstChild) box.innerHTML = sugHtml();
  box
    .querySelectorAll("[data-sm]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sm === sug.mode)));
  box
    .querySelectorAll("[data-sk]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sk === sug.kind)));
  box
    .querySelectorAll("[data-sg]")
    .forEach((b) => b.setAttribute("aria-pressed", String(sug.genres.includes(b.dataset.sg))));
  for (const k in SUGO) {
    const s = $("#sg-" + k);
    if (s) s.value = sug[k];
  }
  const n = $("#sug-note");
  if (n) n.textContent = sugNote();
  drawSug();
}

function sugRead() {
  for (const k in SUGO) {
    const s = $("#sg-" + k);
    if (s) sug[k] = s.value;
  }
  saveSug();
  const n = $("#sug-note");
  if (n) n.textContent = sugNote();
}

function drawSug() {
  const box = $("#sug-res");
  if (!box) return;
  if (!appState.config.tmdb.trim()) {
    box.innerHTML =
      '<p class="hint">Add a TMDB API key in <button type="button" class="plink" data-act="goto-settings">Settings</button> to get suggestions.</p>';
    return;
  }
  if (sug.busy && !sug.items.length) {
    box.innerHTML =
      '<p class="hint loading">Finding suggestions…</p><div class="skel" aria-hidden="true"></div><div class="skel" aria-hidden="true"></div>';
    return;
  }
  let h = sug.msg ? '<p class="hint' + (sug.err ? " err" : "") + '">' + esc(sug.msg) + "</p>" : "";
  const taste = profile();
  sug.visible = freshSuggestions(sug.items).map(c => ({ ...c, match: match(c, taste, c.reason || "") }));
  if (sug.visible.length) h += suggestionRows(sug.visible, "sug", true);
  else if (sug.items.length && !sug.msg) h += '<p class="hint">No remaining matches. Try finding more.</p>';
  if (sug.more && sug.items.length)
    h +=
      '<div class="eprow"><button type="button" class="btn sm" data-act="sug-more"' +
      (sug.busy ? " disabled" : "") +
      ">" +
      (sug.busy ? "Loading…" : "Show more") +
      "</button></div>";
  box.innerHTML = h;
}

const sugItem = fromResult;

function sugSort(a) {
  const so = sug.sort;
  return a.sort(
    so === "top" || so === "gem"
      ? (x, y) => y.va - x.va || y.vc - x.vc
      : so === "new"
        ? (x, y) => y.date.localeCompare(x.date)
        : (x, y) => y.pop - x.pop,
  );
}

function sugLocal(c) {
  if (sug.kind !== "all" && c.kind !== sug.kind) return false;
  if (sug.dec === "pre") {
    if (!(c.year && c.year < 1980)) return false;
  } else if (sug.dec && !(c.year >= +sug.dec && c.year <= +sug.dec + 9)) return false;
  if (c.va < (sug.rate ? +sug.rate : 5.5)) return false;
  if (sug.lang && c.lang !== sug.lang) return false;
  if (sug.sort === "gem" && !(c.va >= 7 && c.vc <= 2000)) return false;
  if (sug.sort === "new" && c.date > today()) return false;
  return sug.genres.every((g) => {
    const id = (c.kind === "tv" ? GT : GM)[g];
    return id && c.gids.includes(id);
  });
}

async function sugDisc(page) {
  const ks = sugKinds();
  if (!ks.length) return { items: [], msg: sugNote() || "Nothing matches those filters." };
  const res = await Promise.all(
    ks.map((k) =>
      tmdb("/discover/" + (k === "tv" ? "tv" : "movie"), sugParams(k, page))
        .then((j) => ({ k: k, j: j }))
        .catch((e) => ({ k: k, e: e })),
    ),
  );
  const ok = res.filter((r) => r.j);
  if (!ok.length) throw res[0].e || new Error("Couldn’t reach TMDB.");
  const items = [];
  for (const r of ok) for (const it of r.j.results || []) items.push(sugItem(it, r.k));
  return { items: sugSort(items) };
}

async function sugRec() {
  const seeds = recSeeds();
  if (!seeds.length) return { items: [], msg: "Rate a few TMDB titles 4★ or higher, or choose More like this." };
  const items = (await seedRecommendations(seeds)).filter(sugLocal);
  if (sug.sort !== "pop") sugSort(items);
  return { items };
}

async function sugRun(more) {
  if (sug.busy) return;
  if (!appState.config.tmdb.trim()) return drawSug();
  const my = ++sug.seq;
  sug.busy = true;
  sug.err = false;
  sug.msg = "";
  if (more) sug.page++;
  else {
    sug.items = [];
    sug.page = 1;
  }
  drawSug();
  try {
    const r = sug.mode === "rec" ? await sugRec() : await sugDisc(sug.page);
    if (my !== sug.seq) return;
    const fresh = freshSuggestions(r.items, { seen: sug.items.map(candidateKey) })
      .slice(0, sug.mode === "rec" ? 30 : 20);
    sug.items = sug.items.concat(fresh);
    sug.more = sug.mode === "disc" && r.items.length > 0;
    sug.msg = sug.items.length ? "" : r.msg || "Nothing new matched. Try loosening a filter.";
  } catch (e) {
    if (my !== sug.seq) return;
    sug.err = true;
    sug.msg = (e && e.message) || "Couldn’t load suggestions.";
  }
  sug.busy = false;
  drawSug();
}

export { drawSug, nopeAdd, nopeSet, paintSug, saveSug, sug, sugDef, sugItem, sugRead, sugRun };
