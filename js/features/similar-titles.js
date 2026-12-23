import { popup, thumb, tool } from "../components/dialog.js";
import { sBody, saveTrail } from "../components/sheets.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { yearOf } from "../core/format.js";
import { raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { editor } from "../core/state.js";
import { safeImg } from "../core/validation.js";
import { addWl } from "./metadata.js";
import { nopeSet } from "./suggestions.js";
import { openDetail } from "./title-details.js";
import { scorePath } from "../services/scores.js";
import { tmdb } from "../services/tmdb.js";

// Shortlist potential matches, then require evidence before showing a card.
const relatedCache = new Map();

function storyKeywords(d) {
  const generic =
    /^(?:based on .+|adaptation|remake|reboot|sequel|prequel|spin.?off|franchise|live action|live action and animation|duringcreditsstinger|aftercreditsstinger|woman director|independent film|miniseries|anime|animation|tv show|sitcom|period drama|[a-z]+ language|[0-9]{4}s?|[0-9]+th century|british|american|usa|united states|england|london, england|new york city|los angeles, california|japan|adult animation|nonlinear timeline|ensemble cast|blockbuster|cult film|post credits scene|superhero movie)$/i;
  return new Map(
    (d.keywords?.keywords || d.keywords?.results || [])
      .filter((x) => x.id && x.name && !generic.test(x.name.trim()))
      .map((x) => [x.id, x.name.trim()]),
  );
}

function leadCredits(d) {
  const seen = new Set(),
    people = [];
  for (const c of [...(d.credits?.cast || []), ...(d.aggregate_credits?.cast || [])]) {
    if (!c.id || !c.name || seen.has(c.id) || /^(?:self|himself|herself)\b/i.test(c.character || ""))
      continue;
    seen.add(c.id);
    people.push(c);
  }
  return people.slice(0, 10);
}

async function relatedTitles(e, d, live) {
  const key = scorePath(e),
    cached = relatedCache.get(key);
  if (cached && Date.now() - cached.at < 1800000) return cached.rows;
  const tv = e.kind === "tv",
    type = tv ? "tv" : "movie",
    collection = !tv && d.belongs_to_collection;
  const genres = new Set((d.genres || []).map((g) => g.id)),
    terms = storyKeywords(d),
    actors = leadCredits(d);
  const pool = new Map(),
    short = new Map();
  const valid = (x) =>
    x &&
    Number.isInteger(x.id) &&
    x.id > 0 &&
    x.id !== e.tmdb &&
    !x.adult &&
    (!x.media_type || x.media_type === type) &&
    (x.title || x.name);
  const overlap = (x) =>
    (x.genre_ids || x.genres?.map((g) => g.id) || []).filter((id) => genres.has(id)).length;
  const add = (x) => {
    if (!pool.has(x.id))
      pool.set(x.id, { ...x, actors: new Set(), topics: [], shared: overlap(x), series: false });
    return pool.get(x.id);
  };
  for (const list of [d.recommendations?.results || [], d.similar?.results || []]) {
    for (const [i, x] of list.entries()) {
      if (!valid(x)) continue;
      const item = short.get(x.id) || { x, weight: overlap(x) * 3 };
      item.weight += 1 / (1 + i);
      short.set(x.id, item);
    }
  }
  const tasks = [];
  if (collection?.id)
    tasks.push(async () => {
      const result = await tmdb("/collection/" + collection.id, {});
      for (const x of result.parts || []) if (valid(x)) add(x).series = true;
    });
  for (const actor of actors.slice(0, 2))
    tasks.push(async () => {
      const r = await tmdb("/person/" + actor.id + "/" + type + "_credits", {});
      for (const x of r.cast || []) {
        if (!valid(x) || /^(self|himself|herself)\b/i.test(x.character || "")) continue;
        if (tv ? !(x.episode_count >= 2 || x.order < 6) : !(x.order < 8)) continue;
        if (!overlap(x) && !short.has(x.id)) continue;
        add(x).actors.add(actor.name);
      }
    });
  const shortlist = [...short.values()].sort((a, b) => b.weight - a.weight).slice(0, 6);
  for (const { x } of shortlist)
    tasks.push(async () => {
      if (pool.get(x.id)?.series) return;
      const data = await tmdb("/" + type + "/" + x.id, { append_to_response: "keywords,credits" });
      if (data.id !== x.id || data.adult) return;
      const row = add(x),
        ids = new Set(leadCredits(data).map((a) => a.id));
      for (const a of actors) if (ids.has(a.id)) row.actors.add(a.name);
      row.shared = Math.max(row.shared, overlap(data));
      const other = storyKeywords(data);
      row.topics = [...terms].filter(([id]) => other.has(id)).map(([, name]) => name);
      if (collection?.id && data.belongs_to_collection?.id === collection.id) row.series = true;
    });
  let failures = 0;
  async function worker() {
    while (tasks.length && live()) {
      const task = tasks.shift();
      try {
        await task();
      } catch {
        failures++;
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  if (!live()) return [];
  const rows = [];
  for (const x of pool.values()) {
    const people = [...x.actors],
      topics = x.topics;
    if (
      !x.series &&
      !(
        people.length >= 2 ||
        (people.length && x.shared) ||
        topics.length >= 2 ||
        (topics.length && x.shared)
      )
    )
      continue;
    const reasons = [];
    if (x.series) reasons.push(collection.name || "Same film collection");
    if (people.length) reasons.push("With " + people.slice(0, 2).join(" & "));
    if (topics.length) reasons.push("Shared theme · " + topics.slice(0, 2).join(", "));
    const score =
      (x.series ? 1000 : 0) +
      Math.min(3, people.length) * 12 +
      Math.min(4, topics.length) * 13 +
      Math.min(3, x.shared) * 3 +
      (short.has(x.id) ? 5 : 0);
    rows.push({ ...x, reason: reasons.join(" · "), score });
  }
  rows.sort((a, b) => b.score - a.score || (b.vote_count || 0) - (a.vote_count || 0) || a.id - b.id);
  if (!failures) {
    if (relatedCache.size >= 40) relatedCache.delete(relatedCache.keys().next().value);
    relatedCache.set(key, { at: Date.now(), rows });
  }
  return rows;
}

async function paintRelated(e, d, tail) {
  const live = () => tail.isConnected && editor.sheetKind === "detail" && editor.detail?.id === e.id;
  if (!live()) return;
  tail.innerHTML =
    '<section class="dsec"><span class="lab">Similar titles</span><small class="hint loading">Checking cast and theme matches…</small></section>';
  const allRows = await relatedTitles(e, d, live);
  if (!live()) return;
  const hidden = nopeSet(),
    similar = allRows.filter((x) => !hidden.has(e.kind + x.id)).slice(0, 10);
  if (!similar.length) {
    tail.replaceChildren();
    return;
  }
  tail.innerHTML =
    '<section class="dsec"><span class="lab">Similar titles</span><div class="caststrip related">' +
    similar
      .map(
        (x, i) =>
          '<button data-related="' +
          i +
          '">' +
          (safeImg(x.poster_path)
            ? '<img alt="" loading="lazy" src="' + IMG + "w185" + safeImg(x.poster_path) + '">'
            : '<span class="no-art">Stubs</span>') +
          "<b>" +
          esc(x.title || x.name) +
          "</b><small>" +
          esc(x.reason) +
          "</small></button>",
      )
      .join("") +
    "</div></section>";
  tail.onclick = (ev) => {
    const b = ev.target.closest("[data-related]");
    if (!b) return;
    const x = similar[+b.dataset.related],
      match = raw().find((r) => r.tmdb === x.id && r.kind === e.kind);
    if (match) {
      saveTrail();
      return openDetail(match.id);
    }
    popup(
      x.title || x.name,
      '<p class="hint">' +
        esc(x.reason) +
        "</p>" +
        thumb({ po: safeImg(x.poster_path) }) +
        "<p>" +
        esc(x.overview || "No synopsis available.") +
        '</p><button id="related-add" class="btn pri">Add to watchlist</button>',
    );
    $("#related-add").onclick = () => {
      if (raw().some((r) => r.tmdb === x.id && r.kind === e.kind)) {
        tool.close();
        return toast("Already in your library.");
      }
      if (
        addWl({
          kind: e.kind,
          id: x.id,
          title: x.title || x.name,
          year: yearOf(x),
          po: safeImg(x.poster_path),
        })
      ) {
        tool.close();
        render();
        toast("Added to watchlist.");
      }
    };
  };
}

let relatedObserver;

function queueRelated(e, d, tail) {
  relatedObserver?.disconnect();
  const start = () => paintRelated(e, d, tail).catch(() => tail.replaceChildren());
  if (!("IntersectionObserver" in window) || relatedCache.has(scorePath(e))) return start();
  tail.style.minHeight = "1px";
  const observer = new IntersectionObserver(
    (entries) => {
      if (!tail.isConnected) {
        observer.disconnect();
        return;
      }
      if (entries.some((item) => item.isIntersecting)) {
        observer.disconnect();
        start();
      }
    },
    { root: sBody(), rootMargin: "0px 0px 420px 0px" },
  );
  relatedObserver = observer;
  observer.observe(tail);
}

export { queueRelated, relatedObserver };
