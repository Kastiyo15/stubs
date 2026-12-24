import { franchiseContinuationShelf } from "../features/franchise-integrations.js";
import { continuationSection } from "../features/collection-integrations.js";
import { updateEdges } from "../events/drag-scroll.js";
import { imgOf } from "../components/artwork.js";
import { popup, titleRows, tool } from "../components/dialog.js";
import { qaBtn } from "../components/quick-actions.js";
import { diaryArt } from "../components/pagination.js";
import { personalStars } from "../components/ratings.js";
import { IMG, MONTHS } from "../core/constants.js";
import { $, RM, esc } from "../core/dom.js";
import { parseDate, today } from "../core/format.js";
import { all, uniq, wlAll } from "../core/library.js";
import { viewState } from "../core/state.js";
import { observeCatalogueArtwork } from "../services/franchise-artwork.js";
import { readPref, writePref } from "../core/preferences.js";
import { nextAction } from "../features/continue-watching.js";
import { FAVI } from "../features/favourites.js";
import { epProgress } from "../features/progress.js";
import { paintRecsCached } from "../features/recommendations.js";
import { epsCached } from "../services/omdb.js";
import { observeScores, tileScore } from "../services/scores.js";

/* ---------- home + recommendations ---------- */
const RECS = "stubs:recs";

function homeShelf(id, label, cards) {
  const arrow = (dir, name, path) =>
    '<button type="button" data-step="' +
    dir +
    '" aria-controls="shelf-' +
    id +
    '" aria-label="' +
    name +
    " · " +
    label +
    '"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
    path +
    '"/></svg></button>';
  return (
    '<section class="home-section"><div class="home-head"><h2>' +
    (id === "favourites" ? FAVI : "") +
    label +
    '</h2><div class="home-actions" hidden>' +
    arrow(-1, "Previous", "M15 5l-7 7 7 7") +
    arrow(1, "Next", "M9 5l7 7-7 7") +
    '</div></div><div class="hscroll ' +
    id +
    '" id="shelf-' +
    id +
    '">' +
    cards.join("") +
    "</div></section>"
  );
}

let homeResize;

function bindShelves(el) {
  homeResize?.disconnect();
  const shelves = [...el.querySelectorAll(".hscroll")];
  function sync(row) {
    const controls = row.previousElementSibling.lastElementChild,
      max = row.scrollWidth - row.clientWidth;
    updateEdges(row);
    controls.hidden = max < 2;
    controls.firstElementChild.disabled = row.scrollLeft < 2;
    controls.lastElementChild.disabled = row.scrollLeft >= max - 2;
  }
  for (const row of shelves) {
    row.onscroll = () => sync(row);
    row.previousElementSibling.lastElementChild.onclick = (ev) => {
      const btn = ev.target.closest("[data-step]");
      if (!btn) return;
      const gap = parseFloat(getComputedStyle(row).columnGap),
        stride = row.firstElementChild.getBoundingClientRect().width + gap;
      const step = Math.max(1, Math.floor((row.clientWidth + gap + 1) / stride));
      row.scrollBy({
        left: stride * step * Number(btn.dataset.step),
        behavior: RM.matches ? "instant" : "smooth",
      });
    };
    sync(row);
  }
  if (typeof ResizeObserver !== "undefined") {
    homeResize = new ResizeObserver(() => shelves.forEach(sync));
    homeResize.observe(el);
  }
}

function miniCard(e, showDate = true) {
  const d = parseDate(e.watched),
    u = showDate && e.bd ? imgOf(e) : e.po ? IMG + "w342" + e.po : imgOf(e);
  return (
    '<div class="card"><button class="cmain" style="--card-fy:' +
    Number(e.focus ?? 25) +
    '%" data-id="' +
    esc(e.id) +
    '"><div class="cimg"' +
    (diaryArt && u ? ' data-art="' + esc(u) + '"' : u ? " style=\"--img:url('" + u + "')\"" : "") +
    ">" +
    tileScore(e) +
    (showDate && d
      ? '<span class="cdate"><b>' +
        d.getDate() +
        "</b> " +
        MONTHS[d.getMonth()].slice(0, 3) +
        "</span>"
      : "") +
    '</div><div class="cbody"><div class="t"><span class="title">' +
    esc(e.title) +
    "</span></div>" +
    '<div class="meta"><span class="kind ' + e.kind + '">' + (e.kind === "tv" ? "TV" : "Film") +
    "</span>" + personalStars(e.rating) + "</div>" +
    "</div></button>" + qaBtn(e, { scope: "summary" }) + "</div>"
  );
}

function renderHome() {
  viewState.homeContinuationKeys = [];
  const el = $("#home"),
    list = all(), collectionScroll = el.querySelector("#home-collections .collection-resume-strip")?.scrollLeft || 0,
    franchiseScroll = el.querySelector("#home-franchises .collection-resume-strip")?.scrollLeft || 0;
  if (!list.length) {
    el.innerHTML =
      '<div class="empty"><h2>Welcome to Stubs</h2><p>Log the last film or show you watched, or restore a backup in Settings.</p><button class="btn pri" data-act="new">Log something</button></div>';
    if (wlAll().length) {
      const welcome = el.firstElementChild;
      arrangeHome(el, list);
      el.append(welcome);
    }
    return;
  }
  const u = uniq(list),
    ym = today().slice(0, 7),
    rated = u.filter((e) => e.rating > 0),
    avg = rated.length
      ? (rated.reduce((a, e) => a + e.rating, 0) / rated.length).toFixed(2).replace(/0$/, "")
      : "–";
  let h =
    '<div class="nums"><div><b>' +
    u.length +
    "</b><span>Titles logged</span></div><div><b>" +
    list.filter((e) => e.watched.startsWith(ym)).length +
    "</b><span>Logs this month</span></div><div><b>" +
    avg +
    "</b><span>Avg ★</span></div></div>";
  const latest = uniq(list, "latest");
  const tracked = latest.filter((e) => e.kind === "tv" && ["watching", "caught"].includes(e.status));
  const cont = tracked.filter((e) => e.status === "watching");
  const resume = cont.map((e) => {
    const d = e.imdb ? epsCached(e.imdb) : null,
      pr = d ? epProgress(e, d) : null;
    const line =
      pr && pr.t
        ? pr.next
          ? "Next · S" + pr.next.s + " E" + pr.next.e
          : "Caught up"
        : e.seasons || "Track episodes";
    const cover = e.po ? IMG + "w185" + e.po : imgOf(e);
    return (
      '<div class="card"><button type="button" class="cmain" data-detail="' +
      esc(e.id) +
      '">' +
      (cover
        ? '<img alt="" loading="lazy" src="' + cover + '">'
        : '<span class="blank-cover"></span>') +
      '<span class="resume-copy"><span class="resume-title"><b title="' +
      esc(e.title) +
      '">' +
      esc(e.title) +
      "</b>" +
      tileScore(e) +
      "</span><small>" +
      esc(line) +
      (pr && pr.t ? "<b>" + pr.w + " / " + pr.t + "</b>" : "") +
      "</small>" +
      (pr && pr.t
        ? '<span class="bar mini"><i style="width:' +
          Math.round((pr.w / pr.t) * 100) +
          '%"></i></span>'
        : "") +
      "</span></button>" +
      nextAction(e, pr) + qaBtn(e, { scope: "summary" }) +
      "</div>"
    );
  });
  h =
    '<div class="home-top ' +
    (cont.length === 1 ? "solo" : cont.length ? "" : "stats-only") +
    '">' +
    (cont.length ? homeShelf("resume", "Continue watching", resume) : "") +
    h +
    "</div>";
  if (tracked.length)
    h +=
      '<div class="home-tools"><button class="btn sm" data-new="calendar">Upcoming episodes</button><button class="btn sm" data-new="caught">Caught up · ' +
      tracked.filter((e) => e.status === "caught").length +
      "</button></div>";
  const recent = latest.sort((a, b) => b.last.localeCompare(a.last)).slice(0, 6);
  h += homeShelf(
    "recent",
    "Recently logged",
    recent.map((e) => miniCard(e)),
  );
  const favs = u
    .filter((e) => e.fav)
    .sort((a, b) => b.rating - a.rating || b.last.localeCompare(a.last));
  if (favs.length)
    h += homeShelf(
      "favourites",
      "Favourites",
      favs.map((e) => miniCard(e, false)),
    );
  h += '<div class="panel"><h2>Recommended for you</h2><div id="recs"></div></div>';
  el.innerHTML = h;
  arrangeHome(el, list);
  const collectionStrip = el.querySelector("#home-collections .collection-resume-strip");
  if (collectionStrip) collectionStrip.scrollLeft = collectionScroll;
  const franchiseStrip = el.querySelector("#home-franchises .collection-resume-strip");
  if (franchiseStrip) franchiseStrip.scrollLeft = franchiseScroll;
  bindShelves(el);
  paintRecsCached();
  observeScores();
  if (diaryArt) {
    diaryArt.disconnect();
    el.querySelectorAll(".cimg[data-art]").forEach((node) => diaryArt.observe(node));
  }
}

const homeNames = {
  resume: "Continue watching & stats",
  collections: "Continue a collection",
  franchises: "Continue a franchise",
  recent: "Recently logged",
  favourites: "Favourites",
  memories: "On this day",
  recs: "Recommendations",
};

function homeConfig() {
  const saved = readPref("sections", {}),
    order = [...new Set([...(saved.order || []), ...Object.keys(homeNames)])].filter((k) =>
      Object.hasOwn(homeNames, k),
    );
  return { order, off: saved.off || [] };
}

function customHome() {
  const config = homeConfig();
  function draw() {
    popup(
      "Customise Home",
      config.order
        .map(
          (k, i) =>
            '<div class="tool-row"><label><input type="checkbox" data-section="' +
            k +
            '" ' +
            (!config.off.includes(k) ? "checked" : "") +
            ">" +
            homeNames[k] +
            '</label><button class="btn sm" aria-label="Move up" data-move="-1" ' +
            (!i ? "disabled" : "") +
            '>↑</button><button class="btn sm" aria-label="Move down" data-move="1" ' +
            (i === config.order.length - 1 ? "disabled" : "") +
            ">↓</button></div>",
        )
        .join("") +
        '<p class="hint">Empty sections are hidden.</p><button id="save-home" class="btn pri">Save layout</button>',
    );
    tool.querySelectorAll("[data-section]").forEach(
      (n) =>
        (n.onchange = () => {
          config.off = config.order.filter(
            (k) => !tool.querySelector('[data-section="' + k + '"]').checked,
          );
        }),
    );
    tool.querySelectorAll("[data-move]").forEach(
      (n) =>
        (n.onclick = () => {
          const i = config.order.indexOf(n.parentElement.querySelector("input").dataset.section);
          config.order.splice(i + Number(n.dataset.move), 0, config.order.splice(i, 1)[0]);
          draw();
        }),
    );
    $("#save-home").onclick = () => {
      if (writePref("sections", config)) {
        tool.close();
        renderHome();
      }
    };
  }
  draw();
}

function arrangeHome(el, list) {
  const c = homeConfig(),
    mem = list
      .filter((e) => e.watched < today() && e.watched.slice(5) === today().slice(5))
      .sort((a, b) => b.watched.localeCompare(a.watched));
  const nodes = {
    resume: [el.querySelector(".home-top"), el.querySelector(".home-tools")],
    recent: [el.querySelector(".recent")?.parentElement],
    favourites: [el.querySelector(".favourites")?.parentElement],
    recs: [el.querySelector("#recs")?.parentElement],
    collections: [],
    franchises: [],
    memories: [],
  };
  const franchises = c.off.includes("franchises") ? {html:"",keys:[],franchiseIds:[]} : franchiseContinuationShelf("home-franchises");
  if (franchises.html) {
    const node=document.createElement("div");
    node.innerHTML=franchises.html;
    nodes.franchises.push(node.firstElementChild);
  }
  const collections = c.off.includes("collections") ? {html:"",ids:[]} :
    continuationSection("home-collections",{represented:new Set(franchises.keys),representedFranchises:new Set(franchises.franchiseIds)});
  const collectionMarkup = collections.html;
  // Deduplicate the generic recommendation shelf against the actual visible
  // collection/franchise suggestions, not hidden or filtered shelves.
  viewState.homeContinuationKeys = [...franchises.keys,...collections.ids.map(id=>"film"+id)];
  if (collectionMarkup) {
    const node = document.createElement("div");
    node.innerHTML = collectionMarkup;
    nodes.collections.push(node.firstElementChild);
  }
  if (mem.length) {
    const m = document.createElement("div");
    m.className = "panel memory-panel";
    m.innerHTML =
      '<h2>On this day</h2><div class="memory-items">' +
      titleRows(mem, 2) +
      '</div><button class="plink" data-all="memories">View all</button>';
    nodes.memories.push(m);
  }
  el.innerHTML =
    '<div class="pair-head start-tools"><button class="btn sm" data-new="tonight">Watch Tonight</button><div class="frow"><button class="plink" data-all="timeline">Timeline</button><button class="plink" data-new="custom">Customise</button></div></div>';
  for (const k of c.order)
    if (!c.off.includes(k))
      for (const n of nodes[k])
        if (n) {
          const head = n.querySelector("h2");
          if (head && k !== "memories" && k !== "collections" && k !== "franchises")
            head.insertAdjacentHTML(
              "beforeend",
              ' <button class="plink" data-all="' + k + '">View all</button>',
            );
          el.append(n);
        }
  observeCatalogueArtwork(el);
}

export { RECS, bindShelves, customHome, homeNames, homeShelf, miniCard, renderHome };
