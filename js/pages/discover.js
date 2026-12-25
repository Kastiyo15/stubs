import { observeCatalogueArtwork } from "../services/franchise-artwork.js";
import { franchiseContinuationShelf, hydrateFranchiseContinuations } from "../features/franchise-integrations.js";
import { continuationSection } from "../features/collection-integrations.js";
import { discoverPreferences } from "../core/discover-preferences-store.js";
import { orderDiscoverCandidates } from "../core/discover-preferences.js";
import { showDiscoverPreferences } from "../features/discover-preferences-panel.js";
import { locationFromResult, locationText, knownLocation } from "../core/title-location.js";
import { countTo, tween, visible } from "../core/feedback.js";
import { featureChange, dismiss, confirmAdd } from "../features/discover-motion.js";
import { featureArtwork } from "../components/handoff.js";
import { updateEdges } from "../events/drag-scroll.js";
import {
  feedback,
  rememberChoice,
  profile,
  match,
  badge,
} from "../features/discovery-taste.js";
import { filtersHtml, bindFilters, applied } from "../features/explore.js";
import { readPref, writePref } from "../core/preferences.js";
import { buildGroups, discoveryQuery, streamQuery, request } from "../features/discovery-feed.js";
import { suggestionInfo } from "../features/suggestion-details.js";
import { freshSuggestions } from "../services/recommendation-source.js";
import { safeImg } from "../core/validation.js";
import { popup, thumb, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc, RM } from "../core/dom.js";
import { today } from "../core/format.js";
import { raw, titleKey } from "../core/library.js";
import { render } from "../core/navigation.js";
import { appState, ui } from "../core/state.js";
import { addWl } from "../features/metadata.js";
import { nopeSet } from "../features/suggestions.js";
import { loadProviders, provHtml, regionCode, services } from "../services/streaming.js";
import { statNote } from "../stats/charts.js";
import { mountSearch } from "../features/discover-search.js";
import { addClearButton } from "../components/finishing.js";
import { openPerson } from "../features/people.js";

function unseen(rows) {
  return freshSuggestions(rows);
}

const tabs = {
  personal: "For You",
  trending: "Trending",
  explore: "Explore",
  people: "People",
  stream: "My Services",
};
let mode = "personal",
  category = "genre",
  page = 1,
  searchQ = "",
  searchView = null,
  keepFocus = false;
let filter = readPref("discoverKind", "both");
if (!["both", "film", "tv"].includes(filter)) filter = "both";
const idOf = (c) => c.kind + c.id;
const icons = {
  prev: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  add: "M12 5v14M5 12h14",
  hide: "M6 6l12 12M18 6L6 18",
  refresh: "M20 10a8 8 0 10-1 7M20 4v6h-6",
  info: "M12 21a9 9 0 100-18 9 9 0 000 18M12 11v5M12 8v.2",
};
function icon(name, label, action = name) {
  return `<button class="disc-icon" data-do="${action}" title="${esc(label)}" aria-label="${esc(label)}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" aria-hidden="true"><path d="${icons[name]}"/></svg></button>`;
}
function poster(c) {
  const title = esc(c.title), loc = locationText(c, true);
  return `<article class="disc-card" data-key="${idOf(c)}">
 <button class="poster-choice" data-disc="${idOf(c)}" data-do="info" title="${title}">
 <span class="disc-art">${c.po ? `<img loading="lazy" alt="" src="${IMG}w342${c.po}">` : '<span class="no-art">Stubs</span>'}
 ${c.va ? `<span class="disc-score">TMDB <strong>${Number(c.va).toFixed(1)}</strong></span>` : ""}</span>
 <b>${title}</b><small><span class="score-slot">${badge(c.match)}</span> ${c.kind === "tv" ? "TV" : "Film"}${c.year ? " · " + esc(c.year) : ""}</small>${loc ? `<small class="title-location" title="${esc(locationText(c))}">${esc(loc)}</small>` : ""}</button>
 <div class="disc-actions">${icon("add", "Add " + c.title + " to Watchlist")}${icon("info", "More info about " + c.title)}${icon("hide", "Not interested in " + c.title)}</div></article>`;
}
function toolbar() {
  const chips = (list, current, attr) =>
    Object.entries(list)
      .map(([id, name]) => `<button class="chip" data-${attr}="${id}" aria-pressed="${id === current}">${name}</button>`)
      .join("");
  const tabButtons = Object.entries(tabs)
    .map(([id, name]) => `<button type="button" data-discovery="${id}" aria-pressed="${!searchQ && id === mode}">${name}</button>`)
    .join("");
  const shuffleIcon = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c5 0 7-12 12-12h3m-3-3 3 3-3 3"/></svg>';
  return `<div class="discover-bar tb"><label class="search"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" id="disc-q" value="${esc(searchQ)}" placeholder="Search films, TV, actors or studios" aria-label="Search Discover" autocomplete="off"></label>
 <select aria-label="Media type" id="disc-kind"><option value="both">Both</option><option value="film">Films</option><option value="tv">TV</option></select>
 <button type="button" class="btn" id="disc-prefs" aria-label="Discover preferences" title="Discover preferences"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg><span class="tb-label">Preferences</span></button></div>
 <div class="disc-tabrow"><div class="vt disc-tabs" role="group" aria-label="Discover sections">${tabButtons}</div>
 <div class="disc-page-actions">${mode === "personal" && !searchQ ? `<button class="btn sm" id="disc-shuffle" title="Shuffle recommendations">${shuffleIcon}Shuffle</button>` : ""}${mode === "stream" && !searchQ ? '<button class="btn sm" data-new="services">Services · ' + services().length + "</button>" : ""}<button class="btn sm" data-new="tonight">Watch Tonight</button></div></div>
 ${mode === "explore" && !searchQ ? '<div class="tb-chips categories">' + chips({ genre: "Genres", rated: "Highly rated", gem: "Hidden gems", ...(Object.keys(applied).length ? { filtered: "Filtered" } : {}) }, category, "category") + "</div>" : ""}
 ${mode === "explore" && !searchQ ? filtersHtml() : ""}<div id="discover-franchises-slot"></div><div id="discover-collections-slot"></div><div id="discover-feed"></div>`;
}
function showFeature(box, items) {
  let index = 0;
  function paint(direction = 1) {
    const old = box.querySelector(".disc-feature[data-key]");
    const focus = old?.contains(document.activeElement) && document.activeElement.dataset.do;
    if (!items.length) {
      box.replaceChildren();
      return;
    }
    index = (index + items.length) % items.length;
    const { c, label } = items[index];
    const meta = [c.kind === "tv" ? "TV" : "Film", c.year, ...c.genres.slice(0, 2)].filter(Boolean);
    box.innerHTML = `<article class="disc-feature" data-key="${idOf(c)}">
 <img alt="" hidden><div class="feature-copy"><div class="feature-reason">${esc(label)}</div>
 <h2 title="${esc(c.title)}">${esc(c.title)}</h2>
 <div class="feature-meta"><span class="score-slot">${badge(c.match)}</span> ${c.va ? `<strong>TMDB ${Number(c.va).toFixed(1)}</strong> · ` : ""}${esc(meta.join(" · "))}<span class="feature-location">${locationText(c) ? " · " + esc(locationText(c)) : ""}</span><span></span></div>
 <p>${esc(c.ov)}</p><div class="feature-buttons"><button class="btn pri sm" data-do="add">+ Watchlist</button><button class="btn sm" data-do="info">More info</button>${icon("hide", "Not interested")}</div></div>
 ${items.length > 1 ? `<div class="feature-nav">${icon("prev", "Previous feature", "back")}<span>${index + 1} / ${items.length}</span>${icon("next", "Next feature", "forward")}</div>` : ""}</article>`;
    const img = box.querySelector("img"),
      extra = box.querySelector(".feature-meta > span:last-child");
    function art(path) {
      if (!path) return;
      featureArtwork(img, IMG + (path === c.po ? "w780" : "w1280") + path);
      img.hidden = false;
      box.firstElementChild.classList.remove("no-feature-art");
    }
    if (!c.backdrop && !c.po) box.firstElementChild.classList.add("no-feature-art");
    art(c.backdrop || c.po);
    if (focus) box.querySelector('[data-do="' + focus + '"]')?.focus({ preventScroll: true });
    featureChange(box, old, direction);
    request((c.kind === "tv" ? "/tv/" : "/movie/") + c.id, {
      append_to_response: "keywords,credits",
    })
      .then((d) => {
        if (!img.isConnected) return;
        Object.assign(c, knownLocation(locationFromResult(d)));
        const loc = locationText(c);
        const line = img.closest(".disc-feature")?.querySelector(".feature-location");
        if (line) line.textContent = loc ? " · " + loc : "";
        const mins = Number(d.runtime || d.episode_run_time?.[0]);
        if (mins > 0) extra.textContent = " · " + mins + (c.kind === "tv" ? " min/ep" : " min");
        if (!c.backdrop) art(safeImg(d.backdrop_path));
      })
      .catch(() => {});
  }
  box.onclick = (e) => {
    const action = e.target.closest("button")?.dataset.do;
    if (action === "back" || action === "forward") {
      index += action === "back" ? -1 : 1;
      paint(action === "back" ? -1 : 1);
    }
  };
  paint();
  return () => {
    items.splice(index, 1);
    paint();
  };
}

let sizeObserver, lazyObserver;
let retained;
function paintDiscoverContinuations(preferences) {
  const franchise = mode === "personal" ? franchiseContinuationShelf("discover-franchises",{discover:true,preferences,kind:filter}) : {html:"",keys:[],franchiseIds:[]};
  const collection = mode === "personal" && filter !== "tv" ? continuationSection("discover-collections", {discover:true,preferences,represented:new Set(franchise.keys),representedFranchises:new Set(franchise.franchiseIds)}) : {html:"",ids:[]};
  for (const [id,result] of [["discover-franchises-slot",franchise],["discover-collections-slot",collection]]) {
    const slot=$("#"+id);
    if (!slot || slot.dataset.markup===result.html) continue;
    const left=slot.querySelector(".collection-resume-strip")?.scrollLeft ?? 0;
    slot.dataset.markup=result.html;
    slot.innerHTML=result.html;
    const strip=slot.querySelector(".collection-resume-strip");
    if (strip) strip.scrollLeft=left;
    if (id==="discover-franchises-slot") observeCatalogueArtwork(slot);
  }
  return [...franchise.keys,...collection.ids.map(id=>"film"+id)];
}
async function renderDiscover(returning = false, outgoing = null) {
  // Reuse the live feed on an unchanged return, including its scroll positions.
  // A different store, changed settings or feedback must still rebuild it.
  const preferences = discoverPreferences();
  const signature = JSON.stringify([
    today(),
    mode,
    filter,
    category,
    page,
    applied,
    preferences,
    regionCode(),
    services(),
    feedback(),
    [...nopeSet()],
    readPref("discoverShuffle", null),
    appState.store.lists.filter(l=>l.franchise===true),
  ]);
  const entries = appState.store.entries;
  if (
    returning === true &&
    retained?.signature === signature &&
    retained.until > Date.now() &&
    retained.key === appState.config.tmdb &&
    retained.entries.length === entries.length &&
    retained.entries.every((entry, i) => entry === entries[i]) &&
    $("#discover-feed .disc-card")
  ) {
    const keys=paintDiscoverContinuations(preferences);
    if (JSON.stringify(keys)===JSON.stringify(retained.continuationKeys)) return;
  }
  retained = {
    signature,
    entries: entries.slice(),
    key: appState.config.tmdb,
    until: Date.now() + 900000,
  };
  sizeObserver?.disconnect();
  lazyObserver?.disconnect();
  const root = $("#discover");
  // Keep the first shelves as inert placeholders while a shuffle is pending.
  // Their scroll positions survive, and only the newest connected request paints.
  const kept = outgoing ? [...root.querySelectorAll("#discover-feed > section")].slice(0, 3) : [];
  const collectionScroll = root.querySelector("#discover-collections .collection-resume-strip")?.scrollLeft || 0,
    franchiseScroll = root.querySelector("#discover-franchises .collection-resume-strip")?.scrollLeft || 0;
  root.innerHTML = toolbar();
  let continuationIds = new Set(paintDiscoverContinuations(preferences));
  const currentRender=retained;
  const collectionStrip=root.querySelector("#discover-collections .collection-resume-strip"), franchiseStrip=root.querySelector("#discover-franchises .collection-resume-strip");
  if (collectionStrip) collectionStrip.scrollLeft=collectionScroll;
  if (franchiseStrip) franchiseStrip.scrollLeft=franchiseScroll;
  currentRender.continuationKeys=[...continuationIds];
  for (const tabs of root.querySelectorAll(".disc-tabs, .categories")) {
    const active = tabs.querySelector('[aria-pressed="true"]');
    if (active)
      tabs.scrollLeft =
        active.getBoundingClientRect().left -
        tabs.getBoundingClientRect().left -
        (tabs.clientWidth - active.offsetWidth) / 2;
  }
  const feed = $("#discover-feed");
  const kind = $("#disc-kind");
  kind.value = filter;
  const reset = () => {
    page = 1;
    renderDiscover();
  };
  $("#disc-prefs").onclick = () => showDiscoverPreferences(reset);
  bindFilters((active) => {
    category = active ? "filtered" : "genre";
    reset();
  });
  kind.onchange = () => {
    filter = kind.value;
    writePref("discoverKind", filter);
    reset();
  };
  root.querySelectorAll("[data-discovery],[data-category]").forEach(
    (b) =>
      (b.onclick = () => {
        if (b.getAttribute("aria-pressed") === "true" && page === 1) return;
        searchQ = "";
        if (b.dataset.discovery) mode = b.dataset.discovery;
        else category = b.dataset.category;
        reset();
      }),
  );
  const box = $("#disc-q");
  addClearButton(box);
  let typing;
  const apply = (value) => {
    const next = value.trim();
    if (next === searchQ) return;
    searchQ = next;
    keepFocus = true;
    renderDiscover();
  };
  if (keepFocus) {
    keepFocus = false;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }
  box.oninput = () => {
    clearTimeout(typing);
    if (!box.value.trim() && searchQ) return apply("");
    // Typing refreshes the results in place; only entering or leaving search rebuilds the page.
    typing = setTimeout(() => {
      const next = box.value.trim();
      if (searchQ && next) {
        searchQ = next;
        searchView?.search(searchQ, filter);
      } else apply(box.value);
    }, 350);
  };
  box.onkeydown = (ev) => {
    if (ev.key === "Enter") {
      clearTimeout(typing);
      ev.preventDefault();
      if (box.value.trim() === searchQ && searchQ) searchView?.search(searchQ, filter);
      else apply(box.value);
    }
    if (ev.key === "Escape" && box.value) {
      box.value = "";
      clearTimeout(typing);
      apply("");
    }
  };
  searchView?.stop();
  searchView = null;
  if (searchQ) {
    for (const id of ["discover-franchises-slot", "discover-collections-slot"]) $("#" + id).replaceChildren();
    if (!appState.config.tmdb.trim()) {
      feed.innerHTML = statNote("Save a TMDB key in Settings to search.");
      return;
    }
    searchView = mountSearch(feed, { poster, suggestionInfo, addWl, rememberChoice, confirmAdd, openPerson, note: statNote });
    searchView.search(searchQ, filter);
    return;
  }
  const day = Math.floor(Date.parse(today() + "T00:00:00Z") / 86400000);
  const saved = readPref("discoverShuffle", null);
  const count = saved?.day === day ? Number(saved.count) || 0 : 0;
  const shuffle = $("#disc-shuffle");
  if (shuffle && outgoing) {
    shuffle.focus({ preventScroll: true });
    tween(shuffle.querySelector("svg"), [{ rotate: "0deg" }, { rotate: "360deg" }], "--panel-time");
  }
  if (shuffle)
    shuffle.onclick = () => {
      writePref("discoverShuffle", { day, count: count + 1 });
      page = 1;
      renderDiscover(false, feed.querySelector(".disc-feature[data-key]"));
    };
  if (!appState.config.tmdb.trim()) {
    feed.innerHTML = statNote("Save a TMDB key in Settings to discover titles.");
    return;
  }
  if (mode === "stream" && !services().length) {
    feed.innerHTML = statNote("Choose your streaming services above.");
    return;
  }
  // Start ordinary recommendations without waiting for franchise metadata.
  // The bounded resolution completes before rows are deduplicated/painted.
  const hydrate = mode==="personal" ? hydrateFranchiseContinuations(preferences,filter) : Promise.resolve();
  async function resolveContinuations() {
    await hydrate;
    if (!feed.isConnected || retained!==currentRender) return false;
    continuationIds=new Set(paintDiscoverContinuations(preferences));
    currentRender.continuationKeys=[...continuationIds];
    return true;
  }
  const taste = profile();
  const groups = buildGroups(mode, filter, category, day + count * 7, preferences);
  if (!groups.length) {
    if (!await resolveContinuations()) return;
    feed.innerHTML = statNote(
      mode === "explore"
        ? "That genre is unavailable for this media type. Try Both or change the filters."
        : "Log some titles with cast and director information first.",
    );
    return;
  }
  if (mode === "stream")
    feed.innerHTML = statNote(
      services()
        .map((s) => s.name)
        .join(" · ") +
        " · " +
        regionCode() +
        " · JustWatch via TMDB",
    );
  const banner = document.createElement("div");
  banner.className = "feature-stage";
  if (outgoing) {
    outgoing.inert = true;
    banner.append(outgoing);
  } else if (mode === "personal")
    banner.innerHTML = '<div class="disc-feature art-loading" aria-hidden="true"></div>';
  feed.append(banner);
  const cards = new Map(),
    featured = [];
  const firstPage = mode === "personal" ? 1 + (((count % 4) + page - 1) % 500) : page;
  async function load(g, n) {
    let rows = await g.load(n);
    if (!rows.length && n > 1 && mode === "personal") rows = await g.load(1);
    return rows;
  }
  sizeObserver = new ResizeObserver((entries) => {
    for (const { target } of entries) target.onscroll?.();
  });
  function draw(g) {
    const replacing = g.el.inert;
    g.el.inert = false;
    const previous = g.el.querySelector(".disc-strip");
    if (previous) sizeObserver.unobserve(previous);
    g.el.innerHTML = `<div class="disc-head"><h2>${esc(g.label)}</h2><div>${icon("refresh", "Refresh " + g.label)}${g.rows.length ? icon("prev", "Scroll left") + icon("next", "Scroll right") : ""}</div></div>
 ${g.rows.length ? '<div class="disc-strip">' + g.rows.map(poster).join("") + "</div>" : statNote(g.error ? "Couldn’t load titles. Try refreshing this row." : "No unseen matches for your preferences on this page.")}`;
    const strip = g.el.querySelector(".disc-strip");
    if (strip) {
      const prev = g.el.querySelector('[data-do="prev"]'),
        next = g.el.querySelector('[data-do="next"]');
      const update = () => {
        updateEdges(strip);
        prev.disabled = strip.scrollLeft <= 1;
        next.disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
      };
      if (replacing && visible(strip))
        tween(
          strip,
          [
            { opacity: 0.6, translate: "0 5px" },
            { opacity: 1, translate: "0 0" },
          ],
          "--page-time",
        );
      strip.onscroll = update;
      sizeObserver.observe(strip);
      update();
    }
  }
  for (const g of groups) {
    const old = kept.shift();
    g.el = old || document.createElement("section");
    if (old) old.inert = true;
    else
      g.el.innerHTML =
        "<h2>" +
        esc(g.label) +
        '</h2><div class="disc-skeleton" role="status" aria-label="Looking for titles"></div>';
    feed.append(g.el);
    g.page = firstPage;
  }
  const initial = groups.slice(0, mode === "personal" ? 3 : 2);
  const results = await Promise.allSettled(initial.map((g) => load(g, firstPage)));
  if (!await resolveContinuations()) return;
  function fresh(rows, g) {
    const available = unseen(rows)
      .filter((c) => !cards.has(idOf(c)) && !continuationIds.has(idOf(c)))
      .map((c) => ({ ...c, reason: g.label, match: match(c, taste, g.label) }))
      .sort((a, b) => (mode === "personal" ? (b.match?.score || 0) - (a.match?.score || 0) : 0));
    return orderDiscoverCandidates(available, g.policy, 12);
  }
  initial.forEach((g, i) => {
    g.error = results[i].status === "rejected";
    g.rows = fresh(results[i].value || [], g);
    for (const c of g.rows) cards.set(idOf(c), c);
    if (mode === "personal" && g.rows.length > 1 && featured.length < 5) {
      const at = g.rows.findIndex((c) => c.backdrop);
      featured.push({
        c: g.rows.splice(Math.max(at, 0), 1)[0],
        label: g.label,
      });
    }
  });
  // Fill the carousel from loaded shelves without fetching off-screen rows.
  if (mode === "personal" && featured.length) {
    for (const g of initial) {
      if (featured.length >= 5) break;
      if (g.rows.length < 4) continue;
      const at = g.rows.findIndex((c) => c.backdrop);
      featured.push({
        c: g.rows.splice(Math.max(at, 0), 1)[0],
        label: g.label,
      });
    }
  }
  initial.forEach(draw);
  const removeFeature = showFeature(banner, featured);
  lazyObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || !feed.isConnected) continue;
        lazyObserver.unobserve(entry.target);
        const g = groups.find((x) => x.el === entry.target);
        load(g, firstPage)
          .then((rows) => {
            if (!feed.isConnected) return;
            g.rows = fresh(rows, g);
            for (const c of g.rows) cards.set(idOf(c), c);
            draw(g);
          })
          .catch(() => {
            if (feed.isConnected) {
              g.rows = [];
              g.error = true;
              draw(g);
            }
          });
      }
    },
    { rootMargin: "360px 0px" },
  );
  groups.slice(initial.length).forEach((g) => lazyObserver.observe(g.el));
  async function awaitRestore(top) {
    await renderDiscover();
    if (ui.view === "discover") window.scrollTo(0, top);
  }
  function remove(c, parts, added = false) {
    if (parts) {
      // Keep the current viewport when a collection spans multiple shelves.
      const top = scrollY;
      awaitRestore(top);
      return;
    }
    cards.delete(idOf(c));
    const g = groups.find((g) => g.rows?.includes(c));
    if (!g) {
      removeFeature();
      return;
    }
    const top = window.scrollY;
    const current = g.el.querySelector(".disc-strip");
    const item = current.querySelector('[data-key="' + idOf(c) + '"]');
    const focused = item?.contains(document.activeElement);
    const at = [...current.children].indexOf(item);
    const finish = dismiss(current, item, added);
    const x = current.scrollLeft;
    g.rows = g.rows.filter((item) => item !== c);
    draw(g);
    const strip = g.el.querySelector(".disc-strip");
    if (strip) strip.scrollLeft = x;
    finish?.(strip);
    if (focused && !finish)
      (
        strip?.children[Math.min(at, strip.children.length - 1)]?.querySelector(".poster-choice") ||
        g.el.querySelector('[data-do="refresh"]')
      )?.focus({ preventScroll: true });
    if (window.scrollY !== top) window.scrollTo({ top, behavior: "instant" });
  }
  async function refresh(g, button) {
    button.disabled = true;
    const n = g.error ? g.page : (g.page % 500) + 1;
    try {
      const rows = fresh(await load(g, n), g);
      if (!feed.isConnected || !g.el.isConnected) return;
      g.page = n;
      if (!rows.length && g.rows.length) {
        toast("No new matches on this page. Try again.");
        return;
      }
      for (const c of g.rows) cards.delete(idOf(c));
      g.rows = rows;
      g.error = false;
      for (const c of rows) cards.set(idOf(c), c);
      draw(g);
    } catch {
      toast("Couldn’t refresh this row. Please try again.");
    } finally {
      button.disabled = false;
    }
  }
  feed.onclick = (e) => {
    const b = e.target.closest("[data-do]");
    if (!b) return;
    const a = b.dataset.do;
    const c = cards.get(b.closest("[data-key]")?.dataset.key);
    if (c) {
      if (a === "info") suggestionInfo(c, { remove });
      if (a === "hide") {
        if (!rememberChoice(c, "hide")) return;
        remove(c);
      }
      if (a === "add" && unseen([c]).length && addWl(c)) {
        confirmAdd(b);
        remove(c, null, true);
      }
      return;
    }
    const g = groups.find((g) => g.el.contains(b));
    if (!g) return;
    if (a === "refresh") return refresh(g, b);
    const strip = g.el.querySelector(".disc-strip");
    strip.scrollBy({
      left: (a === "prev" ? -1 : 1) * strip.clientWidth * 0.85,
      behavior: RM.matches ? "instant" : "smooth",
    });
  };
  if (mode !== "people") {
    feed.insertAdjacentHTML(
      "beforeend",
      `<div class="frow"><button class="btn sm" id="disc-prev" ${page === 1 ? "disabled" : ""}>Previous</button>Page ${page}<button class="btn sm" id="disc-next" ${page >= 500 ? "disabled" : ""}>Next</button></div>`,
    );
    for (const n of [-1, 1])
      $(n < 0 ? "#disc-prev" : "#disc-next").onclick = () => {
        page += n;
        renderDiscover();
        window.scrollTo(0, 0);
      };
  }
}
export { discoveryQuery, renderDiscover, streamQuery, suggestionInfo, unseen };
