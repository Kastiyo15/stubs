import { reflow } from "../core/reflow.js";
import { cardAttr, cardImage } from "../components/artwork.js";
import {
  FACETS,
  columns,
  drawFilters,
  facetMatch,
  facetText,
  matchesExtra,
} from "../components/filters.js";
import { cardPage, diaryArt } from "../components/pagination.js";
import { qaBtn } from "../components/quick-actions.js";
import { stars } from "../components/ratings.js";
import { MONTHS } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, parseDate } from "../core/format.js";
import { all, keyer, uniq } from "../core/library.js";
import { ui } from "../core/state.js";
import { STATUS } from "../core/validation.js";
import { FAVI, favInfo } from "../features/favourites.js";
import { epProgress } from "../features/progress.js";
import { makeSearch } from "../features/search.js";
import { renderCal } from "./calendar.js";
import { epsCached } from "../services/omdb.js";
import { observeScores, tileScore } from "../services/scores.js";

function latestTvIds() {
  const list = all().filter((e) => e.kind === "tv"),
    kf = keyer(list),
    m = new Map();
  list
    .sort((a, b) => b.watched.localeCompare(a.watched))
    .forEach((e) => {
      const k = kf(e);
      if (!m.has(k)) m.set(k, e.id);
    });
  return new Set(m.values());
}

function cardProg(e) {
  const d = e.imdb ? epsCached(e.imdb) : null;
  if (!d) return "";
  const pr = epProgress(e, d);
  return pr.t ? " · " + pr.w + "/" + pr.t : "";
}

function diaryItems() {
  const lt = ui.watching ? latestTvIds() : null,
    fi = ui.fav ? favInfo() : null;
  let items = all().filter(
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
  if (q) items = items.filter(makeSearch(q));
  if (Object.keys(ui.extra).length) items = items.filter(matchesExtra);
  if (ui.facet && ["month", "day"].includes(ui.facet.f))
    items = items.filter((e) => facetMatch(e, ui.facet));
  else if (ui.facet) {
    const kf = keyer(items),
      ok = new Set(
        uniq(items)
          .filter((r) => facetMatch(r, ui.facet))
          .map(kf),
      );
    items = items.filter((e) => ok.has(kf(e)));
  }
  return items;
}

function renderDiary(switching = false) {
  if (switching === true) return drawBody();
  return reflow("list", drawBody);
}

function drawBody() {
  const list = all(),
    cal = ui.layout === "calendar";
  columns.hidden = ui.layout !== "grid";
  drawFilters(list);
  const count =
    Object.keys(ui.extra).length +
    [
      ui.kind !== "all",
      ui.watching,
      ui.liked,
      ui.fav,
      ui.fy !== "all",
      ui.fm !== "all",
      ui.fr !== "any",
    ].filter(Boolean).length;
  $("#df-num").hidden = !count;
  $("#df-num").textContent = count;
  $("#sort").disabled = cal;
  let items = diaryItems();
  const byView = cal || (ui.facet && ["month", "day"].includes(ui.facet.f));
  if (ui.facet && !byView) items = uniq(items).map((e) => Object.assign(e, { watched: e.last }));
  $("#facetbar").innerHTML = ui.facet
    ? '<div class="fbar"><span>' +
      FACETS[ui.facet.f] +
      ": <b>" +
      esc(facetText(ui.facet)) +
      "</b> · " +
      (byView
        ? items.length + (items.length === 1 ? " viewing" : " viewings")
        : items.length + (items.length === 1 ? " title" : " titles")) +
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
  const s = ui.sort;
  items.sort((a, b) =>
    s === "title"
      ? a.title.localeCompare(b.title)
      : s === "rating"
        ? b.rating - a.rating || b.watched.localeCompare(a.watched)
        : s === "old"
          ? a.watched.localeCompare(b.watched)
          : b.watched.localeCompare(a.watched),
  );
  const visible = cardPage(items);
  const el = $("#list"),
    latestTv = latestTvIds(),
    fvi = favInfo();
  if (!list.length) {
    el.innerHTML =
      '<div class="empty"><h2>Your diary is empty</h2><p>Log the last film or show you watched, or restore a backup in Settings.</p><button class="btn pri" data-act="new">Log something</button></div>';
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
    mcount[k] = (mcount[k] || 0) + 1;
  });
  const monthShown = {};
  for (const e of visible) {
    const k = mk(e);
    monthShown[k] = (monthShown[k] || 0) + 1;
  }
  let html = "",
    last = "";
  for (const e of visible) {
    const d = parseDate(e.watched);
    if (s === "date" || s === "old") {
      const key = d ? MONTHS[d.getMonth()] + " " + d.getFullYear() : "Undated";
      if (key !== last) {
        html +=
          '<div class="month">' +
          esc(key) +
          " <small>" +
          (monthShown[key] < mcount[key] ? monthShown[key] + " of " : "") +
          mcount[key] +
          (mcount[key] === 1 ? " title" : " titles") +
          "</small></div>";
        last = key;
      }
    }
    const day = d ? d.getDate() : "–",
      mon = d ? MONTHS[d.getMonth()].slice(0, 3) : "";
    html +=
      '<div class="card"><button class="cmain" style="--card-fy:' +
      Number(e.focus ?? 25) +
      '%" data-id="' +
      esc(e.id) +
      '"><div class="cimg"' +
      (diaryArt ? ' data-art="' + esc(cardImage(e)) + '"' : cardAttr(e)) +
      '><span class="cdate"><b>' +
      day +
      "</b> " +
      mon +
      "</span>" +
      tileScore(e) +
      '</div><div class="cbody">' +
      '<div class="t"><span class="title">' +
      esc(e.title) +
      "</span>" +
      (e.year ? '<span class="yr">' + e.year + "</span>" : "") +
      "</div>" +
      '<div class="meta"><span class="row-kind"><span class="kind ' +
      e.kind +
      '">' +
      (e.kind === "tv" ? "TV" + (e.seasons ? " · " + esc(e.seasons) : "") : "Film") +
      "</span>" +
      (e.kind === "tv" && e.status && e.status !== "completed" && latestTv.has(e.id)
        ? '<span class="st-' + e.status + '">' + STATUS[e.status] + cardProg(e) + "</span>"
        : "") +
      '</span><span class="rating-group">' +
      (e.rating
        ? '<span class="stars" aria-label="' + e.rating + ' out of 5">' + stars(e.rating) + "</span>"
        : "") +
      (e.liked ? '<span class="heart" aria-label="Liked">♥</span>' : "") +
      (fvi.set.has(fvi.kf(e))
        ? '<span class="favi" aria-label="Favourite" title="Favourite">' + FAVI + "</span>"
        : "") +
      (e.rewatch ? '<span aria-label="Rewatch" title="Rewatch">↻</span>' : "") +
      '</span></div><span class="row-date">' +
      esc(fmtDate(e.watched) || "Undated") +
      "</span>" +
      (e.review ? '<p class="rev">' + esc(e.review) + "</p>" : "") +
      (e.genres.length
        ? '<div class="tags">' +
          e.genres
            .slice(0, 4)
            .map((g) => '<span class="tag">' + esc(g) + "</span>")
            .join("") +
          "</div>"
        : "") +
      "</div></button>" +
      qaBtn(e) +
      "</div>";
  }
  el.innerHTML = html;
  observeScores();
  if (diaryArt)
    el.querySelectorAll(".cimg[data-art]").forEach((node) => {
      if (node.dataset.art) diaryArt.observe(node);
    });
}

export { latestTvIds, renderDiary };
