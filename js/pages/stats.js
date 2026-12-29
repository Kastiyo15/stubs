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
import { openDayLog, statActivity } from "../stats/activity.js";
import { longestStreak } from "../stats/charts.js";
import { statOverview } from "../stats/overview.js";
import { bindPeople, faceObserver, statPeople } from "../stats/people.js";
import { bindCompare, statRatings } from "../stats/ratings.js";
import { statTaste } from "../stats/taste.js";
import { loadLengths, statTV } from "../stats/television.js";
import { summaryHash } from "../core/routes.js";
import { renderSummary } from "../stats/year-review.js";
import { openWaiting, statWatchlist } from "../stats/watchlist.js";
import { dayEvents, episodeViewings } from "../core/viewing-log.js";
import { episodesOf } from "../services/episodes.js";

let statSection = "Overview";

const statTabs = ["Overview", "Activity", "Ratings", "Taste", "People", "TV", "Watchlist", "Goals"];
const showStatSection = (name) => { if (statTabs.includes(name)) statSection = name; };

const typeSelect =
  '<select id="stat-type" aria-label="Title type"><option value="all">All titles</option><option value="film">Films</option><option value="tv">TV</option></select>';
function wireType(el) {
  const select = el.querySelector("#stat-type");
  select.value = ui.skind;
  select.onchange = () => {
    ui.skind = select.value;
    renderStats();
  };
}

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
  if (viewState.summary) return renderSummary(el);
  const positions = beforeStats(el, statSection, entering);
  // Goals can be set before anything is logged.
  if (statSection === "Goals") {
    const held = el.contains(document.activeElement) && document.activeElement.dataset.stat;
    el.innerHTML = statToolbar('<button type="button" class="btn sm pri" data-goal="new">+ New goal</button>') + goalsHtml();
    if (held) el.querySelector('[data-stat="Goals"]').focus({ preventScroll: true });
    afterStats(el, statSection, positions);
    return;
  }
  if (statSection === "Watchlist") {
    const held = el.contains(document.activeElement) && (document.activeElement.dataset.stat || document.activeElement.id);
    el.innerHTML = statToolbar(typeSelect) + statWatchlist();
    wireType(el);
    // Narrow screens start at the latest month.
    const months = el.querySelector(".stat-pairs")?.parentElement;
    if (months) months.scrollLeft = months.scrollWidth;
    if (held) el.querySelector(held === "stat-type" ? "#stat-type" : '[data-stat="Watchlist"]').focus({ preventScroll: true });
    afterStats(el, statSection, positions);
    return;
  }
  if (!base.length) {
    el.innerHTML =
      '<div class="empty"><h3>No stats yet</h3><p>Log a few titles to see your stats.</p><button type="button" class="btn" data-stat="Goals">Set a goal</button></div>' + (ui.year==="all" && ui.skind==="all" ? franchiseStatistics() : "");
    observeCatalogueArtwork(el);
    return;
  }
  const allEpisodes = episodeViewings(base, episodesOf);
  const years = [...new Set([...base, ...allEpisodes].map((e) => e.watched.slice(0, 4)).filter(Boolean))]
    .sort()
    .reverse();
  if (ui.year !== "all" && !years.includes(ui.year)) ui.year = "all";
  const kb = base.filter((e) => ui.skind === "all" || e.kind === ui.skind);
  const list = ui.year === "all" ? kb : kb.filter((e) => e.watched.startsWith(ui.year));
  const u = uniq(list, "rated", base),
    rated = u.filter((e) => e.rating),
    films = u.filter((e) => e.kind === "film").length;
  const dated = list.filter((e) => e.watched).sort((a, b) => a.watched.localeCompare(b.watched));
  const kindEpisodes = ui.skind === "film" ? [] : allEpisodes,
    episodes = ui.year === "all" ? kindEpisodes : kindEpisodes.filter((x) => x.watched.startsWith(ui.year)),
    allEvents = dayEvents(kb, kindEpisodes),
    events = ui.year === "all" ? allEvents : allEvents.filter((x) => x.watched.startsWith(ui.year));
  const ctx = {
    episodes,
    events,
    allEvents,
    kb,
    list,
    u,
    films,
    tv: u.length - films,
    rated,
    dated,
    years,
    mins: dated.reduce((n, e) => n + (e.kind === "film" ? e.runtime : 0), 0),
    streak: longestStreak(events.map((e) => e.watched)),
  };
  const toolbar =
    statToolbar('<select id="stat-year" aria-label="Viewing year"><option value="all">All time</option>' +
    years.map((y) => "<option>" + y + "</option>").join("") +
    '</select>' + typeSelect +
    (years.length ? '<a class="btn sm" href="' + summaryHash(ui.year === "all" ? years[0] : ui.year) + '">Year in review</a>' : ""));
  const focus = el.contains(document.activeElement) ? document.activeElement : null;
  el.innerHTML =
    toolbar +
    (!list.length && !(episodes.length && ["Activity", "TV"].includes(statSection))
      ? '<div class="empty"><h3>No entries for this selection</h3><p>Try a different year or title type.</p></div>'
      : statSection === "Overview"
        ? statOverview(ctx)
        : statSection === "Activity"
          ? statActivity(ctx)
          : statSection === "Ratings"
            ? statRatings(ctx)
            : statOther(ctx));
  $("#stat-year").value = ui.year;
  $("#stat-year").onchange = (ev) => {
    ui.year = ev.target.value;
    renderStats();
  };
  wireType(el);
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
  if (t.dataset.wait) return openWaiting(t.dataset.wait, t.dataset.v);
  if (t.dataset.lengths) return void loadLengths(renderStats);
  if (t.dataset.dayLog) return openDayLog(t.dataset.dayLog);
  if (t.dataset.stat) {
    if (t.dataset.stat === statSection) return;
    statSection = t.dataset.stat;
    return renderStats();
  }
  return false;
}

export { handleStatistics, renderStats, showStatSection, statSection };
