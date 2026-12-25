// Discover search: films, TV, people and studios from one box.
// People and studios open an in-page view of their work; titles use the same
// poster cards and actions as the rest of Discover.
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { today } from "../core/format.js";
import { raw } from "../core/library.js";
import { fromResult, libraryMatch } from "../core/title-candidates.js";
import { safeImg } from "../core/validation.js";
import { request } from "../services/discovery-requests.js";

const idOf = (c) => c.kind + c.id;
// Talk shows, news and "Self" appearances bury an actor's real credits.
const NOISE = new Set([10767, 10763]);
const COUNTRY = (code) => {
  try { return code ? new Intl.DisplayNames(["en"], { type: "region" }).of(code) : ""; } catch { return code || ""; }
};

export function mountSearch(feed, deps) {
  const { poster, suggestionInfo, addWl, rememberChoice, confirmAdd, note } = deps;
  let token = 0, query = "", kinds = ["film", "tv"], cards = new Map();
  const stack = [];
  const alive = (my) => my === token && feed.isConnected;

  // force: discover rows carry no media_type, so the caller says which kind they are.
  function titles(rows, mediaKey, force) {
    const seen = new Set(), out = [];
    for (const r of rows) {
      if (r.adult) continue;
      const kind = force || ((mediaKey ? r[mediaKey] : r.media_type) === "tv" ? "tv" : "film");
      if (!kinds.includes(kind)) continue;
      const c = fromResult(r, kind);
      if (!c.id || !c.title || seen.has(idOf(c))) continue;
      seen.add(idOf(c));
      out.push(c);
    }
    return out;
  }
  function grid(rows) {
    for (const c of rows) cards.set(idOf(c), c);
    return '<div class="disc-grid">' + rows.map(poster).join("") + "</div>";
  }
  // Mark what is already in the diary or on the watchlist, and drop the redundant add button.
  function decorate(root) {
    const library = raw();
    for (const card of root.querySelectorAll(".disc-card:not([data-marked])")) {
      card.dataset.marked = "1";
      const c = cards.get(card.dataset.key), row = c && libraryMatch(c, library);
      if (!row) continue;
      card.querySelector(".disc-art")?.insertAdjacentHTML("beforeend", '<span class="disc-status">' + (row.wl ? "On watchlist" : "In diary") + "</span>");
      card.querySelector('[data-do="add"]')?.remove();
    }
  }
  const art = (path, name, size = "w185") =>
    '<span class="srch-art">' + (safeImg(path) ? '<img alt="" loading="lazy" src="' + IMG + size + safeImg(path) + '">' : esc((name || "?").trim().slice(0, 2))) + "</span>";
  const studioCard = (s) =>
    '<button type="button" class="srch-card" data-open="studio" data-id="' + s.id + '" data-name="' + esc(s.name) + '" data-logo="' + esc(s.logo_path || "") + '" data-country="' + esc(s.origin_country || "") + '">' +
    art(s.logo_path, s.name, "w154") + '<span class="srch-copy"><b>' + esc(s.name) + "</b><small>" + esc(COUNTRY(s.origin_country) || "Studio") + "</small></span></button>";
  const personCard = (p) =>
    '<button type="button" class="srch-card person" data-open="person" data-id="' + p.id + '" data-name="' + esc(p.name) + '" data-photo="' + esc(p.profile_path || "") + '" data-dept="' + esc(p.known_for_department || "") + '">' +
    art(p.profile_path, p.name) + '<span class="srch-copy"><b>' + esc(p.name) + "</b><small>" +
    esc([p.known_for_department, ...(p.known_for || []).slice(0, 2).map((k) => k.title || k.name)].filter(Boolean).join(" · ")) + "</small></span></button>";

  function paint(html) {
    cards = new Map();
    feed.innerHTML = html;
  }
  function back() {
    const prev = stack.pop();
    if (prev) prev();
  }
  const backButton = () => '<button type="button" class="btn sm" data-back>← Back to results</button>';

  async function results(q, my = ++token) {
    stack.length = 0;
    if (q.length < 2) return paint(note("Type at least two letters to search."));
    paint('<p class="srch-note" role="status">Searching…</p><div class="disc-skeleton" aria-hidden="true"></div>');
    const [multi, companies] = await Promise.allSettled([
      request("/search/multi", { query: q, include_adult: false }),
      request("/search/company", { query: q }),
    ]);
    if (!alive(my)) return;
    if (multi.status === "rejected" && companies.status === "rejected")
      return paint(note("Couldn’t search right now. Check your TMDB key in Settings and try again."));
    const rows = multi.status === "fulfilled" ? multi.value.results || [] : [];
    const people = kinds.length ? rows.filter((r) => r.media_type === "person" && !r.adult).slice(0, 10) : [];
    const studios = companies.status === "fulfilled" ? (companies.value.results || []).slice(0, 10) : [];
    const found = titles(rows.filter((r) => r.media_type !== "person"));
    const html =
      (studios.length ? '<section class="srch-section"><h2>Studios</h2><div class="srch-row">' + studios.map(studioCard).join("") + "</div></section>" : "") +
      (people.length ? '<section class="srch-section"><h2>People</h2><div class="srch-row">' + people.map(personCard).join("") + "</div></section>" : "") +
      (found.length ? '<section class="srch-section"><h2>Films &amp; TV</h2>' + grid(found) + "</section>" : "");
    cards = new Map(found.map((c) => [idOf(c), c]));
    feed.innerHTML = html || note("No results for “" + esc(q) + "”. Try another spelling, or search for a person or studio.");
    decorate(feed);
  }

  async function person(el) {
    const my = ++token, id = el.dataset.id, name = el.dataset.name;
    stack.push(() => results(query));
    paint('<div class="srch-head person">' + backButton() + art(el.dataset.photo, name) + "<div><h2>" + esc(name) + "</h2><small>" + esc(el.dataset.dept || "Person") + '</small></div></div><div class="disc-skeleton" aria-hidden="true"></div>');
    let data;
    try { data = await request("/person/" + id + "/combined_credits"); }
    catch { if (alive(my)) paint('<div class="srch-head">' + backButton() + "</div>" + note("Couldn’t load this person’s credits. Try again.")); return; }
    if (!alive(my)) return;
    const pick = (rows, ok) => {
      const out = titles(rows.filter((r) => !(r.genre_ids || []).some((g) => NOISE.has(g)) && ok(r)), "media_type")
        .sort((a, b) => b.pop - a.pop);
      return out;
    };
    const acting = pick(data.cast || [], (r) => !/^(self|himself|herself|themselves)\b/i.test(r.character || ""));
    const directing = pick((data.crew || []).filter((r) => ["Director", "Creator"].includes(r.job)), () => true);
    const sections = [["Acting", acting], ["Directing", directing]];
    if ((el.dataset.dept || "") === "Directing") sections.reverse();
    const html = sections.filter(([, rows]) => rows.length).map(([label, rows]) =>
      '<section class="srch-section"><h2>' + label + " <small>" + rows.length + "</small></h2>" + grid(rows.slice(0, 36)) +
      (rows.length > 36 ? '<div class="srch-more"><button type="button" class="btn" data-all="' + label + '">Show all ' + rows.length + "</button></div>" : "") + "</section>").join("");
    feed.innerHTML = '<div class="srch-head person">' + backButton() + art(el.dataset.photo, name) + "<div><h2>" + esc(name) + "</h2><small>" + esc(el.dataset.dept || "Person") + "</small></div></div>" +
      (html || note("No films or TV found for this person."));
    cards = new Map([...acting, ...directing].map((c) => [idOf(c), c]));
    feed.__all = Object.fromEntries(sections);
    decorate(feed);
  }

  async function studio(el, sort = "popularity.desc") {
    const my = ++token, id = el.dataset.id, name = el.dataset.name;
    if (!el.dataset.keep) stack.push(() => results(query));
    const sorts = [["popularity.desc", "Most popular"], ["vote_average.desc", "Highest rated"], ["newest", "Newest"], ["oldest", "Oldest"]];
    const head = '<div class="srch-head">' + backButton() + art(el.dataset.logo, name, "w154") + "<div><h2>" + esc(name) + "</h2><small>" +
      esc(COUNTRY(el.dataset.country) || "Studio") + '</small></div><div class="srch-tools"><select id="studio-sort" aria-label="Sort studio titles">' +
      sorts.map(([v, t]) => '<option value="' + v + '"' + (v === sort ? " selected" : "") + ">" + t + "</option>").join("") + "</select></div></div>";
    paint(head + '<div class="disc-skeleton" aria-hidden="true"></div>');
    const params = (tv, page) => {
      const date = tv ? "first_air_date" : "primary_release_date", p = { with_companies: id, include_adult: false, page, [date + ".lte"]: today() };
      p.sort_by = { newest: date + ".desc", oldest: date + ".asc" }[sort] || sort;
      if (sort === "vote_average.desc") p["vote_count.gte"] = 150;
      return p;
    };
    const shelves = [["Films", "film", "/discover/movie"], ["TV", "tv", "/discover/tv"]].filter(([, k]) => kinds.includes(k));
    const loaded = await Promise.allSettled(shelves.map(([, k, path]) => request(path, params(k === "tv", 1))));
    if (!alive(my)) return;
    const state = shelves.map(([label, kind, path], i) => ({ label, kind, path, page: 1, rows: loaded[i].status === "fulfilled" ? titles(loaded[i].value.results || [], null, kind) : [], pages: loaded[i].status === "fulfilled" ? loaded[i].value.total_pages || 1 : 0 }));
    const drawShelf = (s) => '<section class="srch-section" data-shelf="' + s.kind + '"><h2>' + s.label + "</h2>" + (s.rows.length ? grid(s.rows) : note("Nothing found for these filters.")) +
      (s.page < s.pages ? '<div class="srch-more"><button type="button" class="btn" data-more="' + s.kind + '">Load more</button></div>' : "") + "</section>";
    paint(head + (state.some((s) => s.rows.length) ? state.filter((s) => s.rows.length || s.pages).map(drawShelf).join("") : note("No titles listed for this studio.")));
    feed.__studio = { state, sort, el, params, drawShelf, my };
    for (const s of state) for (const c of s.rows) cards.set(idOf(c), c);
    decorate(feed);
  }

  async function more(kind) {
    const ctx = feed.__studio;
    const s = ctx?.state.find((x) => x.kind === kind);
    if (!s || ctx.my !== token) return;
    const button = feed.querySelector('[data-more="' + kind + '"]');
    button.disabled = true;
    try {
      const data = await request(s.path, ctx.params(kind === "tv", s.page + 1));
      s.page += 1;
      s.rows.push(...titles(data.results || [], null, kind).filter((c) => !s.rows.some((r) => r.id === c.id)));
      for (const c of s.rows) cards.set(idOf(c), c);
      const shelf = feed.querySelector('[data-shelf="' + kind + '"]');
      shelf.outerHTML = ctx.drawShelf(s);
      decorate(feed);
    } catch { button.disabled = false; button.textContent = "Couldn’t load. Try again"; }
  }

  feed.onclick = (ev) => {
    const target = ev.target.closest("button");
    if (!target) return;
    if (target.dataset.back !== undefined) return back();
    if (target.dataset.open === "person") return person(target);
    if (target.dataset.open === "studio") return studio(target);
    if (target.dataset.more) return more(target.dataset.more);
    if (target.dataset.all) {
      const rows = feed.__all?.[target.dataset.all] || [];
      for (const c of rows) cards.set(idOf(c), c);
      const section = target.closest("section");
      section.querySelector(".disc-grid").innerHTML = rows.map(poster).join("");
      target.parentElement.remove();
      return decorate(section);
    }
    const action = target.dataset.do, card = target.closest(".disc-card"), c = card && cards.get(card.dataset.key);
    if (!c || !action) return;
    if (action === "info") return suggestionInfo(c, { remove: () => {} });
    if (action === "hide") { if (rememberChoice(c, "hide")) card.remove(); return; }
    if (action === "add" && addWl(c)) {
      confirmAdd(target);
      card.querySelector(".disc-art")?.insertAdjacentHTML("beforeend", '<span class="disc-status">On watchlist</span>');
      target.remove();
    }
  };
  feed.onchange = (ev) => {
    if (ev.target.id === "studio-sort" && feed.__studio) studio({ dataset: { ...feed.__studio.el.dataset, keep: "1" } }, ev.target.value);
  };

  return {
    search(q, kind) {
      query = q;
      kinds = kind === "both" ? ["film", "tv"] : [kind];
      return results(q);
    },
    stop() { token++; feed.onclick = null; feed.onchange = null; },
  };
}
