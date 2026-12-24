import { countryName, languageCode, matchesCountry, matchesOriginalLanguage, matchesRecordedLanguage, originalLanguageLabel, recordedLanguageName } from "../core/title-location.js";
import { reflow } from "../core/reflow.js";
import { option } from "./dialog.js";
import { diaryNav } from "./pagination.js";
import { stars } from "./ratings.js";
import { MONTHS } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { all } from "../core/library.js";
import { render } from "../core/navigation.js";
import { ui } from "../core/state.js";
import { STATUS } from "../core/validation.js";
import { renderDiary } from "../pages/diary.js";
import { cachedScore, scorePath } from "../services/scores.js";

const dfPanel = $("#df-panel"),
  dfToggle = $("#df-toggle"),
  columns = $("#diary-cols");

function expandFilters(open) {
  dfPanel.hidden = !open;
  if (open) {
    const r = dfToggle.getBoundingClientRect();
    dfPanel.style.setProperty(
      "--filter-x",
      r.left + r.width / 2 - dfPanel.getBoundingClientRect().left + "px",
    );
  }
  dfToggle.setAttribute("aria-expanded", String(open));
}

function renderFilters() {
  const years = [
    ...new Set(
      all()
        .map((e) => e.watched.slice(0, 4))
        .filter(Boolean),
    ),
  ]
    .sort()
    .reverse();
  if (ui.fy !== "all" && !years.includes(ui.fy)) ui.fy = "all";
  $("#fy").innerHTML =
    '<option value="all">All years</option>' +
    years.map((y) => '<option value="' + y + '">' + y + "</option>").join("");
  $("#fm").value = ui.fm;
  $("#fy").value = ui.fy;
  $("#fr").value = ui.fr;
  $("#sort").value = ui.sort;
  document
    .querySelectorAll(".filters [data-kind]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === ui.kind)));
  $(".filters [data-liked]").setAttribute("aria-pressed", String(ui.liked));
  $(".filters [data-favf]").setAttribute("aria-pressed", String(ui.fav));
  $(".filters [data-watching]").setAttribute("aria-pressed", String(ui.watching));
}

const FACETS = {
  day: "Day",
  genres: "Genre",
  cast: "Actor",
  directors: "Director",
  countries: "Country",
  languages: "Recorded language",
  originalLanguage: "Original language",
  decade: "Decade",
  rating: "Rated",
  month: "Month",
};

function facetMatch(e, f) {
  if (f.f === "decade") return e.year > 0 && Math.floor(e.year / 10) * 10 === +f.v;
  if (f.f === "rating") return e.rating === +f.v;
  if (f.f === "day") return e.watched === f.v;
  if (f.f === "month") return e.watched.startsWith(f.v);
  if (f.f === "countries") return matchesCountry(e, f.v);
  if (f.f === "languages") return matchesRecordedLanguage(e, f.v);
  if (f.f === "originalLanguage") return matchesOriginalLanguage(e, f.v);
  const lc = f.v.toLowerCase();
  return (e[f.f] || []).some((x) => x.toLowerCase() === lc);
}

function facetText(f) {
  if (f.f === "originalLanguage") return originalLanguageLabel(f.v) || f.v;
  return f.f === "decade"
    ? f.v + "s"
    : f.f === "rating"
      ? stars(+f.v) + " (" + f.v + ")"
      : f.f === "month"
        ? MONTHS[+f.v.slice(5) - 1] + " " + f.v.slice(0, 4)
        : f.v;
}

function gotoFacet(f, v, fromStats) {
  if (!FACETS[f]) return;
  ui.extra = {};
  ui.facet = { f: f, v: String(v) };
  ui.q = "";
  $("#q").value = "";
  ui.liked = false;
  ui.fav = false;
  ui.watching = false;
  ui.fr = "any";
  ui.fm = "all";
  ui.cm = ui.cd = "";
  diaryNav.page = 1;
  ui.fy = fromStats ? ui.year : "all";
  ui.kind = fromStats ? ui.skind : "all";
  ui.view = "diary";
  window.scrollTo(0, 0);
  render();
}

const extraNames = {
  tags: "Tag",
  genres: "Genre",
  cast: "Actor",
  directors: "Director / creator",
  release: "Release year",
  runtime: "Runtime",
  countries: "Country",
  languages: "Recorded language",
  originalLanguage: "Original language",
  score: "TMDB score",
  review: "Review",
  status: "TV status",
};

function drawFilters(list) {
  const presets = {
    runtime: [
      ["short", "Under 90 min"],
      ["medium", "90–119 min"],
      ["long", "120+ min"],
    ],
    score: [
      ["6", "6+ / 10"],
      ["7", "7+ / 10"],
      ["8", "8+ / 10"],
      ["9", "9+ / 10"],
    ],
    review: [
      ["yes", "Reviewed"],
      ["no", "Unreviewed"],
    ],
    status: Object.entries(STATUS),
    originalLanguage: [...new Set(list.map(e => languageCode(e.originalLanguage)).filter(Boolean))].sort((a,b) => originalLanguageLabel(a).localeCompare(originalLanguageLabel(b))).map(v => [v, originalLanguageLabel(v)]).concat([["non-en", "Non-English"], ["unknown", "Unknown"]]),
  };
  const active = [];
  const version = !dfPanel.hidden && list.map((e) => e.id + "@" + e.u).join("|");
  if (!dfPanel.hidden && drawFilters.version !== version) {
    drawFilters.version = version;
    const focus = document.activeElement.dataset.extra;
    $("#extra-filters").innerHTML =
      Object.entries(extraNames)
        .map(([k, label]) => {
          const vals =
            presets[k] ||
            [
              ...new Set(
                list.flatMap((e) => k === "release" ? (e.year ? [String(e.year)] : []) : k === "countries" ? e.countries.map(countryName).filter(Boolean) : k === "languages" ? e.languages.map(recordedLanguageName).filter(Boolean) : e[k]),
              ),
            ]
              .sort((a, b) => (k === "release" ? b - a : a.localeCompare(b)))
              .map((v) => [v, v]);
          return (
            '<select aria-label="' +
            label +
            '" data-extra="' +
            k +
            '">' +
            option("", label) +
            vals.map(([v, t]) => option(v, t)).join("") +
            "</select>"
          );
        })
        .join("") +
      '<small>TMDB filters use cached scores. <button class="plink" data-new="scores">Load missing scores</button></small>';

    if (focus) document.querySelector('[data-extra="' + focus + '"]')?.focus({ preventScroll: true });
  }
  if (!dfPanel.hidden)
    for (const node of document.querySelectorAll("[data-extra]"))
      node.value = ui.extra[node.dataset.extra] || "";
  for (const [k, v] of Object.entries(ui.extra))
    active.push([k, presets[k]?.find((a) => a[0] === v)?.[1] || v]);
  if (ui.kind !== "all") active.push(["kind", ui.kind === "tv" ? "TV" : "Films"]);
  if (ui.fy !== "all") active.push(["fy", ui.fy]);
  if (ui.fm !== "all") active.push(["fm", MONTHS[+ui.fm - 1]]);
  if (ui.fr !== "any") active.push(["fr", $("#fr").selectedOptions[0].textContent]);
  for (const [k, label] of [
    ["liked", "Liked"],
    ["fav", "Favourites"],
    ["watching", "Watching"],
  ])
    if (ui[k]) active.push([k, label]);
  $("#active-filters").innerHTML =
    active
      .map(
        ([k, label]) =>
          '<button class="chip" data-remove-filter="' +
          k +
          '" aria-label="Remove ' +
          esc(label) +
          '">' +
          esc(label) +
          " ×</button>",
      )
      .join("") +
    (active.length ? '<button class="plink" data-remove-filter="all">Clear all</button>' : "");
}

function matchesExtra(e) {
  return Object.entries(ui.extra).every(([k, v]) => {
    if (k === "runtime")
      return (
        e.kind === "film" &&
        e.runtime > 0 &&
        (v === "short"
          ? e.runtime < 90
          : v === "medium"
            ? e.runtime >= 90 && e.runtime < 120
            : e.runtime >= 120)
      );
    if (k === "score") return e.tmdb && cachedScore(scorePath(e))?.vote_average >= +v;
    if (k === "review") return !!e.review.trim() === (v === "yes");
    if (k === "release") return +v === e.year;
    if (k === "status") return e.status === v;
    if (k === "countries") return matchesCountry(e, v);
    if (k === "languages") return matchesRecordedLanguage(e, v);
    if (k === "originalLanguage") return matchesOriginalLanguage(e, v);
    return e[k].includes(v);
  });
}

function initFilters() {
  dfPanel.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      expandFilters(false);
      dfToggle.focus();
    }
  });

  $("#df-clear").onclick = () => {
    ui.extra = {};
    ui.facet = null;
    Object.assign(ui, {
      kind: "all",
      liked: false,
      watching: false,
      fav: false,
      fy: "all",
      fm: "all",
      fr: "any",
      cm: "",
      cd: "",
    });
    renderFilters();
    renderDiary();
  };

  for (const [key, id, target] of [
    ["gridColumns", "diary-cols", "list"],
    ["watchColumns", "watch-cols", "wlist"],
    ["listColumns", "lists-cols", "llist"],
  ]) {
    const menu = $("#" + id);
    try {
      const v = localStorage.getItem("stubs:" + key);
      if (["3", "4", "5", "6"].includes(v)) menu.value = v;
    } catch {}
    function update() {
      const n = +menu.value;
      $("#" + (target === "llist" ? "lists" : target)).style.setProperty(
        "--diary-width",
        n ? "max(228px, calc((100% + 14px) / " + n + " - 14px))" : "232px",
      );
    }
    update();
    menu.onchange = () => {
      if (target === "llist") reflow("smart-grid", () => reflow("franchise-grid", () => reflow(target, update)));
      else reflow(target, update);
      try {
        localStorage.setItem("stubs:" + key, menu.value);
      } catch {}
    };
  }

  dfToggle.onclick = () => {
    expandFilters(dfPanel.hidden);
    drawFilters(all());
  };

  $("#extra-filters").onchange = ({ target: t }) => {
    if (t.value) ui.extra[t.dataset.extra] = t.value;
    else delete ui.extra[t.dataset.extra];
    renderDiary();
  };

  $("#active-filters").onclick = (ev) => {
    const k = ev.target.dataset.removeFilter;
    if (!k) return;
    if (k === "all") return $("#df-clear").click();
    if (k in extraNames) delete ui.extra[k];
    else ui[k] = k === "fr" ? "any" : ["kind", "fy", "fm"].includes(k) ? "all" : false;
    ui.cm = ui.cd = "";
    renderFilters();
    renderDiary();
  };
}

export {
  FACETS,
  columns,
  drawFilters,
  facetMatch,
  facetText,
  gotoFacet,
  initFilters,
  matchesExtra,
  renderFilters,
};
