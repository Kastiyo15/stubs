// Compact progress-only logging, shared by Home, title details and quick menus.
import { popup, tool, opts, CANCEL, thumb } from "../components/dialog.js";
import { ratingAt, ratingKey, tvStatusPatch } from "../components/season-controls.js";
import { toast } from "../components/toast.js";
import { datesOf } from "../core/episode-dates.js";
import { esc } from "../core/dom.js";
import { today } from "../core/format.js";
import { entryById } from "../core/library.js";
import { libraryChanged } from "../core/library-scope.js";
import { render } from "../core/navigation.js";
import { appState, editor } from "../core/state.js";
import { hideEpisodes } from "../core/spoilers.js";
import { logTvEpisode, nextLogEpisode, reconcileTvSeasons, removeEpisodeViewing, tvCompletion } from "../core/tv-log.js";
import { airedEp, epDone, epProgress, parseSeasons } from "./progress.js";
import { episodesOf, episodeHelp, loadEpisodes } from "../services/episodes.js";
import { saveProgress } from "../services/writes.js";
import { offerUndo } from "./undo.js";
import { openDetail } from "./title-details.js";

const episodeName = (s, n) => "S" + s + " E" + n;
const watched = (entry, s, n) => epDone(entry, parseSeasons(entry.seasons), Number(s), Number(n));
const validEntry = e => e && !e.wl && e.kind === "tv";
const active = e => validEntry(e) && ["watching", "caught"].includes(e.status);
const refresh = (id, onSaved) => {
  render();
  const fresh = entryById(id);
  if (onSaved) onSaved(fresh);
  else if (editor.sheetKind === "detail" && editor.detail?.id === id && !editor.epsOpen) openDetail(id);
  return fresh;
};

// A status decision never creates dates or touches personal ratings. Completion
// here is offered only after every known aired episode is already marked.
export function openCompletionChoice(id, { onSaved, logged = false } = {}) {
  const e = entryById(id), data = e && episodesOf(e), decision = e && tvCompletion(e, data);
  if (!active(e) || !decision) return false;
  const recommend = decision.recommended === "completed";
  popup(logged ? "Episode logged" : "All aired episodes watched",
    '<div class="tv-log-heading">' + thumb(e) + '<div><b>' + esc(e.title) +
    '</b><small>' + decision.watched + ' aired episodes watched</small></div></div>' +
    '<p class="note">' + (recommend ? "This series is listed as ended. Mark it Completed, or keep following it." :
      "You’ve watched every aired episode in the loaded list. Keep following the show for new releases.") + '</p>' +
    '<div class="tv-completion-actions"><button type="button" class="btn ' + (recommend ? "pri" : "") + '" data-tv-finish="completed">Mark Completed</button>' +
    '<button type="button" class="btn ' + (recommend ? "" : "pri") + '" data-tv-finish="caught">Mark Caught up</button>' +
    '<button type="button" class="btn" data-cancel>Leave as ' + (e.status === "caught" ? "Caught up" : "Watching") + '</button></div>');
  for (const button of tool.querySelectorAll("[data-tv-finish]")) button.onclick = () => {
    const latest = entryById(id);
    if (!latest || latest.u !== e.u || libraryChanged() || !tvCompletion(latest, episodesOf(latest))) {
      tool.close(); toast("This show changed. Reopen it to check your progress."); return;
    }
    const status = button.dataset.tvFinish, before = structuredClone(appState.store);
    const progress = reconcileTvSeasons(latest, episodesOf(latest));
    const patch = tvStatusPatch(progress, status, episodesOf(latest));
    if (!patch || !saveProgress(id, { ...progress, ...patch }, e.u)) return;
    tool.close(); refresh(id, onSaved);
    offerUndo(before, status === "caught" ? "Marked caught up" : "Marked completed");
    toast(status === "caught" ? "Caught up · we’ll keep following this show." : "Show marked Completed.");
  };
  return true;
}

function airedSeasons(data) {
  return (data?.seasons || []).map(s => ({ n: s.n, eps: s.eps.filter(airedEp) })).filter(s => s.eps.length);
}
function defaultEpisode(e, data) {
  const next = nextLogEpisode(e, data);
  if (next) return next;
  const last = airedSeasons(data).at(-1);
  return { season: last?.n || 1, episode: last?.eps.at(-1)?.e || 1 };
}

// If catalogue lookup is unavailable, number entry still works, without
// claiming how many episodes are in the season or guessing a completion.
export function openEpisodeLog(id, { onSaved, season, episode, viewingDate } = {}) {
  const e = entryById(id);
  if (!validEntry(e)) return toast("This show is no longer in your library.");
  const editing = !!viewingDate;
  if (editing && !datesOf(e, season, episode).includes(viewingDate)) return toast("This viewing date no longer exists.");
  let data = episodesOf(e), selected = season && episode ? { season, episode } : defaultEpisode(e, data);
  let rating = Number(e.epr?.[selected.season + "." + selected.episode]) || 0;
  let review = e.eprev?.[selected.season + "." + selected.episode] || "";
  let recordDate = editing || !watched(e, selected.season, selected.episode), date = viewingDate || today(), loading = false;
  const label = editing ? "Edit episode viewing" : "Log episode";
  popup(label, '<div class="tv-quick-log"><div class="tv-log-heading">' + thumb(e) +
    '<div><b>' + esc(e.title) + '</b><small id="tv-q-progress"></small></div></div>' +
    '<div id="tv-q-fields"></div><div class="f"><span class="lab">Episode rating <span class="note">Optional</span></span>' +
    '<div class="tv-q-rating"><div id="tv-q-stars" class="season-rate" role="slider" tabindex="0" aria-label="Episode rating" aria-valuemin="0" aria-valuemax="5">' +
    Array.from({ length: 5 }, () => '<span class="season-star" aria-hidden="true"></span>').join("") +
    '</div><span id="tv-q-value" class="note"></span><button type="button" class="btn sm" id="tv-q-clear">Clear</button></div></div>' +
    '<details id="tv-q-review-wrap" class="tv-review"><summary>Episode review <span class="note">Optional</span></summary><label for="tv-q-review" class="sr-only">Episode review</label><textarea id="tv-q-review" rows="3" maxlength="2000" placeholder="What did you think of this episode?"></textarea><p class="note">Saved for this episode, not the whole show. Episode reviews are not included in your public title review.</p></details>' +
    (editing ? '<div class="tv-viewing-actions"><button type="button" class="btn sm" id="tv-q-remove">Remove viewing date</button><button type="button" class="btn sm" id="tv-q-show">Open show</button></div>' : "") +
    '<p class="note err" id="tv-q-error" role="alert"></p><div class="act-row">' + CANCEL +
    '<button type="button" class="btn pri" id="tv-q-save">Log episode</button></div></div>');
  const root = tool.querySelector(".tv-quick-log"), q = name => root.querySelector("#tv-q-" + name);
  const live = () => tool.open && root.isConnected && !libraryChanged();
  const stars = q("stars");
  function paintRating() {
    stars.setAttribute("aria-valuenow", rating);
    stars.setAttribute("aria-valuetext", rating ? rating + " out of 5 stars" : "Not rated");
    stars.querySelectorAll(".season-star").forEach((star, i) => star.style.setProperty("--fill", Math.max(0, Math.min(1, rating - i)) * 100 + "%"));
    q("value").textContent = rating ? rating + " / 5" : "Not rated";
    q("clear").disabled = !rating;
  }
  function paintDate() {
    const done = watched(e, selected.season, selected.episode);
    const choice = q("record"), field = q("date");
    choice.checked = recordDate;
    choice.closest("label").hidden = editing || !done;
    field.closest("div").hidden = !recordDate;
    q("save").textContent = editing ? "Save changes" : recordDate ? "Log episode" : "Save rating / review";
    q("save").disabled = loading;
    q("record-note").textContent = editing ? "Change this viewing date without changing which episode you watched." : done ?
      "Already watched. Add another viewing date only if you watched it again." :
      "This marks only the selected episode as watched.";
  }
  function paintFields() {
    const seasons = airedSeasons(data);
    const known = !editing && !!seasons.length && (!watched(e, selected.season, selected.episode) || seasons.some(s => s.n === Number(selected.season) && s.eps.some(x => x.e === Number(selected.episode)))), list = seasons.find(s => s.n === Number(selected.season));
    if (known && !list) selected = { season: seasons[0].n, episode: seasons[0].eps[0].e };
    const episodes = seasons.find(s => s.n === Number(selected.season))?.eps || [];
    if (known && !episodes.some(x => x.e === Number(selected.episode))) selected.episode = episodes[0].e;
    const next = data?.seasons?.length ? epProgress(e, data) : null;
    q("progress").textContent = next?.t ? next.w + " / " + next.t + " aired episodes watched" :
      "Episode progress";
    const select = (id, options) => '<select id="tv-q-' + id + '">' + opts(options) + '</select>';
    const num = (id, val, max) => '<input id="tv-q-' + id + '" type="number" min="1" max="' + max + '" step="1" inputmode="numeric" value="' + esc(String(val)) + '">';
    q("fields").innerHTML = '<div class="two f"><div><label for="tv-q-season">Season</label>' +
      (known ? select("season", seasons.map(s => [s.n, "Season " + s.n])) : num("season", selected.season, 60)) +
      '</div><div><label for="tv-q-episode">Episode</label>' +
      (known ? select("episode", episodes.map(x => [x.e, "Episode " + x.e])) : num("episode", selected.episode, 500)) +
      '</div></div><p class="note" id="tv-q-name"></p>' +
      (!editing && !episodeHelp(e) ? '<button type="button" class="btn sm tv-q-load" id="tv-q-load">' + (data ? "Refresh episodes" : "Load episode list") + '</button>' : "") +
      '<label class="tv-log-choice"><input type="checkbox" id="tv-q-record"> Record another viewing</label>' +
      '<p class="note" id="tv-q-record-note"></p><div class="f"><label for="tv-q-date">Date watched</label>' +
      '<input id="tv-q-date" type="date" min="1930-01-01" max="' + today() + '" value="' + esc(date) + '"></div>';
    q("season").value = selected.season;
    q("episode").value = selected.episode;
    q("season").disabled = q("episode").disabled = editing;
    const name = () => {
      const item = data?.seasons?.find(s => s.n === Number(selected.season))?.eps.find(x => x.e === Number(selected.episode));
      q("name").textContent = item ? (!hideEpisodes() && item.t ? item.t : episodeName(selected.season, selected.episode)) :
        "Enter the episode numbers manually if no catalogue is available.";
    };
    function selectionChanged() {
      rating = Number(e.epr?.[selected.season + "." + selected.episode]) || 0;
      review = e.eprev?.[selected.season + "." + selected.episode] || "";
      q("review").value = review;
      q("review-wrap").open = !!review;
      recordDate = !watched(e, selected.season, selected.episode);
      q("error").textContent = "";
      paintRating(); paintDate(); name();
    }
    q("season").onchange = () => {
      selected.season = Number(q("season").value);
      if (known) {
        const eps = seasons.find(s => s.n === selected.season).eps;
        selected.episode = eps.find(x => !watched(e, selected.season, x.e))?.e || eps[0].e;
        paintFields();
      }
      selectionChanged();
    };
    q("episode").onchange = () => { selected.episode = Number(q("episode").value); selectionChanged(); };
    q("record").onchange = () => { recordDate = q("record").checked; paintDate(); };
    q("date").oninput = () => { date = q("date").value; };
    if (q("load")) q("load").onclick = async () => {
      loading = true; q("load").disabled = true; q("save").disabled = true;
      try {
        await loadEpisodes(e, !!data, msg => { if (live()) q("name").textContent = msg; });
        if (!live()) return;
        data = episodesOf(e);
        const previous = selected.season + "." + selected.episode;
        paintFields();
        if (previous !== selected.season + "." + selected.episode) selectionChanged();
        else { paintRating(); paintDate(); }
      } catch (error) { if (live()) q("error").textContent = error.message || "Couldn’t load episode details."; }
      finally { loading = false; if (live()) { if (q("load")) q("load").disabled = false; paintDate(); } }
    };
    name(); paintDate();
  }
  const setRating = r => { rating = r; paintRating(); };
  stars.onclick = ev => setRating(ratingAt(ev.clientX, stars.getBoundingClientRect()));
  stars.onkeydown = ev => {
    const r = ratingKey(ev.key, rating);
    if (r == null) return;
    ev.preventDefault(); ev.stopPropagation(); setRating(r);
  };
  q("clear").onclick = () => { setRating(0); stars.focus(); };
  q("save").onclick = () => {
    if (loading || !live()) return;
    const latest = entryById(id);
    if (!latest || latest.u !== e.u) { q("error").textContent = "This TV entry changed. Close and reopen to protect your viewing history."; return; }
    const selection = { season: q("season").value, episode: q("episode").value };
    const result = logTvEpisode(latest, { ...selection, date: q("date").value, rating, recordDate, replaceRating: true, review: q("review").value, previousDate: viewingDate }, episodesOf(latest));
    if (result.error) { q("error").textContent = result.error; return; }
    const before = structuredClone(appState.store);
    q("save").disabled = true;
    if (!saveProgress(id, result.entry, e.u)) { q("save").disabled = false; return; }
    tool.close(); const fresh = refresh(id, onSaved);
    offerUndo(before, episodeName(selection.season, selection.episode) + (recordDate ? " logged" : " rating saved"));
    toast(editing ? "Episode viewing updated." : recordDate ? "Episode logged." : "Episode rating and review saved.");
    if (!editing && recordDate && active(fresh) && fresh.status === "watching") openCompletionChoice(id, { onSaved, logged: true });
  };
  if (editing) q("show").onclick = () => { tool.close(); openDetail(id); };
  if (editing) q("remove").onclick = () => {
    if (!live()) return;
    const button = q("remove");
    if (button.dataset.confirm !== "yes") {
      button.dataset.confirm = "yes"; button.textContent = "Confirm remove date";
      q("error").textContent = "Only this date will be removed. Episode progress, rating and review will stay.";
      return;
    }
    const latest = entryById(id);
    if (!latest || latest.u !== e.u) { q("error").textContent = "This viewing changed. Reopen it."; return; }
    const patch = removeEpisodeViewing(latest, season, episode, viewingDate);
    if (!patch) return toast("This viewing no longer exists.");
    const before = structuredClone(appState.store);
    if (!saveProgress(id, patch, e.u)) return;
    tool.close(); refresh(id, onSaved); offerUndo(before, "Episode viewing removed"); toast("Viewing date removed.");
  };
  q("review").value = review; q("review-wrap").open = !!review;
  paintFields(); paintRating();
}

// Direct marking deliberately requires a verified next episode and a matching
// revision. If the cache is absent or the card is stale, open the logger instead.
export function markNextEpisode(id, expected) {
  const e = entryById(id), data = e && episodesOf(e);
  if (!active(e) || libraryChanged()) return false;
  const next = data?.seasons?.length && epProgress(e, data).next;
  if (!next || (expected && (Number(expected.season) !== next.s || Number(expected.episode) !== next.e || Number(expected.revision) !== e.u))) {
    if (!next && openCompletionChoice(id)) return;
    return openEpisodeLog(id);
  }
  const result = logTvEpisode(e, { season: next.s, episode: next.e, date: today(), rating: 0 }, data);
  if (result.error) return toast(result.error);
  const before = structuredClone(appState.store);
  if (!saveProgress(id, result.entry, e.u)) return;
  const fresh = refresh(id);
  offerUndo(before, episodeName(next.s, next.e) + " watched");
  toast("Marked " + episodeName(next.s, next.e) + " watched.");
  if (fresh?.status === "watching") openCompletionChoice(id, { logged: true });
}
