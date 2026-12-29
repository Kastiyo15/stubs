import { observeCatalogueArtwork } from "../services/franchise-artwork.js";
import { franchiseStatistics } from "../features/franchise-integrations.js";
import { beforeStats, afterStats } from "../stats/motion.js";
import { goalsHtml } from "./goals.js";
import { gotoFacet } from "../components/filters.js";
import { diaryArt } from "../components/pagination.js";
import { $ } from "../core/dom.js";
import { all, uniq } from "../core/library.js";
import { ui, viewState } from "../core/state.js";
import { bindShelves } from "./home.js";
import { observeScores } from "../services/scores.js";
import { statActivity } from "../stats/activity.js";
import { longestStreak } from "../stats/charts.js";
import { statOverview } from "../stats/overview.js";
import { bindPeople, faceObserver, statPeople } from "../stats/people.js";
import { bindCompare, statRatings } from "../stats/ratings.js";
import { statTaste } from "../stats/taste.js";
import { statTV } from "../stats/television.js";

let statSection = "Overview";

const statTabs = ["Overview", "Activity", "Ratings", "Taste", "People", "TV", "Goals"];
const showStatSection = (name) => { if (statTabs.includes(name)) statSection = name; };

const statToolbar = (side) =>
  '<div class="stat-toolbar"><nav aria-label="Statistics">' +
  statTabs
    .map((t) => '<button data-stat="' + t + '" aria-pressed="' + (t === statSection) + '">' + t + "</button>")
    .join("") +
  '</nav><div class="stat-filters">' + side + "</div></div>";

function statOther(ctx) {
  return statSection === "Taste"
    ? statTaste(ctx)
    : statSection === "People"
      ? statPeople(ctx)
      : statTV(ctx);
}

function bindAdvanced(el, ctx) {
  faceObserver?.disconnect();
  if (statSection === "People") bindPeople(ctx.u);
  if (statSection !== "Taste") return;
  const map = el.querySelector(".world-map");
  if (!map) return;
  const readout = $("#map-readout"),
    defaultText = readout.textContent;
  map.onpointerover = (ev) => {
    readout.textContent = ev.target.querySelector?.("title")?.textContent || defaultText;
  };
  map.onpointerleave = () => (readout.textContent = defaultText);
  map.onclick = (ev) => {
    const name = ev.target.dataset.country;
    if (name) gotoFacet("countries", name, true);
  };
}

function renderStats(entering = false) {
  const el = $("#stats"),
    base = all();
  const positions = beforeStats(el, statSection, entering);
  // Goals can be set before anything is logged.
  if (statSection === "Goals") {
    const held = el.contains(document.activeElement) && document.activeElement.dataset.stat;
    el.innerHTML = statToolbar('<button type="button" class="btn sm pri" data-goal="new">+ New goal</button>') + goalsHtml();
    if (held) el.querySelector('[data-stat="Goals"]').focus({ preventScroll: true });
    afterStats(el, statSection, positions);
    return;
  }
  if (!base.length) {
    el.innerHTML =
      '<div class="empty"><h3>No stats yet</h3><p>Log a few titles to see your stats.</p><button type="button" class="btn" data-stat="Goals">Set a goal</button></div>' + (ui.year==="all" && ui.skind==="all" ? franchiseStatistics() : "");
    observeCatalogueArtwork(el);
    return;
  }
  const years = [...new Set(base.map((e) => e.watched.slice(0, 4)).filter(Boolean))]
    .sort()
    .reverse();
  if (ui.year !== "all" && !years.includes(ui.year)) ui.year = "all";
  const kb = base.filter((e) => ui.skind === "all" || e.kind === ui.skind);
  const list = ui.year === "all" ? kb : kb.filter((e) => e.watched.startsWith(ui.year));
  const u = uniq(list, "rated", base),
    rated = u.filter((e) => e.rating),
    films = u.filter((e) => e.kind === "film").length;
  const dated = list.filter((e) => e.watched).sort((a, b) => a.watched.localeCompare(b.watched));
  const ctx = {
    kb,
    list,
    u,
    films,
    tv: u.length - films,
    rated,
    dated,
    years,
    mins: dated.reduce((n, e) => n + (e.kind === "film" ? e.runtime : 0), 0),
    streak: longestStreak(dated.map((e) => e.watched)),
  };
  const toolbar =
    statToolbar('<select id="stat-year" aria-label="Viewing year"><option value="all">All time</option>' +
    years.map((y) => "<option>" + y + "</option>").join("") +
    '</select><select id="stat-type" aria-label="Title type"><option value="all">All titles</option><option value="film">Films</option><option value="tv">TV</option></select>' +
    (ui.year !== "all" && list.length
      ? '<button class="btn sm" data-act="year-review">Year in review ↗</button>'
      : ""));
  const focus = el.contains(document.activeElement) ? document.activeElement : null;
  el.innerHTML =
    toolbar +
    (!list.length
      ? '<div class="empty"><h3>No entries for this selection</h3><p>Try a different year or title type.</p></div>'
      : statSection === "Overview"
        ? statOverview(ctx)
        : statSection === "Activity"
          ? statActivity(ctx)
          : statSection === "Ratings"
            ? statRatings(ctx)
            : statOther(ctx));
  $("#stat-year").value = ui.year;
  $("#stat-type").value = ui.skind;
  $("#stat-year").onchange = (ev) => {
    ui.year = ev.target.value;
    renderStats();
  };
  $("#stat-type").onchange = (ev) => {
    ui.skind = ev.target.value;
    renderStats();
  };
  if (focus?.id === "stat-year" || focus?.id === "stat-type")
    $("#" + focus.id).focus({ preventScroll: true });
  if (focus?.dataset.stat)
    el.querySelector('[data-stat="' + statSection + '"]').focus({
      preventScroll: true,
    });
  if (statSection === "Overview") {
    bindShelves(el);
    if (diaryArt) {
      diaryArt.disconnect();
      el.querySelectorAll("[data-art]").forEach((n) => diaryArt.observe(n));
    }
    observeScores();
  }
  if (statSection === "Ratings") bindCompare(rated);
  bindAdvanced(el, ctx);
  afterStats(el, statSection, positions);
  if (statSection === "Overview") observeCatalogueArtwork(el);
}

function handleStatistics(t, a) {
  if (t.dataset.year) {
    ui.year = t.dataset.year;
    return renderStats();
  }
  if (t.dataset.genreSort) {
    viewState.genreOrder = t.dataset.genreSort;
    renderStats();
    $("#stats [data-genre-sort=" + viewState.genreOrder + "]").focus({
      preventScroll: true,
    });
    return;
  }
  if (t.dataset.stat) {
    if (t.dataset.stat === statSection) return;
    statSection = t.dataset.stat;
    return renderStats();
  }
  return false;
}

export { handleStatistics, renderStats, showStatSection, statSection };
