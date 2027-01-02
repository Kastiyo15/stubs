import { plural } from "../core/format.js";
import { readPreferenceRaw } from "../core/preference-store.js";
import { pageIndicator } from "./finishing.js";
import { background, observeArtwork } from "./handoff.js";
import { MONTHS } from "../core/constants.js";
import { $ } from "../core/dom.js";
import { ui } from "../core/state.js";
import { renderDiary } from "../pages/diary.js";
import { renderWatchList } from "../pages/watchlist.js";

/* ---------- diary ---------- */
const diarySizes = [12, 20, 24, 48, 96],
  pageSizes = { grid: 24, list: 20, poster: 48 };

const diaryNav = { page: 1, key: "", scroll: 0 },
  watchNav = { page: 1, key: "", scroll: 0 };

const watchSizes = { grid: 24, list: 20, poster: 48 };

const watchLayout = () => ui.wlayout;

const diaryArt =
  typeof IntersectionObserver === "undefined"
    ? null
    : observeArtwork(
        new IntersectionObserver(
          (entries, observer) => {
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              const node = entry.target;
              observer.unobserve(node);
              if (node.isConnected) background(node, node.dataset.art);
            }
          },
          { rootMargin: "400px 0px" },
        ),
      );

function cardPage(items, watch = false) {
  const state = watch ? watchNav : diaryNav,
    layout = watch ? watchLayout() : ui.layout;
  const control = (id) => $("#" + (watch ? "watch" : "diary") + "-" + id);
  const size = (watch ? watchSizes : pageSizes)[layout],
    total = items.length,
    pages = Math.ceil(total / size);
  const key = JSON.stringify(
    watch
      ? [ui.wq, ui.wsort, ui.wkind, ui.wgenre, ui.wextra, layout, size]
      : [
          ui.q,
          ui.kind,
          ui.liked,
          ui.fav,
          ui.watching,
          ui.fy,
          ui.fm,
          ui.fr,
          ui.diaryLog,
          ui.sort,
          ui.facet,
          ui.extra,
          ui.layout,
          size,
        ],
  );
  if (key !== state.key) {
    state.page = 1;
    state.key = key;
    state.scroll = 0;
  }
  const page = (state.page = Math.max(1, Math.min(state.page, pages))),
    start = (page - 1) * size;
  control("range").hidden = !total;
  control("count").textContent = total
    ? "Showing " +
      (start + 1) +
      "–" +
      Math.min(start + size, total) +
      " of " +
      plural(total, "entry", "entries")
    : "";
  control("size").value = size;
  const nav = control("pages");
  renderPageControls(nav, page, pages);
  return items.slice(start, start + size);
}

function renderPageControls(nav, page, pages, attr = "data-page") {
  const previous = nav.querySelector("[aria-current=page]")?.getBoundingClientRect();
  nav.hidden = pages < 2;
  nav.replaceChildren();
  if (pages > 1) {
    const step = (n, label, icon) =>
      '<button type="button" class="btn sm" ' + attr + '="' +
      n +
      '" aria-label="' +
      label +
      ' page"' +
      (n < 1 || n > pages ? " disabled" : "") +
      '><span class="short">' +
      icon +
      '</span><span class="wide">' +
      label +
      "</span></button>";
    let numbers = "",
      options = "";
    for (let i = 1; i <= pages; i++) {
      options +=
        '<option value="' +
        i +
        '"' +
        (i === page ? " selected" : "") +
        ">Page " +
        i +
        " of " +
        pages +
        "</option>";
      if (
        pages <= 7 ||
        i === 1 ||
        i === pages ||
        Math.abs(i - page) <= 1 ||
        (page <= 4 && i <= 5) ||
        (page >= pages - 3 && i >= pages - 4)
      ) {
        numbers +=
          '<button type="button" class="wide btn sm' +
          (i === page ? ' pri" aria-current="page"' : '"') +
          ' ' + attr + '="' +
          i +
          '" aria-label="Page ' +
          i +
          '">' +
          i +
          "</button>";
      } else if (i === 2 || i === pages - 1) numbers += '<span class="wide">…</span>';
    }
    nav.innerHTML =
      step(page - 1, "Previous", "‹") +
      numbers +
      '<select aria-label="Go to page">' +
      options +
      "</select>" +
      step(page + 1, "Next", "›");
    if (previous?.width) pageIndicator(nav, previous);
  }
}

function goDiaryPage(n) {
  const watch = ui.view === "watch",
    prefix = watch ? "#watch-" : "#diary-";
  (watch ? watchNav : diaryNav).page = n;
  if (watch) renderWatchList();
  else renderDiary();
  $(prefix + "count").focus({ preventScroll: true });
  $(prefix + "range").scrollIntoView({ block: "start" });
}

function initPagination() {
  for (const layout of Object.keys(pageSizes)) {
    try {
      const size = Number(readPreferenceRaw("pageSize:" + layout));
      if (diarySizes.includes(size)) pageSizes[layout] = size;
    } catch {}
  }

  for (const layout in watchSizes) {
    try {
      const n = +readPreferenceRaw("watchSize:" + layout);
      if (diarySizes.includes(n)) watchSizes[layout] = n;
    } catch {}
  }

  $("#diary-size").innerHTML = diarySizes
    .map((n) => '<option value="' + n + '">' + n + " per page</option>")
    .join("");

  $("#watch-size").innerHTML = $("#diary-size").innerHTML;

  $("#fm").innerHTML += MONTHS.map(
    (m, i) => '<option value="' + String(i + 1).padStart(2, "0") + '">' + m + "</option>",
  ).join("");
}

export {
  cardPage,
  diarySizes,
  renderPageControls,
  diaryArt,
  diaryNav,
  goDiaryPage,
  initPagination,
  pageSizes,
  watchLayout,
  watchNav,
  watchSizes,
};
