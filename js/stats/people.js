import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { avgOf, tally } from "../core/library.js";
import { ui, viewState } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { renderStats, statSection } from "../pages/stats.js";
import { tmdb } from "../services/tmdb.js";
import { fxPerson, statNote, statRank } from "./charts.js";
import { aside, h2, inWords, more, num, part, plural, say, score, tab, words } from "./kit.js";
import { canLookUp } from "../services/film-access.js";

/* ---------- drawing ---------- */
const initials = (name) => name.split(/\s+/).slice(0, 2).map((x) => x[0]).join("");
const faceOf = (name, large = false) => '<span class="sx-face" data-face="' + esc(name) + '"' + (large ? " data-large" : "") + ">" + esc(initials(name)) + "</span>";
const titles = (r) => plural(r.n, "title");
const mean = (r) => (r.r ? score(avgOf(r)) : "not rated");
const MOST = 20;
const personLines = (people, field) => '<ol class="sx-people">' + people.map((r, i) => '<li><button type="button" data-row ' + fxPerson(field)(r) + '><span class="place">' + (i + 1) + "</span>" + faceOf(r.name) + "<span><b>" + esc(r.name) + "</b><small>" + titles(r) + ", " + num(r.r) + " rated</small></span><strong>" + (r.r ? score(avgOf(r)) : "–") + "</strong></button></li>").join("") + "</ol>";
const listOf = (people, field, label) => more(label + (people.length > MOST ? "" : " (" + people.length + ")"), people.length ? personLines(people.slice(0, MOST), field) : "");

function actorsPart(cast) {
  const [first, ...rest] = cast, next = rest.slice(0, 4), tied = next.length && next[0].n === first.n;
  return part("actors", '<button type="button" class="sx-lead-face" ' + fxPerson("cast")(first) + ' aria-label="' + esc(first.name) + '">' + faceOf(first.name, true) + '<b class="sx-place" aria-hidden="true">1</b></button><div class="sx-words">' + h2(first.n >= 3 ? first.name + " keeps turning up." : "The faces you know.", "xl") +
    say((first.n >= 3 ? "" : esc(first.name) + " leads with ") + "<b>" + titles(first) + "</b>" + (tied ? ", level with " + esc(next[0].name) : first.n >= 3 ? ", more than any other actor" : "") + "." + (first.r ? " You rate them <b>" + score(avgOf(first)) + "</b> on average." : "")) +
    (next.length ? '<ol class="sx-next">' + next.map((r, i) => '<li><button type="button" ' + fxPerson("cast")(r) + '><span class="sx-face-box">' + faceOf(r.name, true) + '<b class="sx-place" aria-hidden="true">' + (i + 2) + "</b></span><strong>" + esc(r.name) + "</strong><small>" + titles(r) + " " + mean(r) + "</small></button></li>").join("") + "</ol>" : "") +
    (cast.length > 5 ? listOf(cast, "cast", "Show your top " + (cast.length > MOST ? MOST : "actors")) : "") + "</div>", "sx-actors");
}

export function neverMiss(rows) {
  const n = rows.length, low = rows.at(-1).sum / rows.at(-1).r;
  if (n === 1) return rows[0].name + (low >= 4.95 ? " never misses." : " comes out on top.");
  return low >= 4.95 ? "These " + inWords(n) + " never miss." : low >= 4 ? "These " + inWords(n) + " rarely miss." : "Your " + inWords(n) + " highest rated";
}
function lovedPart(cast) {
  const rows = statRank(cast, viewState.personMin), top = rows.slice(0, 5), [first, ...rest] = top;
  const pick = '<label class="sx-pick">Only count people with at least <select id="person-min">' + [2, 3, 5, 10].map((n) => "<option" + (n === viewState.personMin ? " selected" : "") + ">" + n + "</option>").join("") + "</select> rated titles</label>";
  if (!first) return part("loved", words(h2("Your highest rated") + aside("No one has that many rated titles yet. Try a lower number.") + pick));
  const high = avgOf(first), low = avgOf(top.at(-1));
  return part("loved", words('<div class="sx-gold">' + h2(neverMiss(top), "xl") + "</div>" + say(high === low ? "Everything you’ve seen " + (top.length === 1 ? "with them" : "them in") + " averages <b>" + score(high) + "</b>." : "They average from " + score(low) + " to <b>" + score(high) + "</b>.") + pick +
    (rows.length > 5 ? listOf(rows, "cast", rows.length > MOST ? "Show your " + MOST + " highest rated" : "Show them all") : "")) +
    '<div class="sx-loved-faces"><button type="button" class="sx-best" ' + fxPerson("cast")(first) + ">" + faceOf(first.name, true) + '<strong class="sx-m">' + esc(first.name) + "</strong><small>" + titles(first) + "</small></button>" +
    (rest.length ? "<ol>" + rest.map((r) => '<li><button type="button" ' + fxPerson("cast")(r) + ">" + faceOf(r.name, true) + "<strong>" + esc(r.name) + "</strong><small>" + titles(r) + (high === low ? "" : " " + mean(r)) + "</small></button></li>").join("") + "</ol>" : "") + "</div>", "sx-loved-people");
}

// Directors placed by how many of their titles you've seen and how you rate them. Faces that
// would cover each other move down; any that no longer fit stay in the lists underneath.
export function directorSpots(people, { w = 1180, h = 800, boxW = 270, boxH = 88 } = {}) {
  const ns = people.map((r) => r.n), rs = people.map((r) => r.sum / r.r), low = Math.min(...ns), high = Math.max(low + 2, ...ns), top = Math.max(...rs), span = Math.max(1, top - Math.min(...rs)) * 1.12;
  const X = (n) => 3 + (77 * (n - low)) / (high - low), placed = [];
  const spots = people.map((r) => ({ r, x: X(r.n), y: 6 + (88 * (top - r.sum / r.r)) / span })).sort((a, b) => a.y - b.y || b.x - a.x);
  const pw = (100 * boxW) / w, ph = (100 * boxH) / h, clash = (p, q) => Math.abs(p.x - q.x) < pw && Math.abs(p.y - q.y) < ph;
  for (const p of spots) {
    for (let i = 0, q; i < 20 && (q = placed.find((o) => clash(p, o))); i++) p.y = q.y + ph;
    if (p.y <= 95) placed.push(p);
  }
  const step = Math.ceil((high - low) / 8), ticks = [];
  for (let n = low; n <= high; n += step) ticks.push([n, X(n)]);
  // The heading sits in the bottom left when nobody is there.
  return { placed, ticks, room: !placed.some((p) => p.x < 50 && p.y > 58) };
}
function directorsPart(crew) {
  const best = statRank(crew, viewState.personMin), known = [...new Set([...crew.slice(0, 5), ...best.slice(0, 5)])].filter((r) => r.r);
  const drawn = known.length > 3 && new Set(known.map((r) => r.n)).size > 2;
  const text = words(h2("Behind the camera", "xl") + (drawn ? '<p class="sx-say sx-only-wide">Further right, you’ve watched more of them. Higher up, you’ve liked them more.</p>' : "") + '<p class="sx-say' + (drawn ? " sx-only-narrow" : "") + '">The directors and creators you watch most, and the ones you like best.</p>');
  const { placed, ticks, room } = known.length ? directorSpots(known) : {}, chart = !drawn ? "" : '<div class="sx-directors' + (room ? " room" : "") + '">' + (room ? text : "") + '<p class="sx-aside">Loved ↑</p><ol>' + placed.map(({ r, x, y }) => '<li style="left:' + x.toFixed(1) + "%;top:" + y.toFixed(1) + '%"><button type="button" ' + fxPerson("directors")(r) + ">" + faceOf(r.name) + "<span><strong>" + esc(r.name) + "</strong><small>" + titles(r) + ", " + mean(r) + "</small></span></button></li>").join("") +
    '</ol><div aria-hidden="true">' + ticks.map(([n, x]) => '<span style="left:' + x.toFixed(1) + '%">' + n + "</span>").join("") + "<em>titles</em></div></div>";
  const lists = [["Most logged", crew, "Top 20 most logged"], ["Highest rated", best, "Top 20 highest rated"]].map(([name, rows, label]) => rows.length ? '<div class="sx-words"><h3 class="sx-s' + (chart ? " sx-only-narrow" : "") + '">' + name + "</h3><div" + (chart ? ' class="sx-only-narrow"' : "") + ">" + personLines(rows.slice(0, 5), "directors") + "</div>" + listOf(rows, "directors", rows.length > MOST ? label : name + " directors and creators") + "</div>" : "").join("");
  return part("directors", (chart && room ? '<div class="sx-only-narrow">' + text + "</div>" : text) + chart + '<div class="sx-two">' + lists + "</div>", "sx-behind");
}

function statPeople({ u }) {
  const cast = tally(u, "cast"), crew = tally(u, "directors");
  if (!cast.length && !crew.length) return statNote("Add cast or directors to your diary entries to see rankings.");
  return tab("people", (cast.length ? actorsPart(cast) + lovedPart(cast) : "") + (crew.length ? directorsPart(crew) : ""));
}

/* ---------- photos ---------- */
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
  img.src = IMG + (node.dataset.large === undefined ? "w185" : "h632") + path;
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
    .querySelectorAll("#stats [data-face]")
    .forEach((n) => (faceObserver ? faceObserver.observe(n) : load(n)));
}

export { bindPeople, faceObserver, statPeople };
