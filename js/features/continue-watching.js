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
const starIcon = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/></svg>';

function nextAction(e, pr, data = episodesOf(e)) {
  const id = esc(e.id), next = pr?.next;
  const attr = ' data-entry="' + id + '"';
  const log = '<button type="button" class="btn sm tv-resume-log" data-new="log-episode"' + attr +
    ' aria-label="Log and rate episode for ' + esc(e.title) + '">' + starIcon + '<span>Log &amp; rate</span></button>';
  let primary = "";
  if (next) primary = '<button type="button" class="btn sm tv-resume-mark" data-new="next"' + attr +
    ' data-season="' + next.s + '" data-episode="' + next.e + '" data-revision="' + e.u +
    '" aria-label="Mark ' + esc(e.title) + ' S' + next.s + ' E' + next.e + ' watched">' + checkIcon + '<span>Mark watched</span></button>';
  else if (tvCompletion(e, data)) primary = '<button type="button" class="btn sm tv-resume-mark" data-new="tv-finish"' + attr +
    '>' + checkIcon + '<span>Choose status</span></button>';
  return '<div class="tv-resume-actions">' + primary + log + '</div>';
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
export async function refreshTrackedEpisodes({ force = false, button } = {}) {
  if (checking || (!force && Date.now() - lastAuto < 15 * 60 * 1000)) return;
  const now = Date.now();
  const due = following().filter(e => !episodeHelp(e) &&
    (force || (episodeCatalogDue(e, now) && now - (attempted.get(e.id) || 0) >= 24 * 60 * 60 * 1000)))
    .sort((a,b) => (attempted.get(a.id) || 0) - (attempted.get(b.id) || 0) ||
      Number(b.status === "caught") - Number(a.status === "caught"));
  if (!due.length) { if (force) toast("No linked shows to refresh."); return; }
  if (!force) lastAuto = now;
  const batch = due.slice(0, force ? 6 : 2);
  checking = true; let changed = false, failures = 0, checked = 0;
  if (button) { button.disabled = true; button.textContent = "Checking…"; }
  try {
    for (const e of batch) {
      if (libraryChanged() || (!force && ui.view !== "home")) break;
      attempted.set(e.id, Date.now());
      try { await loadEpisodes(e, force); changed = true; checked++; }
      catch (error) { failures++; if (error.status === 429 || failures >= 2) break; }
    }
    if (changed && !libraryChanged() && ui.view === "home") render();
    if (force && !libraryChanged()) toast("Checked " + checked + " show" + (checked === 1 ? "" : "s") +
      (failures ? " · " + failures + " failed" : "") + (due.length > batch.length ? " · check again for more" : "."));
  } finally {
    checking = false;
    if (button?.isConnected) { button.disabled = false; button.textContent = "Check episodes"; }
  }
}

export { caughtUpShows, nextAction, nextEpisode, openEpisodeLog, openCompletionChoice };
