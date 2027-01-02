import { readPreferenceRaw, writePreferenceRaw } from "../core/preference-store.js";
import { scrollPage } from "../core/page-scroll.js";
import { matchesCountry, matchesOriginalLanguage, matchesRecordedLanguage, originalLanguageLabel } from "../core/title-location.js";
import { FILTERS as FILTERS_ALL } from "../core/title-filters.js";
import { createFilterPanel, matchesExtra as matchesSharedExtra } from "./filter-panel.js";
import { reflow } from "../core/reflow.js";
import { diaryNav } from "./pagination.js";
import { stars } from "./ratings.js";
import { MONTHS } from "../core/constants.js";
import { $ } from "../core/dom.js";
import { diaryRows } from "../core/episode-diary.js";
import { render } from "../core/navigation.js";
import { ui } from "../core/state.js";
import { renderDiary } from "../pages/diary.js";

const columns = $("#diary-cols");

const diaryPanel = createFilterPanel({
  ids:{toggle:"#df-toggle",panel:"#df-panel",box:"#extra-filters",chips:"#active-filters",clear:"#df-clear",badge:"#df-num"},
  own:[["diaryLog","Log type"],["fy","Year"],["fm","Month"],["fr","Rating"]].map(([key,label])=>({section:"Watched",key,label,node:"#"+key})),
  keys:Object.keys(FILTERS_ALL).filter(k=>!["rating","liked","fav"].includes(k)),
  rows:()=>diaryRows(ui.diaryLog), searchableKeys:["cast","directors"], values:()=>ui.extra,
  apply:next=>{ui.extra=next;renderDiary();},
  reset:()=>{Object.assign(ui,{extra:{},facet:null,kind:"all",liked:false,watching:false,fav:false,fy:"all",fm:"all",fr:"any",diaryLog:"all",cm:"",cd:""});renderFilters();renderDiary();},
  extra:()=>{
    const active=[];
    if(ui.diaryLog!=="all")active.push(["diaryLog",ui.diaryLog==="episodes"?"Episodes only":"Films & whole shows"]);
    if(ui.fy!=="all")active.push(["fy",ui.fy]);
    if(ui.fm!=="all")active.push(["fm",MONTHS[+ui.fm-1]]);
    if(ui.fr!=="any")active.push(["fr",$("#fr").selectedOptions[0]?.textContent || ui.fr]);
    return active;
  },
  clearExtra:k=>{ui[k]=k==="fr"?"any":"all";ui.cm=ui.cd="";renderFilters();renderDiary();}
});
function renderFilters() {
  const years = [
    ...new Set(
      diaryRows(ui.diaryLog)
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
  $("#diaryLog").value = ui.diaryLog;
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
  ui.diaryLog = "all";
  ui.fm = "all";
  ui.cm = ui.cd = "";
  diaryNav.page = 1;
  ui.fy = fromStats ? ui.year : "all";
  ui.kind = fromStats ? ui.skind : "all";
  ui.view = "diary";
  scrollPage(0);
  render();
}

function drawFilters() { diaryPanel.draw(); }

function matchesExtra(e) {
  return matchesSharedExtra(e, ui.extra);
}

function initFilters() {
  diaryPanel.init();

  for (const [key, id, target] of [
    ["gridColumns", "diary-cols", "list"],
    ["watchColumns", "watch-cols", "wlist"],
    ["watchedColumns", "seen-cols", "seen-grid"],
    ["listDetailColumns", "smart-cols", "smart-titles"],
    ["listColumns", "lists-cols", "llist"],
  ]) {
    const menu = $("#" + id);
    try {
      const v = readPreferenceRaw(key);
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
      if (target === "llist") reflow("franchise-grid", () => reflow(target, update));
      else reflow(target, update);
      try {
        writePreferenceRaw(key,menu.value);
      } catch {}
    };
  }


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
