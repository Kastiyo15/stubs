import { $, esc } from "../core/dom.js";
import { appState, ui, viewState } from "../core/state.js";
import { RECS } from "../pages/home.js";
import { freshSuggestions, recSeeds, rankRecommendations, seedRecommendations } from "../services/recommendation-source.js";
import { suggestionRows } from "../components/suggestion-rows.js";
export { recSeeds };

function recCache() {
  try { return JSON.parse(localStorage.getItem(RECS) || "null"); }
  catch { return null; }
}
const cacheKey = seeds => seeds.map(x => x.kind + x.tmdb).join(",");
function paintRecsCached() {
  const box = $("#recs");
  if (!box) return;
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
  viewState.recommendations = rankRecommendations(freshSuggestions(items,{seen:viewState.homeContinuationKeys})).slice(0,10);
  box.innerHTML = suggestionRows(viewState.recommendations, "rec") ||
    '<p class="hint">No new suggestions right now.</p>';
  box.insertAdjacentHTML("beforeend", '<div class="eprow"><button type="button" class="btn sm" data-act="recs-load">Refresh</button><button class="plink" data-act="rec-feedback">Recommendation feedback</button></div>');
}
async function loadRecs() {
  const box = $("#recs");
  if (!box) return;
  const seeds = recSeeds();
  if (!seeds.length || !appState.config.tmdb.trim()) return paintRecsCached();
  const my = ++viewState.recommendationRequest;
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
