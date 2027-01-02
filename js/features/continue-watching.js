import { popup, thumb, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { esc } from "../core/dom.js";
import { entryById, libraryDomains } from "../core/library.js";
import { libraryChanged } from "../core/library-scope.js";
import { render } from "../core/navigation.js";
import { ui } from "../core/state.js";
import { hasNewEpisodes, watchingNow } from "../core/watching.js";
import { openDetail } from "./title-details.js";
import { episodeHelp, episodesOf, episodeCatalogDue, loadEpisodes } from "../services/episodes.js";
import { markNextEpisode, openCompletionChoice, openEpisodeLog } from "./episode-log.js";
import { tvCompletion } from "../core/tv-log.js";
import { statNote } from "../stats/charts.js";

const checkIcon = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';
// One button for each show. It marks the next episode and opens the panel to rate it.
function nextAction(e, pr, data = episodesOf(e)) {
  const next = pr?.next, name = next && "S" + next.s + " E" + next.e, finished = !next && tvCompletion(e, data);
  const button = (act, text, label, more = "") => '<div class="tv-resume-actions"><button type="button" class="btn sm tv-resume-mark" data-new="' + act + '" data-entry="' + esc(e.id) + '"' + more + ' aria-label="' + esc(label) + '">' + checkIcon + "<span>" + text + "</span></button></div>";
  return next ? button("next", "Mark " + name + " watched", "Mark " + e.title + " " + name + " watched", ' data-season="' + next.s + '" data-episode="' + next.e + '" data-revision="' + e.u + '"')
    : finished ? button("tv-finish", "Choose status", "Choose a status for " + e.title) : button("log-episode", "Log an episode", "Log an episode of " + e.title);
}

function nextEpisode(b) {
  if (b.disabled) return;
  b.disabled = true;
  try { return markNextEpisode(b.dataset.entry, b.dataset); }
  finally { if (b.isConnected) b.disabled = false; }
}

const caught = () => [...libraryDomains().tvProgress.values()].map(p => p.row)
  .filter(e => e.status === "caught");
const following = () => [...libraryDomains().tvProgress.values()].map(p => p.row)
  .filter(e => ["watching", "caught"].includes(e.status));
export const resumeRows = () => watchingNow(libraryDomains(), episodesOf);

function caughtUpShows() {
  const shows = caught().filter(e => !hasNewEpisodes(e, episodesOf(e)));
  popup("Caught up", (shows.length
    ? shows.map(e => '<div class="tv-follow-row"><button type="button" class="tool-row" data-show="' + esc(e.id) + '">' +
      thumb(e) + '<span>' + esc(e.title) + '<small>Caught up · following new episodes</small></span></button>' +
      (!episodeHelp(e) ? '<button type="button" class="btn sm" data-check-show="' + esc(e.id) + '">Check</button>' : "") + '</div>').join("")
    : statNote("No caught-up shows waiting for new episodes.")) +
    '<p class="note">When a new aired episode is found, its show returns to Continue Watching.</p>');
  tool.querySelectorAll("[data-show]").forEach(b => b.onclick = () => { tool.close(); openDetail(b.dataset.show); });
  tool.querySelectorAll("[data-check-show]").forEach(b => b.onclick = async () => {
    const e = entryById(b.dataset.checkShow);
    if (!e || b.disabled) return;
    const previous = b.textContent;
    b.disabled = true; b.textContent = "Checking…";
    try {
      await loadEpisodes(e, true);
      if (libraryChanged()) return;
      render();
      if (tool.open && b.isConnected) caughtUpShows();
      toast(hasNewEpisodes(entryById(e.id) || e, episodesOf(e)) ? "New episodes available." : "No new aired episodes found.");
    } catch (error) { toast(error.message || "Couldn’t check episodes."); }
    finally { if (b.isConnected) { b.disabled = false; b.textContent = previous; } }
  });
}

// A small, throttled background check while Home is open. Existing catalogue
// timestamps prevent repeated lookups. No diary records are modified by refresh.
let checking = false, lastAuto = 0;
const attempted = new Map();
export async function refreshTrackedEpisodes() {
  const now = Date.now();
  if (checking || now - lastAuto < 15 * 60 * 1000) return;
  const due = following().filter(e => !episodeHelp(e) && episodeCatalogDue(e, now) && now - (attempted.get(e.id) || 0) >= 24 * 60 * 60 * 1000)
    .sort((a,b) => (attempted.get(a.id) || 0) - (attempted.get(b.id) || 0) ||
      Number(b.status === "caught") - Number(a.status === "caught"));
  if (!due.length) return;
  lastAuto = now;
  checking = true; let changed = false, failures = 0;
  try {
    for (const e of due.slice(0, 2)) {
      if (libraryChanged() || ui.view !== "home") break;
      attempted.set(e.id, Date.now());
      try { await loadEpisodes(e); changed = true; }
      catch (error) { failures++; if (error.status === 429 || failures >= 2) break; }
    }
    if (changed && !libraryChanged() && ui.view === "home") render();
  } finally { checking = false; }
}

export { caughtUpShows, nextAction, nextEpisode, openEpisodeLog, openCompletionChoice };
