import { popup, thumb, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { today } from "../core/format.js";
import { GM, GT } from "../core/genres.js";
import { all, raw, tally, titleKey, uniq } from "../core/library.js";
import { render } from "../core/navigation.js";
import { appState, ui } from "../core/state.js";
import { addWl } from "../features/metadata.js";
import { recSeeds } from "../features/recommendations.js";
import { nopeAdd, nopeSet, sugItem } from "../features/suggestions.js";
import { ymd } from "./calendar.js";
import { scorePath } from "../services/scores.js";
import { loadProviders, provHtml, regionCode, services } from "../services/streaming.js";
import { tmdb } from "../services/tmdb.js";
import { statNote } from "../stats/charts.js";

let discoveryMode = "personal",
  discoverRun = 0,
  discoverPage = 1;

const discModes = {
  personal: "For you",
  popular: "Popular",
  people: "People",
  rated: "Highly rated",
  gem: "Hidden gems",
  new: "New releases",
  genre: "Genres",
  stream: "My services",
};

function unseen(rows) {
  const mine = raw(),
    ids = new Set(mine.map((x) => x.kind + x.tmdb)),
    titles = new Set(mine.map(titleKey)),
    no = nopeSet();
  return rows.filter((c) => {
    const key = c.kind + c.id;
    if (!c.id || !c.title || ids.has(key) || titles.has(titleKey(c)) || no.has(key) || c.date > today())
      return false;
    ids.add(key);
    return true;
  });
}

async function discoveryQuery(mode, kind, params = {}, page = 1) {
  const tv = kind === "tv",
    when = tv ? "first_air_date" : "primary_release_date",
    p = {
      page,
      sort_by: "popularity.desc",
      include_adult: false,
      [when + ".lte"]: today(),
      "vote_count.gte": 20,
      ...params,
    };
  if (mode === "rated" || mode === "gem")
    Object.assign(p, {
      sort_by: "vote_average.desc",
      "vote_count.gte": mode === "gem" ? 100 : 1000,
      "vote_average.gte": 7,
    });
  if (mode === "gem") p["vote_count.lte"] = 1000;
  if (mode === "new") {
    const d = new Date();
    d.setDate(d.getDate() - 90);
    p[when + ".gte"] = ymd(d);
    p["vote_count.gte"] = 2;
  }
  const j = await tmdb("/discover/" + (tv ? "tv" : "movie"), p);
  return (j.results || []).filter((x) => !x.adult).map((x) => sugItem(x, kind));
}

function streamQuery(ids) {
  return ids.length
    ? {
        watch_region: regionCode(),
        with_watch_providers: ids.join("|"),
        with_watch_monetization_types: "flatrate",
      }
    : {};
}

function suggestionInfo(c, repeat) {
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
      render();
      toast("Added to Watchlist.");
    }
  };
  $("#disc-hide").onclick = () => {
    nopeAdd(c.kind + c.id);
    tool.close();
    if (ui.view === "discover") renderDiscover();
  };
  if (repeat) $("#reroll").onclick = repeat;
}

async function renderDiscover() {
  const root = $("#discover"),
    mode = discoveryMode,
    run = ++discoverRun,
    page = discoverPage;
  root.innerHTML =
    '<div class="pair-head"><div class="frow">' +
    Object.entries(discModes)
      .map(
        ([k, v]) =>
          '<button class="chip" data-discovery="' +
          k +
          '" aria-pressed="' +
          (k === mode) +
          '">' +
          v +
          "</button>",
      )
      .join("") +
    '</div><div class="frow"><button class="btn sm" data-new="services">Services · ' +
    services().length +
    '</button><button class="btn pri sm" data-new="tonight">Watch Tonight</button></div></div><div id="discover-feed"></div>';
  root.querySelectorAll("[data-discovery]").forEach(
    (b) =>
      (b.onclick = () => {
        discoveryMode = b.dataset.discovery;
        discoverPage = 1;
        renderDiscover();
      }),
  );
  const feed = $("#discover-feed");
  if (!appState.config.tmdb.trim()) {
    feed.innerHTML = statNote("Save a TMDB key in Settings to discover titles.");
    return;
  }
  if (mode === "stream" && !services().length) {
    feed.innerHTML = statNote("Choose your streaming services above.");
    return;
  }
  const seeds = recSeeds(),
    liked = uniq(all()).filter((e) => e.rating >= 4),
    seen = new Set(),
    groups = [];
  const group = (label, job) => groups.push({ label, job });
  const pair = (label, k, params) => group(label, () => discoveryQuery(mode, k, params, page));
  if (mode === "personal" && seeds.length) {
    for (const e of seeds.slice(0, 3))
      group("Because you loved " + e.title, async () =>
        ((await tmdb(scorePath(e) + "/recommendations", { page })).results || [])
          .filter((x) => !x.adult)
          .map((x) => sugItem(x, e.kind)),
      );
  } else if (mode === "people") {
    for (const f of ["cast", "directors"])
      for (const person of tally(liked.length ? liked : uniq(all()), f).slice(0, 2)) {
        group((f === "cast" ? "Featuring " : "More from ") + person.name, async () => {
          const result = await tmdb("/search/person", { query: person.name }),
            who = result.results?.find((x) => x.name.toLowerCase() === person.name.toLowerCase());
          if (!who) return [];
          const d = await tmdb("/person/" + who.id + "/combined_credits", {}),
            rows =
              f === "cast"
                ? d.cast
                : d.crew?.filter((x) => ["Director", "Creator", "Executive Producer"].includes(x.job));
          return (rows || [])
            .filter((x) => !x.adult)
            .map((x) => sugItem(x, x.media_type === "tv" ? "tv" : "film"))
            .sort((a, b) => b.pop - a.pop);
        });
      }
  } else if (mode === "genre") {
    for (const g of tally(liked.length ? liked : uniq(all()), "genres")
      .filter((g) => GM[g.name] || GT[g.name])
      .slice(0, 4))
      pair(g.name, GM[g.name] ? "film" : "tv", { with_genres: GM[g.name] || GT[g.name] });
  } else {
    const p = mode === "stream" ? streamQuery(services().map((x) => x.id)) : {};
    if (mode === "stream")
      feed.innerHTML = statNote(
        services()
          .map((x) => x.name)
          .join(" · ") +
          " · " +
          regionCode() +
          " · JustWatch via TMDB",
      );
    pair("Films", "film", p);
    pair("TV shows", "tv", p);
  }
  if (!groups.length) {
    feed.innerHTML = statNote("Log some titles with cast and genre information first.");
    return;
  }
  const cards = [];
  feed.onclick = (ev) => {
    const b = ev.target.closest("[data-disc]");
    if (b) suggestionInfo(cards[b.dataset.disc]);
  };
  for (const g of groups) {
    g.el = document.createElement("section");
    g.el.innerHTML = "<h2>" + esc(g.label) + '</h2><div class="loading hint">Looking for titles…</div>';
    feed.append(g.el);
  }
  const results = await Promise.allSettled(groups.map((g) => g.job()));
  if (run !== discoverRun || !feed.isConnected) return;
  results.forEach((result, i) => {
    const rows = unseen(result.value || [])
      .filter((c) => !seen.has(c.kind + c.id))
      .slice(0, 12);
    const html = rows
      .map((c) => {
        seen.add(c.kind + c.id);
        return (
          '<button class="poster-choice" data-disc="' +
          (cards.push(c) - 1) +
          '">' +
          (c.po
            ? '<img loading="lazy" alt="" src="' + IMG + "w342" + c.po + '">'
            : '<span class="no-art">Stubs</span>') +
          '<b title="' +
          esc(c.title) +
          '">' +
          esc(c.title) +
          "</b><small>" +
          esc(c.year || "") +
          " · TMDB " +
          (c.va ? Number(c.va).toFixed(1) : "–") +
          "</small></button>"
        );
      })
      .join("");
    groups[i].el.lastElementChild.outerHTML = html
      ? '<div class="disc-strip">' + html + "</div>"
      : statNote(
          result.status === "rejected"
            ? "Couldn’t load titles. Check your connection and TMDB key."
            : "No unseen matches on this page.",
        );
  });
  if (mode !== "people")
    feed.insertAdjacentHTML(
      "beforeend",
      '<div class="frow"><button class="btn sm" id="disc-prev" ' +
        (page === 1 ? "disabled" : "") +
        ">Previous</button>Page " +
        page +
        '<button class="btn sm" id="disc-next" ' +
        (page >= 500 ? "disabled" : "") +
        ">Next</button></div>",
    );
  for (const [id, n] of [
    ["disc-prev", -1],
    ["disc-next", 1],
  ])
    if ($("#" + id))
      $("#" + id).onclick = () => {
        discoverPage += n;
        renderDiscover();
        window.scrollTo(0, 0);
      };
}

export { discoveryQuery, renderDiscover, streamQuery, suggestionInfo, unseen };
