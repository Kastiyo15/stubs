import { diaryRows, episodeLabel, groupDays, viewingsIn } from "../core/episode-diary.js";
import { reflow } from "../core/reflow.js";
import { libraryCard } from "../components/title-card.js";
import {
  FACETS,
  columns,
  drawFilters,
  facetMatch,
  facetText,
  matchesExtra,
} from "../components/filters.js";
import { cardPage, diaryArt } from "../components/pagination.js";
import { MONTHS } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { parseDate, plural } from "../core/format.js";
import { diaryEntries, keyer, libraryDomains, uniq } from "../core/library.js";
import { ui } from "../core/state.js";
import { STATUS } from "../core/validation.js";
import { favInfo } from "../features/favourites.js";
import { epProgress } from "../features/progress.js";
import { makeSearch } from "../features/search.js";
import { drawRecent } from "../features/recent-activity.js";
import { renderCal } from "./calendar.js";
import { episodesOf } from "../services/episodes.js";
import { observeScores } from "../services/scores.js";
import { compareDiaryDates, compareTitles } from "../core/title-sort.js";
import { titleScore } from "../components/filter-panel.js";
import { rememberFilters } from "../core/filter-memory.js";

function latestTvIds() {
  return new Set([...libraryDomains().tvProgress.values()].map(e=>e.recordId));
}

function cardProg(e) {
  const d = episodesOf(e);
  if (!d) return "";
  const pr = epProgress(e, d);
  return pr.t ? " · " + pr.w + "/" + pr.t : "";
}

function diaryItems() {
  const lt = ui.watching ? latestTvIds() : null,
    fi = ui.fav ? favInfo() : null;
  let items = diaryRows(ui.diaryLog).filter(
    (e) =>
      (ui.kind === "all" || e.kind === ui.kind) &&
      (!ui.liked || e.liked) &&
      (!fi || fi.set.has(fi.kf(e))) &&
      (!ui.watching || (e.status === "watching" && lt.has(e.id))) &&
      (ui.fy === "all" || e.watched.startsWith(ui.fy)),
  );
  if (ui.fr === "4") items = items.filter((e) => e.rating >= 4);
  else if (ui.fr === "3") items = items.filter((e) => e.rating >= 3);
  else if (ui.fr === "un") items = items.filter((e) => !e.rating);
  if (ui.fm !== "all") items = items.filter((e) => e.watched.slice(5, 7) === ui.fm);
  const q = ui.q.trim().toLowerCase();
  if (q) { const match = makeSearch(q); items = items.filter(e => match(e) || (e.episode && (episodeLabel(e).toLowerCase().includes(q) || ("s"+e.episode.season+"e"+e.episode.number).includes(q)))); }
  if (Object.keys(ui.extra).length) items = items.filter(matchesExtra);
  if (ui.facet && ["month", "day"].includes(ui.facet.f))
    items = items.filter((e) => facetMatch(e, ui.facet));
  else if (ui.facet) {
    const kf = keyer(diaryEntries()),
      ok = new Set(
        uniq(items.filter(e => !e.episode), "rated", diaryEntries())
          .filter((r) => facetMatch(r, ui.facet))
          .map(kf),
      );
    items = items.filter((e) => !e.episode && ok.has(kf(e)));
  }
  return items;
}

function renderDiary(switching = false) {
  if (switching === true) return drawBody();
  return reflow("list", drawBody);
}

function drawBody() {
  const list = diaryRows(ui.diaryLog),
    cal = ui.layout === "calendar";
  columns.hidden = ui.layout !== "grid";
  $("#diary-size").hidden = cal;
  drawFilters(list);
  drawRecent();
  rememberFilters();
  const count =
    Object.keys(ui.extra).length +
    [
      ui.fy !== "all",
      ui.fm !== "all",
      ui.fr !== "any",
      ui.diaryLog !== "all",
    ].filter(Boolean).length;
  $("#df-num").hidden = !count;
  $("#df-num").textContent = count;
  $("#sort").disabled = cal;
  let items = diaryItems();
  const byView = cal || (ui.facet && ["month", "day"].includes(ui.facet.f));
  if (ui.facet && !byView) items = uniq(items, "rated", list);
  $("#facetbar").innerHTML = ui.facet
    ? '<div class="fbar"><span>' +
      FACETS[ui.facet.f] +
      ": <b>" +
      esc(facetText(ui.facet)) +
      "</b> · " +
      (byView
        ? plural(items.length, "viewing")
        : plural(items.length, "title")) +
      '</span><button class="btn sm" data-act="facet-clear" type="button">Clear</button></div>'
    : "";
  $("#list").hidden = cal;
  $("#cal").hidden = !cal;
  if (diaryArt) diaryArt.disconnect();
  if (cal) {
    $("#diary-range").hidden = $("#diary-pages").hidden = true;
    $("#list").replaceChildren();
    renderCal(items);
    observeScores();
    return;
  }
  // "Every episode" in Filters shows them one by one.
  if (ui.diaryLog === "all" && !ui.facet) items = groupDays(items);
  const dateOrder = compareDiaryDates(ui.sort === "first" ? "first" : "recent");
  const order = ["recent", "first"].includes(ui.sort) ? dateOrder : compareTitles(ui.sort, titleScore);
  items.sort((a, b) => order(a, b) || dateOrder(a, b));
  const visible = cardPage(items);
  const el = $("#list"),
    latestTv = latestTvIds(),
    fvi = favInfo();
  if (!diaryRows().length) {
    el.innerHTML =
      '<div class="empty"><h2>Your diary is empty</h2><p>Log a film, show or episode with a viewing date. Undated titles are in Watched.</p><button class="btn pri" data-act="new">Log a title</button></div>';
    return;
  }
  if (!items.length) {
    el.innerHTML =
      ui.fav && !favInfo().set.size
        ? '<div class="empty"><h2>No favourites yet</h2><p>Open the ⋯ menu on any diary card and choose Add to favourites.</p></div>'
        : '<div class="empty"><h2>No matches</h2><p>Try a different search or filter.</p></div>';
    return;
  }
  const mk = (e) => {
      const d = parseDate(e.watched);
      return d ? MONTHS[d.getMonth()] + " " + d.getFullYear() : "Undated";
    },
    mcount = {};
  items.forEach((e) => {
    const k = mk(e);
    mcount[k] = (mcount[k] || 0) + viewingsIn([e]);
  });
  const monthShown = {};
  for (const e of visible) {
    const k = mk(e);
    monthShown[k] = (monthShown[k] || 0) + viewingsIn([e]);
  }
  let html = "",
    last = "";
  for (const e of visible) {
    const d = parseDate(e.watched);
    if (ui.sort === "recent" || ui.sort === "first") {
      const key = d ? MONTHS[d.getMonth()] + " " + d.getFullYear() : "Undated";
      if (key !== last) {
        html +=
          '<div class="month">' +
          esc(key) +
          " <small>" +
          (monthShown[key] < mcount[key] ? monthShown[key] + " of " : "") +
          mcount[key] +
          (ui.facet && !byView ? (mcount[key] === 1 ? " title" : " titles") : (mcount[key] === 1 ? " viewing" : " viewings")) +
          "</small></div>";
        last = key;
      }
    }
    const day = d ? d.getDate() : "–",
      mon = d ? MONTHS[d.getMonth()].slice(0, 3) : "";
    html += libraryCard(e,{
      mode:"diary",layout:ui.layout,lazyBackground:!!diaryArt,
      dateBadge:'<span class="cdate"><b>'+day+'</b> '+mon+'</span>',
      statusHtml:!e.episode && !e.episodes && e.kind === "tv" && e.status && e.status !== "completed" && latestTv.has(e.id)
        ? '<span class="st-'+e.status+'">'+STATUS[e.status]+cardProg(e)+'</span>' : "",
      favourite:fvi.set.has(fvi.kf(e)),summary:!!ui.facet&&!byView
    });
  }
  el.innerHTML = html;
  observeScores();
  if (diaryArt)
    el.querySelectorAll(".cimg[data-art]").forEach((node) => {
      if (node.dataset.art) diaryArt.observe(node);
    });
}

export { renderDiary };
