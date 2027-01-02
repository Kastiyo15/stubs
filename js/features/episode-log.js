// Logging episodes, shared by Home, the Diary, title details and quick menus.
import { ask } from "../components/confirm-panel.js";
import { beforeLeaving, popup, tool, opts, CANCEL, thumb } from "../components/dialog.js";
import { personalStars } from "../components/ratings.js";
import { tvStatusPatch } from "../components/season-controls.js";
import { starInput, wireStars } from "../components/star-input.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { datesOf } from "../core/episode-dates.js";
import { diaryRows, episodeLabel, groupDays } from "../core/episode-diary.js";
import { esc } from "../core/dom.js";
import { fmtDate, today } from "../core/format.js";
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

const artOf = e => e.bd ? IMG + "w780" + e.bd : e.po ? IMG + "w500" + e.po : "";
const wordsFor = s => s === "completed" ? "Completed" : s === "caught" ? "Caught up" : "Watching";

// The one window for an episode, used three ways:
// - marked: Home has just marked it. It is already saved, so closing keeps whatever was
//   added, however the window is closed. Undo takes the episode back off.
// - edit: one viewing from the Diary. Closing with changes asks first.
// - otherwise it logs an episode, starting from the next one.
// If the list of episodes can't be loaded, typing the numbers still works, without
// claiming how many there are or guessing that the show is finished.
export function openEpisodeLog(id, { onSaved, season, episode, viewingDate, marked } = {}) {
  const now = entryById(id);
  if (!validEntry(now)) return toast("This show is no longer in your library.");
  const editing = !!viewingDate;
  if (editing && !datesOf(now, season, episode).includes(viewingDate)) return toast("This viewing date no longer exists.");
  // Everything is worked out from here. For a marked episode that is the show as it was before.
  const e = marked ? marked.entry : now;
  let data = episodesOf(e), selected = season && episode ? { season, episode } : defaultEpisode(e, data);
  let rating = 0, review = "", again = false, date = viewingDate || today(), choosing = !editing && !marked, touched = false, finish, done = false, loading = false, revision = now.u;
  const key = () => Number(selected.season) + "." + Number(selected.episode);
  const seen = () => watched(e, selected.season, selected.episode);
  const answers = () => JSON.stringify([key(), rating, review.trim(), date, again, finish]);
  function load() { rating = Number(e.epr?.[key()]) || 0; review = e.eprev?.[key()] || ""; again = false; }
  load();

  popup(editing ? "Edit episode" : "Log episode", '<div class="ep-panel"><div class="ep-art"></div><h3>' + esc(e.title) + '</h3><p class="ep-which" id="tv-q-name" aria-live="polite"></p>' +
    '<div id="tv-q-choose"></div><div class="ep-rate">' + starInput("tv-q-stars", "Episode rating") + '<span class="note" id="tv-q-value"></span></div>' +
    '<textarea id="tv-q-review" aria-label="Episode review" rows="3" maxlength="2000" placeholder="What did you think of this episode?"></textarea>' +
    '<div id="tv-q-end"></div><div id="tv-q-when"></div>' +
    (editing ? '<button type="button" class="ep-line" id="tv-q-show"><span>Open ' + esc(e.title) + '</span><b aria-hidden="true">›</b></button>' : "") +
    '<p class="note err" id="tv-q-error" role="alert"></p><div class="act-row">' +
    (editing ? '<button type="button" class="btn dng away" id="tv-q-remove">Remove</button>' : "") +
    (marked ? '<button type="button" class="btn" id="tv-q-undo">Undo</button>' : CANCEL) +
    '<button type="button" class="btn pri" id="tv-q-save">' + (marked ? "Done" : editing ? "Save" : "Log episode") + "</button></div></div>", "episode");
  const root = tool.querySelector(".ep-panel"), q = name => root.querySelector("#tv-q-" + name);
  if (artOf(e)) root.querySelector(".ep-art").style.setProperty("--img", 'url("' + artOf(e) + '")');
  const live = () => tool.open && root.isConnected && !libraryChanged();
  const fail = text => { q("error").textContent = text; return false; };
  const paintStars = wireStars(q("stars"), rating, v => { rating = v; touched = true; paintValue(); });
  const paintValue = () => { q("value").textContent = rating ? rating + " / 5" : "Tap to rate"; };

  function paintWhich() {
    const item = data?.seasons?.find(s => s.n === Number(selected.season))?.eps.find(x => x.e === Number(selected.episode));
    q("name").innerHTML = "<b>" + esc(episodeName(Number(selected.season) || "–", Number(selected.episode) || "–")) + "</b>" + (item?.t && !hideEpisodes() ? " · " + esc(item.t) : "");
  }
  // Season and episode menus, or boxes for the numbers when there is no list.
  function paintChoose() {
    if (!choosing) { q("choose").replaceChildren(); return; }
    const seasons = airedSeasons(data), listed = !!seasons.length;
    if (listed && !seasons.some(s => s.n === Number(selected.season))) selected = { season: seasons[0].n, episode: seasons[0].eps[0].e };
    const episodes = seasons.find(s => s.n === Number(selected.season))?.eps || [];
    if (listed && !episodes.some(x => x.e === Number(selected.episode))) selected.episode = episodes[0].e;
    const pick = (name, options) => '<select id="tv-q-' + name + '">' + opts(options) + "</select>";
    const type = (name, max) => '<input id="tv-q-' + name + '" type="number" min="1" max="' + max + '" step="1" inputmode="numeric" value="' + esc(String(selected[name])) + '">';
    q("choose").innerHTML = '<div class="two f"><div><label for="tv-q-season">Season</label>' + (listed ? pick("season", seasons.map(s => [s.n, "Season " + s.n])) : type("season", 60)) +
      '</div><div><label for="tv-q-episode">Episode</label>' + (listed ? pick("episode", episodes.map(x => [x.e, x.e + (x.t && !hideEpisodes() ? " · " + x.t : "")])) : type("episode", 500)) + "</div></div>";
    q("season").value = selected.season;
    q("episode").value = selected.episode;
    const moved = () => {
      // What was already given stays when only the episode was wrong.
      if (!touched) { load(); paintStars(rating); q("review").value = review; } else again = false;
      q("error").textContent = "";
      paintWhich(); paintValue(); paintWhen(); paintEnd();
    };
    q("season").oninput = () => {
      selected = { season: q("season").value, episode: selected.episode };
      if (listed) {
        const eps = seasons.find(s => s.n === Number(selected.season)).eps;
        selected.episode = eps.find(x => !watched(e, selected.season, x.e))?.e || eps[0].e;
        paintChoose();
        q("season").focus();
      }
      moved();
    };
    q("episode").oninput = () => { selected = { ...selected, episode: q("episode").value }; moved(); };
  }
  function paintWhen() {
    const box = q("when");
    if (marked && !choosing) {
      box.innerHTML = '<button type="button" class="ep-line" id="tv-q-change"><span class="ep-done">✓ Watched today</span><b>Change ›</b></button>';
      q("change").onclick = () => { choosing = true; paintChoose(); paintWhen(); (q("season") || q("date")).focus(); };
      return;
    }
    const repeat = !editing && seen();
    box.innerHTML = (repeat ? '<label class="switch"><span>Watched it again<small class="note">You’ve already watched this episode</small></span><input type="checkbox" id="tv-q-again"' + (again ? " checked" : "") + "></label>" : "") +
      (repeat && !again ? "" : '<div class="ep-line"><label for="tv-q-date">Watched</label><input id="tv-q-date" type="date" min="1930-01-01" max="' + today() + '" value="' + esc(date) + '"></div>');
    if (q("again")) q("again").onchange = () => { again = q("again").checked; paintWhen(); q("again").focus(); };
    if (q("date")) q("date").oninput = () => { date = q("date").value; };
  }

  // The show with these answers in it, or an error to show.
  function result() {
    const recordDate = editing || !seen() || again;
    const made = logTvEpisode(e, { ...selected, date, rating, recordDate, replaceRating: true, review, previousDate: viewingDate }, data);
    if (made.error || !finish || finish === "watching") return { ...made, recordDate };
    return { entry: { ...made.entry, ...tvStatusPatch(made.entry, finish, data) }, recordDate };
  }
  // After the last episode there is, the show itself may be finished.
  function paintEnd() {
    const box = q("end"), made = marked && active(now) ? logTvEpisode(e, { ...selected, date, rating: 0 }, data).entry : null, end = made && tvCompletion(made, data);
    if (!end) { finish = undefined; box.replaceChildren(); return; }
    finish ||= end.recommended;
    box.innerHTML = '<p class="lab" id="tv-q-end-l">' + (end.recommended === "completed" ? "That was the last episode. This show is now" : "You’re up to date. This show is now") + '</p><div class="toggles" role="group" aria-labelledby="tv-q-end-l">' +
      [...new Set([end.recommended, "caught", "watching"])].map(s => '<button type="button" class="tg" data-finish="' + s + '" aria-pressed="' + (s === finish) + '">' + wordsFor(s) + "</button>").join("") + "</div>";
    for (const b of box.querySelectorAll("[data-finish]")) b.onclick = () => { finish = b.dataset.finish; for (const x of box.querySelectorAll("[data-finish]")) x.setAttribute("aria-pressed", String(x === b)); };
  }

  // Saves the answers and returns whether the window can close.
  function save() {
    if (done) return true;
    if (loading || libraryChanged()) return !!marked;
    const latest = entryById(id);
    if (!latest || latest.u !== revision) return fail("This show changed somewhere else. Close this and open it again.");
    const made = result();
    if (made.error) return fail(made.error);
    const before = marked ? marked.before : structuredClone(appState.store);
    if (!marked || answers() !== start) {
      if (!saveProgress(id, made.entry, revision)) return fail("Couldn’t save. This browser’s storage may be full.");
    }
    done = true;
    const name = episodeName(Number(selected.season), Number(selected.episode));
    tool.close();
    const fresh = refresh(id, onSaved);
    offerUndo(before, editing ? name + " updated" : name + (made.recordDate ? " watched" : " rating saved"));
    // The Undo message already says what was saved.
    if (["completed", "caught"].includes(finish)) toast("This show is now " + wordsFor(finish) + ".");
    if (!marked && !editing && made.recordDate && active(fresh) && fresh.status === "watching") openCompletionChoice(id, { onSaved, logged: true });
    return true;
  }
  q("save").onclick = save;
  q("review").oninput = () => { review = q("review").value; touched = true; };
  q("review").value = review;
  paintChoose(); paintWhich(); paintWhen(); paintEnd(); paintValue();
  // Finishing the show is a change of its own, even with nothing else filled in.
  let start = answers(), stuck = false;
  if (finish) start = "";

  beforeLeaving(() => {
    if (done) return true;
    // Saving closes the window itself. If that fails it stays open once to say why.
    if (marked) {
      if (save()) return tool.open;
      if (stuck) return true;
      stuck = true;
      return false;
    }
    if (answers() === start) return true;
    void ask("Close without saving?", "Your changes to this episode will be lost.", "Close", { cancel: "Keep editing" }).then(yes => { if (yes && live()) tool.close(); });
    return false;
  });
  if (marked) q("undo").onclick = () => {
    const latest = entryById(id);
    if (!latest || latest.u !== revision) return fail("This show changed somewhere else. Close this and open it again.");
    if (!saveProgress(id, e, revision)) return;
    done = true; tool.close(); refresh(id, onSaved); toast(episodeName(season, episode) + " is unwatched again.");
  };
  if (!editing) {
    // The list loads by itself, so the menus and names appear without asking for them.
    if (!data && !episodeHelp(e)) void loadEpisodes(e).then(() => {
      if (!live() || done) return;
      data = episodesOf(e);
      const typing = root.contains(document.activeElement) && /^tv-q-(season|episode)$/.test(document.activeElement.id);
      if (typing || touched) return paintWhich();
      selected = defaultEpisode(e, data); load();
      paintStars(rating); q("review").value = review; paintChoose(); paintWhich(); paintValue(); paintWhen();
      start = answers();
    }, () => {});
    return;
  }
  q("show").onclick = () => { tool.close(); openDetail(id); };
  q("remove").onclick = async () => {
    if (!(await ask("Remove this viewing?", "The " + fmtDate(viewingDate) + " date comes off your Diary. The episode stays watched, with its rating and review.", "Remove")) || !live()) return;
    const latest = entryById(id), patch = latest?.u === revision && removeEpisodeViewing(latest, season, episode, viewingDate);
    if (!patch) return fail("This viewing changed somewhere else. Close this and open it again.");
    const before = structuredClone(appState.store);
    if (!saveProgress(id, patch, revision)) return;
    done = true; tool.close(); refresh(id, onSaved); offerUndo(before, "Episode viewing removed"); toast("Viewing removed.");
  };
}

// The episodes of one show watched on one day, from a grouped Diary card.
export function openEpisodeDay(key) {
  const day = groupDays(diaryRows()).find(x => x.diaryKey === key);
  if (!day?.episodes) return;
  popup(day.title, '<p class="ep-day-date">' + fmtDate(day.watched) + "</p>" + day.episodes.map(x => {
    const name = episodesOf(x)?.seasons?.find(s => s.n === x.episode.season)?.eps.find(y => y.e === x.episode.number)?.t;
    return '<button type="button" class="tool-row"><span>' + episodeLabel(x) + (name && !hideEpisodes() ? " · " + esc(name) : "") + (x.review ? "<small>" + esc(x.review) + "</small>" : "") + "</span>" + personalStars(x.rating) + "</button>";
  }).join("") + '<div class="act-row"><button type="button" class="btn" id="ep-day-show">Open show</button></div>');
  tool.querySelectorAll(".tool-row").forEach((b, i) => b.onclick = () => {
    const { season, number, date } = day.episodes[i].episode;
    openEpisodeLog(day.episodes[i].id, { season, episode: number, viewingDate: date });
  });
  tool.querySelector("#ep-day-show").onclick = () => { tool.close(); openDetail(day.id); };
}

// Marks the next episode as watched today and opens the panel to rate it. It needs a
// listed next episode and a card that is up to date. Otherwise the panel asks which one.
export function markNextEpisode(id, expected) {
  const e = entryById(id), data = e && episodesOf(e);
  if (!active(e) || libraryChanged()) return false;
  const next = data?.seasons?.length && epProgress(e, data).next;
  if (!next || (expected && (Number(expected.season) !== next.s || Number(expected.episode) !== next.e || Number(expected.revision) !== e.u))) {
    if (!next && openCompletionChoice(id)) return;
    return openEpisodeLog(id);
  }
  // A rating or review it already had stays.
  const result = logTvEpisode(e, { season: next.s, episode: next.e, date: today() }, data);
  if (result.error) return toast(result.error);
  const marked = { entry: structuredClone(e), before: structuredClone(appState.store) };
  if (!saveProgress(id, result.entry, e.u)) return;
  refresh(id);
  openEpisodeLog(id, { season: next.s, episode: next.e, marked });
}
