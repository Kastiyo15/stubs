import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { avgOf, tally } from "../core/library.js";
import { ui, viewState } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { renderStats, statSection } from "../pages/stats.js";
import { tmdb } from "../services/tmdb.js";
import { fxPerson, statGrid, statMore, statNote, statPanel, statRank } from "./charts.js";
import { canLookUp } from "../services/film-access.js";

function statPeople({ u }) {
  const cast = tally(u, "cast"),
    crew = tally(u, "directors");
  if (!cast.length && !crew.length)
    return statNote("Add cast or directors to your diary entries to see rankings.");
  const pane = (heading, people, field, high) => {
    const rows = high ? statRank(people, viewState.personMin) : people;
    const buttons = rows.slice(0, 20).map((r, i) => {
      const initials = r.name
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join("");
      return (
        '<button class="person-line" ' +
        fxPerson(field)(r) +
        '><span class="pos">' +
        (i + 1) +
        '</span><span class="face" data-face="' +
        esc(r.name) +
        '">' +
        esc(initials) +
        '</span><span class="who"><b>' +
        esc(r.name) +
        "</b><small>" +
        r.n +
        (r.n === 1 ? " title" : " titles") +
        " · " +
        r.r +
        " rated</small></span><strong>" +
        (r.r ? avgOf(r) + " ★" : "–") +
        "</strong></button>"
      );
    });
    return people.length
      ? statPanel(
          heading,
          buttons.length
            ? statMore(buttons, 5, "people", rows.length > 20 ? "Show top 20" : undefined)
            : statNote("No one meets the minimum yet. Try a lower threshold."),
        )
      : "";
  };
  return (
    '<div class="people-filter"><label>Minimum rated titles for highest rated <select id="person-min">' +
    [2, 3, 5, 10]
      .map((n) => "<option" + (n === viewState.personMin ? " selected" : "") + ">" + n + "</option>")
      .join("") +
    "</select></label></div>" +
    statGrid(
      pane("Most logged actors", cast, "cast", false) +
        pane("Highest rated actors", cast, "cast", true) +
        pane("Most logged directors & creators", crew, "directors", false) +
        pane("Highest rated directors & creators", crew, "directors", true),
    )
  );
}

let faceObserver,
  faceBusy = 0;

const faceQueue = [],
  facePending = new Map(),
  faceMemory = new Map();

function runFaces() {
  while (faceBusy < 3 && faceQueue.length) {
    const job = faceQueue.shift(),
      { name, known, nodes } = job;
    if (ui.view !== "stats" || statSection !== "People" || !nodes.some((n) => n.isConnected)) {
      facePending.delete(name);
      continue;
    }
    faceBusy++;
    tmdb("/search/person", { query: name, include_adult: "false" })
      .then((d) => {
        const matches = (d.results || []).filter(
          (p) => String(p.name).toLowerCase() === name.toLowerCase(),
        );
        const best =
          matches.find((p) => (p.known_for || []).some((c) => known.has(c.media_type + c.id))) ||
          (matches.length === 1 ? matches[0] : null);
        const path = safeImg(best?.profile_path),
          entry = { time: Date.now(), path };
        faceMemory.set(name, entry);
        try {
          localStorage.setItem("stubs:face:" + name, JSON.stringify(entry));
        } catch {}
        nodes.forEach((n) => showFace(n, path));
      })
      .catch(() => {})
      .finally(() => {
        facePending.delete(name);
        setTimeout(() => {
          faceBusy--;
          runFaces();
        }, 180);
      });
  }
}

function showFace(node, path) {
  if (!node.isConnected || !safeImg(path)) return;
  const img = new Image();
  img.alt = "";
  img.onload = () => node.replaceChildren(img);
  img.src = IMG + "w185" + path;
}

function bindPeople(u) {
  const min = $("#person-min");
  if (!min) return;
  min.onchange = () => {
    viewState.personMin = +min.value;
    renderStats();
    $("#person-min")?.focus({ preventScroll: true });
  };
  const known = new Map();
  for (const e of u)
    for (const name of [...e.cast, ...e.directors]) {
      if (!known.has(name)) known.set(name, new Set());
      if (e.tmdb) known.get(name).add((e.kind === "tv" ? "tv" : "movie") + e.tmdb);
    }
  function load(node) {
    const name = node.dataset.face;
    let v = faceMemory.get(name);
    try {
      v = v || JSON.parse(localStorage.getItem("stubs:face:" + name));
    } catch {}
    if (v && Date.now() - v.time < 30 * 864e5) return showFace(node, v.path);
    if (!canLookUp()) return;
    if (facePending.has(name)) {
      facePending.get(name).nodes.push(node);
      return;
    }
    const job = { name, known: known.get(name), nodes: [node] };
    facePending.set(name, job);
    faceQueue.push(job);
    runFaces();
  }
  if (typeof IntersectionObserver !== "undefined")
    faceObserver = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            faceObserver.unobserve(e.target);
            load(e.target);
          }
      },
      { rootMargin: "100px" },
    );
  document
    .querySelectorAll("#stats .face")
    .forEach((n) => (faceObserver ? faceObserver.observe(n) : load(n)));
}

export { bindPeople, faceObserver, statPeople };
