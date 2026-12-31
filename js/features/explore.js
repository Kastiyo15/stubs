import { GM, GT } from "../core/genres.js";
import { opts } from "../components/dialog.js";
import { services, regionCode } from "../services/streaming.js";
import { today } from "../core/format.js";

const presets = {
  "Easy watching": { include: "Comedy", runtime: 110 },
  "Late-night thriller": { include: "Thriller", rating: 6 },
  "Under 90 minutes": { runtime: 89 },
  "Award-worthy": { rating: 8, votes: 1000, sort: "vote_average.desc" },
  "Mind-bending": { include: "Sci-Fi", rating: 7 },
  "Hidden gems": { rating: 7, votes: 100, maxVotes: 1000, sort: "vote_average.desc" },
  "Something funny": { include: "Comedy" },
  "Modern classics": { from: 1990, to: 2015, rating: 7.5, votes: 1000 },
};
const TV_GENRES = { ...GT, "Talk shows": 10767, News: 10763, "Soap operas": 10766, Kids: 10762 };
const genres = [...new Set([...Object.keys(GM), ...Object.keys(TV_GENRES)])].sort();
export let applied = {};
export function filtersHtml() {
  const select = (name, label, options) =>
    `<label>${label}<select name="${name}">${opts([["", "Any"], ...options])}</select></label>`;
  const num = (name, label, min, max, step = 1) =>
    `<label>${label}<input type="number" name="${name}" min="${min}" max="${max}" step="${step}" placeholder="Any"></label>`;
  const year = new Date().getFullYear();
  return `<details class="explore-panel"><summary>Filters &amp; presets${Object.keys(applied).length ? " · " + Object.keys(applied).length + " active" : ""}</summary>
 <form id="explore-form"><div class="frow">${Object.keys(presets)
   .map((name) => `<button type="button" class="chip" data-preset="${name}">${name}</button>`)
   .join("")}</div>
 <div class="explore-grid">${select("include", "Genre", genres)}${select("exclude", "Exclude genre", genres)}
 ${num("from", "From year", 1888, year)}${num("to", "To year", 1888, year)}
 ${num("rating", "Minimum TMDB score", 0, 10, 0.1)}${num("runtime", "Max minutes", 1, 1000)}
 ${num("votes", "Minimum votes", 0, 10000000)}${num("maxVotes", "Maximum votes", 0, 10000000)}
 <label>Origin country<input name="country" pattern="[a-zA-Z]{2}" maxlength="2" placeholder="GB, US, JP…" list="country-codes"></label>
 <datalist id="country-codes">${opts(["GB", "US", "JP", "KR", "FR", "DE", "ES", "CN", "IT", "IN", "CA", "AU"])}</datalist>
 <label>Original language<input name="language" pattern="[a-zA-Z]{2}" maxlength="2" placeholder="en, ja, fr…" list="language-codes"></label>
 <datalist id="language-codes">${opts(["en", "ja", "fr", "de", "es", "zh", "ko", "hi", "it"])}</datalist>
 ${select(
   "service",
   "Subscription · " + regionCode(),
   services().map((s) => [s.id, s.name]),
 )}
 ${select("sort", "Sort by", [
   ["popularity.desc", "Popularity"],
   ["vote_average.desc", "Highest rated"],
   ["newest", "Newest"],
   ["oldest", "Oldest"],
   ["vote_count.desc", "Most votes"],
 ])}</div>
 <p class="hint">Use two-letter country and language codes. Explicit origin or language filters allow international titles; a selected hidden genre overrides its exclusion. Runtime for TV is per episode. Presets approximate moods using genre, release date and ratings.</p>
 <p role="alert"></p><div class="act-row"><button type="reset" class="btn sm">Clear all</button><button class="btn pri sm">Apply filters</button></div></form></details>`;
}
export function bindFilters(run) {
  const form = document.querySelector("#explore-form");
  if (!form) return;
  const fill = (values) => {
    for (const field of form.elements) if (field.name) field.value = values[field.name] ?? "";
  };
  fill(applied);
  form.querySelectorAll("[data-preset]").forEach(
    (b) =>
      (b.onclick = () => {
        fill(presets[b.dataset.preset]);
        form.requestSubmit();
      }),
  );
  form.onreset = () => {
    applied = {};
    run(false);
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const f = Object.fromEntries([...new FormData(form)].filter(([, v]) => v));
    const error = form.querySelector("[role=alert]");
    if ((f.include && f.include === f.exclude) || (f.from && f.to && +f.from > +f.to) || (f.votes && f.maxVotes && +f.votes > +f.maxVotes)) {
      error.textContent = "Choose different genres and check the minimum and maximum values.";
      return;
    }
    applied = f;
    run(!!Object.keys(f).length);
  };
}
export function parameters(f, k) {
  const ids = k === "tv" ? TV_GENRES : GM,
    date = k === "tv" ? "first_air_date" : "primary_release_date";
  if (f.include && !ids[f.include]) return null;
  const p = {};
  if (f.include) p.with_genres = ids[f.include];
  if (f.exclude && ids[f.exclude]) p.without_genres = ids[f.exclude];
  if (f.from) p[date + ".gte"] = f.from + "-01-01";
  if (f.to)
    p[date + ".lte"] =
      Math.min(+f.to, new Date().getFullYear()) === new Date().getFullYear() ? today() : f.to + "-12-31";
  if (f.rating) p["vote_average.gte"] = f.rating;
  if (f.runtime) {
    p["with_runtime.gte"] = 1;
    p["with_runtime.lte"] = f.runtime;
  }
  if (f.votes || f.maxVotes) p["vote_count.gte"] = f.votes || 0;
  if (f.maxVotes) p["vote_count.lte"] = f.maxVotes;
  if (f.language) p.with_original_language = f.language.toLowerCase();
  if (f.country) p.with_origin_country = f.country.toUpperCase();
  if (f.service)
    Object.assign(p, {
      watch_region: regionCode(),
      with_watch_providers: f.service,
      with_watch_monetization_types: "flatrate",
    });
  if (f.sort) p.sort_by = { newest: date + ".desc", oldest: date + ".asc" }[f.sort] || f.sort;
  return p;
}
