import { $, esc } from "../core/dom.js";
import { appState, ui, viewState } from "../core/state.js";
import { RECS, wireShelves } from "../pages/home.js";
import { rememberHomeRows, restoreHomeRows } from "../components/home-scroll.js";
import { freshSuggestions, recSeeds, rankRecommendations, seedRecommendations } from "../services/recommendation-source.js";
import { IMG } from "../core/constants.js";
import { safeImg } from "../core/validation.js";
export { recSeeds };

// One poster row: open details by tapping, add to Watchlist or hide with the corner buttons.
function recCards(rows) {
  return rows.slice(0, 8).map((c, i) => {
    const art = safeImg(c.po),
      kind = c.kind === "tv" ? "TV" : "Film",
      act = (name, label, glyph) =>
        '<button type="button" class="rec-act" data-act="rec-' + name + '" data-i="' + i + '" title="' + label +
        '" aria-label="' + label + ": " + esc(c.title) + '">' + glyph + "</button>";
    return '<div class="card rec-card" data-home-key="' + esc(c.kind + c.id) + '"><button type="button" class="cmain" data-act="rec-info" data-i="' + i + '">' +
      '<div class="cimg"' + (art ? " style=\"--img:url('" + IMG + "w342" + esc(art) + "')\"" : "") + ">" +
      (c.match ? '<span class="rec-match" title="' + esc(c.match.reasons.join(" · ")) + '">' + c.match.score + "% match</span>" : "") +
      '</div><div class="cbody"><div class="t"><span class="title">' + esc(c.title) + '</span></div>' +
      '<div class="meta"><span class="kind ' + esc(c.kind) + '">' + kind + "</span>" + (c.year ? "<small>" + esc(String(c.year)) + "</small>" : "") +
      '</div></div></button><div class="rec-actions">' + act("wl", "Add to Watchlist", "+") + act("hide", "Not interested", "×") + "</div></div>";
  }).join("");
}

function recCache() {
  try { return JSON.parse(localStorage.getItem(RECS) || "null"); }
  catch { return null; }
}
const cacheKey = seeds => seeds.map(x => x.kind + x.tmdb).join(",");
function paintRecsCached() {
  const box = $("#recs");
  if (!box) return;
  rememberHomeRows(box);
  if (!appState.config.tmdb.trim()) {
    box.innerHTML = '<p class="hint">Add a TMDB API key in <button type="button" class="plink" data-act="goto-settings">Settings</button> to get recommendations.</p>';
    return;
  }
  const seeds = recSeeds();
  if (!seeds.length) {
    box.innerHTML = '<p class="hint">Rate a few TMDB titles 4★ or higher, or choose More like this in Discover.</p><button class="plink" data-act="rec-feedback">Recommendation feedback</button>';
    return;
  }
  const c = recCache();
  if (c && c.k === cacheKey(seeds) && Array.isArray(c.items) && Date.now() - c.t < 7 * 864e5) return paintRecs(c.items);
  box.innerHTML = '<button type="button" class="btn" data-act="recs-load">Find recommendations</button><p class="hint">Based on your ratings and feedback.</p><button class="plink" data-act="rec-feedback">Recommendation feedback</button>';
}
function paintRecs(items) {
  const box = $("#recs");
  if (!box) return;
  rememberHomeRows(box);
  viewState.recommendations = rankRecommendations(freshSuggestions(items,{seen:viewState.homeContinuationKeys})).slice(0,10);
  box.innerHTML = viewState.recommendations.length
    ? '<div class="hscroll recs-row" id="shelf-recs" data-home-row="recs">' + recCards(viewState.recommendations) + "</div>"
    : '<p class="hint">No new suggestions right now.</p>';
  box.insertAdjacentHTML("beforeend", '<div class="eprow"><button type="button" class="btn sm" data-act="recs-load">Refresh</button><button class="plink" data-act="rec-feedback">Recommendation feedback</button></div>');
  restoreHomeRows(box);
  wireShelves($("#home"));
}
async function loadRecs() {
  const box = $("#recs");
  if (!box) return;
  const seeds = recSeeds();
  if (!seeds.length || !appState.config.tmdb.trim()) return paintRecsCached();
  const my = ++viewState.recommendationRequest;
  rememberHomeRows(box);
  box.innerHTML = '<p class="hint loading">Finding recommendations…</p><div class="skel" aria-hidden="true"></div><div class="skel" aria-hidden="true"></div>';
  const current = () => my === viewState.recommendationRequest && ui.view === "home" && box.isConnected;
  try {
    const items = await seedRecommendations(seeds);
    if (!current()) return;
    try { localStorage.setItem(RECS, JSON.stringify({ t: Date.now(), k: cacheKey(seeds), items })); } catch {}
    paintRecs(items);
  } catch {
    if (current()) box.innerHTML = '<p class="hint err">Couldn’t reach TMDB. Check your API key in <button type="button" class="plink" data-act="goto-settings">Settings</button>.</p><button type="button" class="btn sm" data-act="recs-load">Try again</button>';
  }
}
export { loadRecs, paintRecsCached };
