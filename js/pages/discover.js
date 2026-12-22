import { readPref, writePref } from "../core/preferences.js";
import { buildGroups, discoveryQuery, streamQuery, request } from "../features/discovery-feed.js";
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
import { nopeAdd, nopeSet } from "../features/suggestions.js";
import { loadProviders, provHtml, regionCode, services } from "../services/streaming.js";
import { statNote } from "../stats/charts.js";

function unseen(rows) {
  const mine = raw(),
    ids = new Set(mine.map((x) => x.kind + x.tmdb)),
    titles = new Set(mine.map(titleKey)),
    no = nopeSet();
  return rows.filter((c) => {
    const key = c.kind + c.id;
    if (
      !Number.isSafeInteger(c.id) ||
      !c.title ||
      ids.has(key) ||
      titles.has(titleKey(c)) ||
      no.has(key) ||
      c.date > today()
    )
      return false;
    ids.add(key);
    return true;
  });
}

function suggestionInfo(c, repeat, remove) {
  popup(
    c.title,
    '<div class="tool-row">' +
      thumb(c) +
      "<span>" +
      esc([c.year, c.kind === "tv" ? "TV" : "Film", ...c.genres].filter(Boolean).join(" · ")) +
      "<small>TMDB " +
      (c.va ? Number(c.va).toFixed(1) : "–") +
      "</small></span></div><p>" +
      esc(c.ov) +
      '</p><div class="frow"><button class="btn pri" id="disc-add">+ Watchlist</button><button class="btn" id="disc-hide">Not interested</button>' +
      (repeat ? '<button class="btn" id="reroll">Another pick</button>' : "") +
      '</div><div class="dsec" id="availability">Checking availability…</div>',
  );
  const box = $("#availability");
  loadProviders(c.kind, c.id)
    .then((d) => {
      box.innerHTML = provHtml(d);
    })
    .catch(() => (box.textContent = "Availability unavailable."));
  $("#disc-add").onclick = () => {
    if (!unseen([c]).length) return toast("Already in your library.");
    if (addWl(c)) {
      tool.close();
      if (remove) remove(c);
      else render();
      toast("Added to Watchlist.");
    }
  };
  $("#disc-hide").onclick = () => {
    nopeAdd(c.kind + c.id);
    tool.close();
    if (remove) remove(c);
    else if (ui.view === "discover") renderDiscover();
  };
  if (repeat) $("#reroll").onclick = repeat;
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
  page = 1;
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
  const title = esc(c.title);
  return `<article class="disc-card" data-key="${idOf(c)}">
 <button class="poster-choice" data-disc="${idOf(c)}" data-do="info" title="${title}">
 <span class="disc-art">${c.po ? `<img loading="lazy" alt="" src="${IMG}w342${c.po}">` : '<span class="no-art">Stubs</span>'}
 ${c.va ? `<span class="disc-score">TMDB <strong>${Number(c.va).toFixed(1)}</strong></span>` : ""}</span>
 <b>${title}</b><small>${c.kind === "tv" ? "TV" : "Film"}${c.year ? " · " + esc(c.year) : ""}</small></button>
 <div class="disc-actions">${icon("add", "Add " + c.title + " to Watchlist")}${icon("info", "More info about " + c.title)}${icon("hide", "Not interested in " + c.title)}</div></article>`;
}
function toolbar() {
  const chips = (list, current, attr) =>
    Object.entries(list)
      .map(
        ([id, name]) =>
          `<button class="chip" data-${attr}="${id}" aria-pressed="${id === current}">${name}</button>`,
      )
      .join("");
  return `<div class="discover-bar"><div class="disc-tabs">${chips(tabs, mode, "discovery")}</div>
 <div class="disc-options"><select aria-label="Media type" id="disc-kind"><option value="both">Both</option><option value="film">Films</option><option value="tv">TV</option></select>
 ${mode === "personal" ? '<button class="btn sm" id="disc-shuffle" title="Shuffle recommendations">Shuffle</button>' : ""}
 ${mode === "stream" ? '<button class="btn sm" data-new="services">Services · ' + services().length + "</button>" : ""}
 <button class="btn pri sm" data-new="tonight">Watch Tonight</button></div></div>
 ${mode === "explore" ? '<div class="disc-tabs categories">' + chips({ genre: "Genres", rated: "Highly rated", gem: "Hidden gems" }, category, "category") + "</div>" : ""}
 <div id="discover-feed"></div>`;
}
function showFeature(box, items) {
  let index = 0;
  function paint() {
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
 <div class="feature-meta">${c.va ? `<strong>TMDB ${Number(c.va).toFixed(1)}</strong> · ` : ""}${esc(meta.join(" · "))}<span></span></div>
 <p>${esc(c.ov)}</p><div class="feature-buttons"><button class="btn pri sm" data-do="add">+ Watchlist</button><button class="btn sm" data-do="info">More info</button>${icon("hide", "Not interested")}</div></div>
 ${items.length > 1 ? `<div class="feature-nav">${icon("prev", "Previous feature", "back")}<span>${index + 1} / ${items.length}</span>${icon("next", "Next feature", "forward")}</div>` : ""}</article>`;
    const img = box.querySelector("img"),
      extra = box.querySelector(".feature-meta span");
    function art(path) {
      if (!path) return;
      img.src = IMG + (path === c.po ? "w780" : "w1280") + path;
      img.hidden = false;
      box.firstElementChild.classList.remove("no-feature-art");
    }
    if (!c.backdrop && !c.po) box.firstElementChild.classList.add("no-feature-art");
    art(c.backdrop || c.po);
    request((c.kind === "tv" ? "/tv/" : "/movie/") + c.id)
      .then((d) => {
        if (!img.isConnected) return;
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
      paint();
    }
  };
  paint();
  return () => {
    items.splice(index, 1);
    paint();
  };
}

let sizeObserver;
async function renderDiscover() {
  sizeObserver?.disconnect();
  const root = $("#discover");
  root.innerHTML = toolbar();
  for (const tabs of root.querySelectorAll(".disc-tabs")) {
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
  kind.onchange = () => {
    filter = kind.value;
    writePref("discoverKind", filter);
    reset();
  };
  root.querySelectorAll("[data-discovery],[data-category]").forEach(
    (b) =>
      (b.onclick = () => {
        if (b.dataset.discovery) mode = b.dataset.discovery;
        else category = b.dataset.category;
        reset();
      }),
  );
  const day = Math.floor(Date.parse(today() + "T00:00:00Z") / 86400000);
  const saved = readPref("discoverShuffle", null);
  const count = saved?.day === day ? Number(saved.count) || 0 : 0;
  const shuffle = $("#disc-shuffle");
  if (shuffle)
    shuffle.onclick = () => {
      writePref("discoverShuffle", { day, count: count + 1 });
      reset();
    };
  if (!appState.config.tmdb.trim()) {
    feed.innerHTML = statNote("Save a TMDB key in Settings to discover titles.");
    return;
  }
  if (mode === "stream" && !services().length) {
    feed.innerHTML = statNote("Choose your streaming services above.");
    return;
  }
  const groups = buildGroups(mode, filter, category, day + count * 7);
  if (!groups.length) {
    feed.innerHTML = statNote("Log some titles with cast and director information first.");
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
    const previous = g.el.querySelector(".disc-strip");
    if (previous) sizeObserver.unobserve(previous);
    g.el.innerHTML = `<div class="disc-head"><h2>${esc(g.label)}</h2><div>${icon("refresh", "Refresh " + g.label)}${g.rows.length ? icon("prev", "Scroll left") + icon("next", "Scroll right") : ""}</div></div>
 ${g.rows.length ? '<div class="disc-strip">' + g.rows.map(poster).join("") + "</div>" : statNote(g.error ? "Couldn’t load titles. Try refreshing this row." : "No unseen matches on this page.")}`;
    const strip = g.el.querySelector(".disc-strip");
    if (strip) {
      const prev = g.el.querySelector('[data-do="prev"]'),
        next = g.el.querySelector('[data-do="next"]');
      const update = () => {
        prev.disabled = strip.scrollLeft <= 1;
        next.disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
      };
      strip.onscroll = update;
      sizeObserver.observe(strip);
      update();
    }
  }
  for (const g of groups) {
    g.el = document.createElement("section");
    g.el.innerHTML = "<h2>" + esc(g.label) + '</h2><div class="loading hint">Looking for titles…</div>';
    feed.append(g.el);
    g.page = firstPage;
  }
  const results = await Promise.allSettled(groups.map((g) => load(g, firstPage)));
  if (!feed.isConnected) return;
  function fresh(rows) {
    return unseen(rows)
      .filter((c) => !cards.has(idOf(c)))
      .slice(0, 12);
  }
  groups.forEach((g, i) => {
    g.error = results[i].status === "rejected";
    g.rows = fresh(results[i].value || []);
    for (const c of g.rows) cards.set(idOf(c), c);
    if (mode === "personal" && g.rows.length > 1 && featured.length < 5) {
      const at = g.rows.findIndex((c) => c.backdrop);
      featured.push({ c: g.rows.splice(Math.max(at, 0), 1)[0], label: g.label });
    }
    draw(g);
  });
  const removeFeature = showFeature(banner, featured);
  function remove(c) {
    cards.delete(idOf(c));
    const g = groups.find((g) => g.rows.includes(c));
    if (!g) {
      removeFeature();
      return;
    }
    const x = g.el.querySelector(".disc-strip").scrollLeft;
    g.rows = g.rows.filter((item) => item !== c);
    draw(g);
    const strip = g.el.querySelector(".disc-strip");
    if (strip) strip.scrollLeft = x;
  }
  async function refresh(g, button) {
    button.disabled = true;
    const n = g.error ? g.page : (g.page % 500) + 1;
    try {
      const rows = fresh(await load(g, n));
      if (!g.el.isConnected) return;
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
      if (a === "info") suggestionInfo(c, null, remove);
      if (a === "hide") {
        nopeAdd(idOf(c));
        remove(c);
      }
      if (a === "add" && unseen([c]).length && addWl(c)) remove(c);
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
