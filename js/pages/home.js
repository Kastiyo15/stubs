import { welcomeHtml } from "../features/welcome.js";
import { franchiseContinuationShelf } from "../features/franchise-integrations.js";
import { continuationSection } from "../features/collection-integrations.js";
import { updateEdges } from "../events/drag-scroll.js";
import { rememberHomeRow, rememberHomeRows, restoreHomeRows } from "../components/home-scroll.js";
import { imgOf } from "../components/artwork.js";
import { CANCEL, popup, titleRows, tool } from "../components/dialog.js";
import { qaBtn } from "../components/quick-actions.js";
import { diaryArt } from "../components/pagination.js";
import { personalStars } from "../components/ratings.js";
import { IMG, MONTHS } from "../core/constants.js";
import { $, RM, esc } from "../core/dom.js";
import { parseDate, plural, today } from "../core/format.js";
import { libraryDomains, savedRows, uniq, watchedRows } from "../core/library.js";
import { ui, viewState } from "../core/state.js";
import { observeCatalogueArtwork } from "../services/franchise-artwork.js";
import { readPref, writePref } from "../core/preferences.js";
import { nextAction, refreshTrackedEpisodes, resumeRows } from "../features/continue-watching.js";
import { FAVI } from "../features/favourites.js";
import { epProgress } from "../features/progress.js";
import { scopedKey } from "../core/library-scope.js";
import { paintRecsCached } from "../features/recommendations.js";
import { homeGoals } from "./goals.js";
import { homeLevel } from "../features/badges.js";
import { diaryRows, episodeLabel, recentTitles } from "../core/episode-diary.js";
import { hasNewEpisodes } from "../core/watching.js";
import { hideEpisodes } from "../core/spoilers.js";
import { episodesOf } from "../services/episodes.js";
import { observeScores, tileScore } from "../services/scores.js";

/* ---------- home + recommendations ---------- */
const RECS = scopedKey("recs");

function shelfArrows(label, controls) {
  const arrow = (dir, name, path) =>
    '<button type="button" data-step="' +
    dir +
    '"' +
    (controls ? ' aria-controls="' + controls + '"' : "") +
    ' aria-label="' +
    name +
    " · " +
    label +
    '"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
    path +
    '"/></svg></button>';
  return (
    '<div class="home-actions" hidden>' +
    arrow(-1, "Previous", "M15 5l-7 7 7 7") +
    arrow(1, "Next", "M9 5l7 7-7 7") +
    "</div>"
  );
}

function homeShelf(id, label, cards) {
  return (
    '<section class="home-section"><div class="home-head"><h2>' +
    (id === "favourites" ? FAVI : "") +
    label +
    "</h2>" +
    shelfArrows(label, "shelf-" + id) +
    '</div><div class="hscroll ' +
    id +
    '" id="shelf-' +
    id +
    '">' +
    cards.join("") +
    "</div></section>"
  );
}

let homeResize;

const SCROLLERS = ".hscroll, .collection-resume-strip";
// A section can hold several rows (the Continue tabs); only the visible one scrolls.
const liveRow = (section) =>
  [...section.querySelectorAll(SCROLLERS)].find((row) => !row.closest("[hidden]")) || null;

function wireShelves(el) {
  for (const section of el.querySelectorAll(".home-section")) {
    const controls = section.querySelector(".home-actions");
    if (!controls) continue;
    const sync = () => {
      const row = liveRow(section);
      section.querySelectorAll(SCROLLERS).forEach(updateEdges);
      if (!row) {
        controls.hidden = true;
        return;
      }
      const max = row.scrollWidth - row.clientWidth;
      controls.hidden = max < 2;
      controls.firstElementChild.disabled = row.scrollLeft < 2;
      controls.lastElementChild.disabled = row.scrollLeft >= max - 2;
    };
    section.querySelectorAll(SCROLLERS).forEach((row) => {
      row.onscroll = () => {
        rememberHomeRow(row);
        sync();
      };
    });
    controls.onclick = (ev) => {
      const btn = ev.target.closest("[data-step]"),
        row = liveRow(section);
      if (!btn || !row?.firstElementChild) return;
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0,
        stride = row.firstElementChild.getBoundingClientRect().width + gap;
      const step = Math.max(1, Math.floor((row.clientWidth + gap + 1) / stride));
      row.scrollBy({
        left: stride * step * Number(btn.dataset.step),
        behavior: RM.matches ? "instant" : "smooth",
      });
    };
    sync();
  }
}

function bindShelves(el) {
  homeResize?.disconnect();
  wireShelves(el);
  if (typeof ResizeObserver !== "undefined") {
    homeResize = new ResizeObserver(() => wireShelves(el));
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
    '<div class="meta"><span class="kind ' + e.kind + '">' + (episodeLabel(e) || (e.kind === "tv" ? "TV" : "Film")) +
    "</span>" + (e.episodes ? "" : personalStars(e.rating)) + "</div>" +
    "</div></button>" + qaBtn(e, { scope: "summary" }) + "</div>"
  );
}

function renderHome(returning = false) {
  viewState.homeContinuationKeys = [];
  const el = $("#home"),
    list = watchedRows();
  // When the page has just been revealed, its old hidden rows are not an
  // authoritative scroll snapshot. Use the last saved visible positions.
  if (!returning) rememberHomeRows(el);
  if (!list.length) {
    $("#count").textContent = "";
    const watchCount = savedRows().length;
    el.innerHTML = !watchCount ? welcomeHtml() :
      '<div class="empty home-empty"><h2>Your diary is empty</h2><p>You have ' + plural(watchCount, "title") + " on your watchlist. Log a viewing to start your diary." +
      '</p><div class="home-empty-actions"><button type="button" class="btn pri" data-act="new">Log a title</button><button type="button" class="btn" data-home-watchlist>View watchlist</button></div></div>';
    if (watchCount) {
      const welcome = el.firstElementChild;
      arrangeHome(el, list);
      el.append(welcome);
      welcome.querySelector("[data-home-watchlist]").onclick = () => $("#v-watch").click();
    }
    finishHome(el);
    return;
  }
  const u = uniq(list),
    ym = today().slice(0, 7),
    rated = u.filter((e) => e.rating > 0),
    avg = rated.length
      ? (rated.reduce((a, e) => a + e.rating, 0) / rated.length).toFixed(2).replace(/0$/, "")
      : "–";
  const monthLogs = diaryRows().filter((e) => e.watched.startsWith(ym)).length;
  $("#count").textContent =
    plural(u.length, "title watched", "titles watched") +
    " · " +
    plural(monthLogs, "log this month", "logs this month") +
    (rated.length ? " · " + avg + " avg ★" : "");
  let h = "";
  const latest = uniq(list, "latest");
  const latestById=new Map(latest.map(e=>[e.id,e]));
  const tracked = [...libraryDomains().tvProgress.values()].map(p=>latestById.get(p.recordId)||p.row).filter(e=>["watching","caught"].includes(e.status));
  const cont = resumeRows().map(({ row }) => latestById.get(row.id) || row);
  const resume = cont.map((e) => {
    const d = episodesOf(e),
      pr = d ? epProgress(e, d) : null;
    const line =
      pr && pr.t
        ? pr.next
          ? (e.status === "caught" ? "New · S" : "Next · S") + pr.next.s + " E" + pr.next.e
          : "All aired watched"
        : e.seasons ? e.seasons + " watched" : "Track episodes";
    const cover = e.po ? IMG + "w185" + e.po : imgOf(e);
    return (
      '<div class="card tv-resume-card"><button type="button" class="cmain" data-detail="' +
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
      (pr?.next?.t && !hideEpisodes() ? '<span class="tv-resume-episode" title="' + esc(pr.next.t) + '">' + esc(pr.next.t) + '</span>' : "") +
      (pr && pr.t
        ? '<span class="bar mini"><i style="width:' +
          Math.round((pr.w / pr.t) * 100) +
          '%"></i></span>'
        : "") +
      "</span></button>" +
      nextAction(e, pr, d) + qaBtn(e, { scope: "summary" }) +
      "</div>"
    );
  });
  const waiting = tracked.filter((e) => e.status === "caught" && !hasNewEpisodes(e, episodesOf(e))).length;
  if (tracked.length)
    h +=
      '<div id="home-watching" hidden><div class="hscroll resume" id="shelf-resume" data-home-row="resume">' +
      resume.join("") +
      "</div>" +
      (cont.length ? "" : '<p class="hint">Nothing in progress right now.</p>') +
      '<div class="home-tools"><button class="chip" data-new="calendar">Release calendar</button>' + (waiting ? '<button class="chip" data-new="caught">Caught up · ' + waiting + "</button>" : "") + "</div></div>";
  const recent = recentTitles().slice(0, 6);
  if (recent.length) h += homeShelf(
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
  h +=
    '<section class="home-section recs-section"><div class="home-head"><h2>' +
    homeNames.recs +
    "</h2>" +
    shelfArrows(homeNames.recs) +
    '</div><div id="recs"></div></section>';
  el.innerHTML = h;
  arrangeHome(el, list);
  finishHome(el);
}

function finishHome(el) {
  paintRecsCached();
  restoreHomeRows(el);
  bindShelves(el);
  bindContinue(el);
  if (el.querySelector("#home-watching")) void refreshTrackedEpisodes();
  observeScores();
  if (diaryArt) {
    diaryArt.disconnect();
    el.querySelectorAll(".cimg[data-art]").forEach((node) => diaryArt.observe(node));
  }
}

const homeNames = {
  resume: "Continue",
  level: "Level and missions",
  goals: "Goals",
  recent: "Recently logged",
  favourites: "Favourites",
  memories: "On this day",
  recs: "Picked for you",
};
// Collections and franchises are tabs inside Continue, so they are switched on or off, not ordered.
const continueTabs = { collections: "Collections tab", franchises: "Franchises tab" };

function homeConfig() {
  const saved = readPref("sections", {}),
    order = [...new Set([...(saved.order || []), ...Object.keys(homeNames)])].filter((k) =>
      Object.hasOwn(homeNames, k),
    );
  // A saved order from before these existed gets them in their usual place.
  for (const k of ["goals", "level"]) if (saved.order && !saved.order.includes(k)) order.splice(order.indexOf("resume") + 1, 0, ...order.splice(order.indexOf(k), 1));
  // Recommendations live on Discover, so they start hidden here until switched on.
  return { order, off: saved.off || ["recs"] };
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
        '<p class="hint">Continue tabs</p>' +
        Object.entries(continueTabs)
          .map(
            ([k, name]) =>
              '<div class="tool-row"><label><input type="checkbox" data-section="' +
              k +
              '" ' +
              (!config.off.includes(k) ? "checked" : "") +
              ">" +
              name +
              "</label></div>",
          )
          .join("") +
        '<p class="hint">Empty sections are hidden.</p><div class="act-row">' + CANCEL + '<button id="save-home" class="btn pri">Save layout</button></div>',
    );
    tool.querySelectorAll("[data-section]").forEach(
      (n) =>
        (n.onchange = () => {
          config.off = [...config.order, ...Object.keys(continueTabs)].filter(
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

let continueTab = "resume";

// One tabbed row replaces three stacked shelves: Watching, Collections, Franchises.
function continueSection(watching, collections, franchises) {
  const strip = (section, id) => {
    const row = section?.querySelector(".collection-resume-strip");
    if (row) row.dataset.homeRow = id;
    return row || null;
  };
  const viewAll = (section) => section?.querySelector(".plink")?.outerHTML || "";
  const count = (node, selector) => node?.querySelectorAll(selector).length || 0;
  const cards = watching ? count(watching, ".resume > .card") : 0;
  const tabs = [
    {
      id: "resume",
      label: "Watching",
      body: watching,
      n: cards,
      link: cards ? '<button type="button" class="plink" data-all="resume">View all</button>' : "",
    },
    {
      id: "collections",
      label: "Collections",
      body: strip(collections, "collections"),
      link: viewAll(collections),
    },
    {
      id: "franchises",
      label: "Franchises",
      body: strip(franchises, "franchises"),
      link: viewAll(franchises),
    },
  ].filter((t) => t.body);
  if (!tabs.length) return null;
  for (const t of tabs) t.n ??= t.body.children.length;
  if (!tabs.some((t) => t.id === continueTab)) continueTab = tabs[0].id;
  const on = (t) => t.id === continueTab,
    node = document.createElement("section");
  node.className = "home-section continue";
  node.id = "home-continue";
  node.innerHTML =
    '<h2 class="continue-section-title">Continue</h2>' +
    '<div class="home-head continue-head"><div class="seg continue-tabs" role="group" aria-label="Continue">' +
    tabs
      .map(
        (t) =>
          '<button type="button" id="continue-tab-' +
          t.id +
          '" data-continue-tab="' +
          t.id +
          '" aria-controls="continue-panel-' +
          t.id +
          '" aria-pressed="' +
          on(t) +
          '">' +
          t.label +
          (t.n ? '<span class="tab-n">' + t.n + "</span>" : "") +
          "</button>",
      )
      .join("") +
    '</div><div class="continue-side">' +
    shelfArrows("Continue") +
    "</div></div>" +
    tabs
      .map(
        (t) =>
          '<div class="continue-panel" id="continue-panel-' +
          t.id +
          '"' +
          (on(t) ? "" : " hidden") +
          "></div>",
      )
      .join("");
  for (const t of tabs) {
    if (t.body.id === "home-watching") t.body.hidden = false;
    node.querySelector("#continue-panel-" + t.id).append(t.body);
  }
  // One footer row under the active tab: its shortcuts on the left, View all on the right.
  const foot = document.createElement("div");
  foot.className = "continue-foot";
  const tools = node.querySelector("#home-watching .home-tools");
  if (tools) {
    tools.dataset.continueLink = "resume";
    tools.hidden = !on(tabs.find((t) => t.id === "resume") || {});
    foot.append(tools);
  }
  foot.insertAdjacentHTML(
    "beforeend",
    tabs
      .map((t) =>
        t.link
          ? '<span class="continue-link" data-continue-link="' + t.id + '"' + (on(t) ? "" : " hidden") + ">" + t.link + "</span>"
          : "",
      )
      .join(""),
  );
  if (foot.children.length) node.append(foot);
  return node;
}

function bindContinue(el) {
  const root = el.querySelector("#home-continue"),
    list = root?.querySelector(".continue-tabs");
  if (!list) return;
  const tabs = [...list.querySelectorAll("[data-continue-tab]")];
  function pick(id, focus) {
    rememberHomeRows(root);
    continueTab = id;
    for (const t of tabs) {
      const active = t.dataset.continueTab === id;
      t.setAttribute("aria-pressed", String(active));
      if (active && focus) t.focus({ preventScroll: true });
    }
    root.querySelectorAll(".continue-panel").forEach((p) => (p.hidden = p.id !== "continue-panel-" + id));
    root.querySelectorAll("[data-continue-link]").forEach((n) => (n.hidden = n.dataset.continueLink !== id));
    restoreHomeRows(root);
    wireShelves(el);
  }
  list.onclick = (ev) => {
    const tab = ev.target.closest("[data-continue-tab]");
    if (tab) pick(tab.dataset.continueTab);
  };
  list.onkeydown = (ev) => {
    const i = tabs.findIndex((t) => t.dataset.continueTab === continueTab),
      to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[ev.key];
    if (to === undefined) return;
    ev.preventDefault();
    pick(tabs[(to + tabs.length) % tabs.length].dataset.continueTab, true);
  };
}

function arrangeHome(el, list) {
  const c = homeConfig(),
    mem = list
      .filter((e) => e.watched < today() && e.watched.slice(5) === today().slice(5))
      .sort((a, b) => b.watched.localeCompare(a.watched));
  const nodes = {
    resume: [],
    level: [c.off.includes("level") ? null : homeLevel(() => ui.view === "home" && renderHome())],
    goals: [c.off.includes("goals") ? null : homeGoals()],
    recent: [el.querySelector(".recent")?.parentElement],
    favourites: [el.querySelector(".favourites")?.parentElement],
    recs: [el.querySelector("#recs")?.parentElement],
    memories: [],
  };
  let franchiseSection = null,
    collectionSection = null;
  const franchises = c.off.includes("franchises") ? {html:"",keys:[],franchiseIds:[]} : franchiseContinuationShelf("home-franchises");
  if (franchises.html) {
    const node=document.createElement("div");
    node.innerHTML=franchises.html;
    franchiseSection = node.firstElementChild;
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
    collectionSection = node.firstElementChild;
  }
  const resumeNode = continueSection(el.querySelector("#home-watching"), collectionSection, franchiseSection);
  if (resumeNode) nodes.resume.push(resumeNode);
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
    '<div class="home-top"><button type="button" class="tonight-card" data-new="tonight">' +
    '<span class="tonight-ic" aria-hidden="true"><svg class="i" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg></span>' +
    '<span class="tonight-copy"><b>Watch Tonight</b><small>Pick something by mood and time</small></span></button>' +
    '<details class="tb-more home-more"><summary class="btn sm" aria-label="Home options">' +
    '<svg class="i" aria-hidden="true" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></svg></summary>' +
    '<div class="tb-more-menu"><button type="button" class="btn sm" data-all="timeline">Timeline</button>' +
    '<button type="button" class="btn sm" data-new="custom">Customise Home</button></div></details></div>';
  for (const k of c.order)
    if (!c.off.includes(k))
      for (const n of nodes[k])
        if (n) {
          const head = n.querySelector(".home-head > h2, .collection-resume-heading > h2");
          if (head && k !== "memories" && k !== "level")
            head.insertAdjacentHTML(
              "afterend",
              '<button class="plink home-all" data-all="' + k + '">View all</button>',
            );
          el.append(n);
        }
  for (const row of el.querySelectorAll(".hscroll[id]:not([data-home-row])"))
    row.dataset.homeRow = row.id.replace(/^shelf-/, "");
  // On phones the shelf links move to the one Home options menu. Keep their
  // original destinations (including filtered collection/franchise views).
  const menu = el.querySelector(".home-more .tb-more-menu");
  const browseLabels = {
    resume: "Continue watching",
    goals: "All goals",
    recent: "All recently logged titles",
    favourites: "All favourites",
    memories: "All on this day",
    recs: "Discover recommendations",
  };
  for (const link of el.querySelectorAll(".home-all, .continue-link > .plink, .memory-panel > .plink")) {
    const label = browseLabels[link.dataset.all] ||
      (link.dataset.collectionsView ? "Collections in progress" :
        link.dataset.franchisesView ? "Franchises in progress" : "");
    if (!label) continue;
    const action = link.cloneNode(false);
    action.className = "btn sm home-browse";
    action.textContent = label;
    menu.append(action);
  }
  const details = menu.closest("details");
  // Even a long menu on a short phone stays scrollable above the navigation.
  details.addEventListener("toggle", () => {
    if (!details.open || !matchMedia("(max-width: 899px)").matches) return;
    const navTop = $("#app > .side").getBoundingClientRect().top;
    const bottom = Math.min(innerHeight, navTop);
    const available = bottom - details.getBoundingClientRect().bottom - 14;
    menu.style.setProperty("--home-menu-available", Math.max(60, available) + "px");
  });
  // Close before launching the existing destination so native dialogs return
  // focus to the Home options trigger, rather than a hidden menu item.
  menu.addEventListener("click", (ev) => {
    if (!ev.target.closest("button")) return;
    details.open = false;
    details.querySelector("summary").focus({ preventScroll: true });
  });
  observeCatalogueArtwork(el);
}

export { RECS, bindShelves, customHome, homeNames, homeShelf, miniCard, renderHome, wireShelves };
