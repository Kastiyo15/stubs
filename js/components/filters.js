import { scrollPage } from "../core/page-scroll.js";
import { matchesCountry, matchesOriginalLanguage, matchesRecordedLanguage, originalLanguageLabel } from "../core/title-location.js";
import { FILTERS as FILTERS_ALL, activeFilters } from "../core/title-filters.js";
import { bindPanel, chipsHtml, drawExtraSelects, matchesExtra as matchesSharedExtra, setPanel } from "./filter-panel.js";
import { reflow } from "../core/reflow.js";
import { diaryNav } from "./pagination.js";
import { stars } from "./ratings.js";
import { MONTHS } from "../core/constants.js";
import { $ } from "../core/dom.js";
import { diaryEntries } from "../core/library.js";
import { render } from "../core/navigation.js";
import { ui } from "../core/state.js";
import { renderDiary } from "../pages/diary.js";

const dfPanel = $("#df-panel"),
  dfToggle = $("#df-toggle"),
  columns = $("#diary-cols");

function expandFilters(open) {
  setPanel(dfPanel, open);
  dfToggle.setAttribute("aria-expanded", String(open));
}

function renderFilters() {
  const years = [
    ...new Set(
      diaryEntries()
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
  if (!["day", "month"].includes(f) && (!fromStats || ui.year === "all")) {
    Object.assign(ui, {seenq:"", seenkind:fromStats ? ui.skind : "all", seenstatus:"all",
      seenextra:{}, seenFacet:{f, v:String(v)}, view:"watched"});
    $("#seenq").value = "";
    scrollPage(0);
    return render();
  }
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
  scrollPage(0);
  render();
}

function drawFilters(list) {
  const active = activeFilters(ui.extra);
  if (!dfPanel.hidden)
    drawExtraSelects($("#extra-filters"), Object.keys(FILTERS_ALL), list, ui.extra, list.map((e) => e.id + "@" + e.u).join("|"));
  // Type and the Watching / Liked / Favourites chips are always visible in the toolbar.
  if (ui.fy !== "all") active.push(["fy", ui.fy]);
  if (ui.fm !== "all") active.push(["fm", MONTHS[+ui.fm - 1]]);
  if (ui.fr !== "any") active.push(["fr", $("#fr").selectedOptions[0].textContent]);
  $("#active-filters").innerHTML = chipsHtml(active);
}

function matchesExtra(e) {
  return matchesSharedExtra(e, ui.extra);
}

function initFilters() {
  bindPanel(dfPanel, dfToggle, () => {
    expandFilters(false);
    dfToggle.focus();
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
    drawFilters(diaryEntries());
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
    if (k in FILTERS_ALL) delete ui.extra[k];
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
