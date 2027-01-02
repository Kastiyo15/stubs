// Logging a watchlist title in a few taps. The full form is one more tap away and
// starts from whatever has been filled in here.
import { contextFields, wireContext } from "../components/context-fields.js";
import { popup, tool } from "../components/dialog.js";
import { stars } from "../components/ratings.js";
import { markCard } from "../components/review-motion.js";
import { toast } from "../components/toast.js";
import { today } from "../core/format.js";
import { all, entryById, keyer } from "../core/library.js";
import { render } from "../core/navigation.js";
import { plusDays } from "../core/releases.js";
import { appState } from "../core/state.js";
import { loggedFrom } from "../core/viewing-context.js";
import { canBeWatchedOn } from "../core/episode-dates.js";
import { episodesOf } from "../services/episodes.js";
import { saveEntry } from "../services/writes.js";
import { openSheet } from "./review-editor.js";
import { offerUndo } from "./undo.js";

export function openQuickLog(id) {
  const e = entryById(id, true);
  if (!e) return toast("That title isn’t on your watchlist any more.");
  if (e.kind === "tv") return openSheet(null, { fromWl: e });
  const seen = all(), key = keyer([...seen, e]), again = seen.some((x) => key(x) === key(e)), now = today();
  const q = { watched: now, rating: 0, status: "", place: "", via: "", company: [] };
  let other = false;
  const chip = (name, value, label, on) => '<button type="button" class="tg" data-q-' + name + '="' + value + '" aria-pressed="' + on + '">' + label + "</button>";
  popup("Log " + e.title, '<div class="quick-log"><div class="f"><span class="lab">' + (e.kind === "tv" ? "Date" : "Watched") + '</span><div class="toggles" id="q-when"></div><input type="date" id="q-date" aria-label="Date watched" min="1930-01-01" max="' + now + '" value="' + now + '" hidden></div>' +
    (e.kind === "tv" ? '<div class="f"><span class="lab">How far</span><div class="toggles" id="q-status"></div></div>' : "") +
    '<div class="f"><span class="lab" id="q-rate-l">Rating, if you like</span><div class="q-rate-row"><div id="q-rate" role="slider" tabindex="0" aria-labelledby="q-rate-l" aria-valuemin="0" aria-valuemax="5"></div><span id="q-rate-v" class="note"></span></div></div>' + contextFields() +
    (again ? '<p class="note">You’ve logged this before, so it’s saved as a rewatch.</p>' : "") + '<p class="note err" id="q-error" role="alert"></p>' +
    '<div class="act-row"><button type="button" class="btn" id="q-full">Full form</button><button type="button" class="btn pri" id="q-save">Save</button></div></div>');
  const get = (s) => tool.querySelector("#q-" + s), rate = get("rate"), date = get("date");
  const paint = () => {
    get("when").innerHTML = chip("when", now, "Today", !other && q.watched === now) + chip("when", plusDays(now, -1), "Yesterday", !other && q.watched !== now) + chip("when", "other", "Another day", other);
    date.hidden = !other;
    if (get("status")) get("status").innerHTML = chip("status", "watching", "Just started", q.status === "watching") + chip("status", "completed", "Finished it", q.status === "completed");
    rate.innerHTML = [1, 2, 3, 4, 5].map((n) => '<span class="q-star" style="--fill:' + Math.max(0, Math.min(1, q.rating - n + 1)) * 100 + '%">★</span>').join("");
    rate.setAttribute("aria-valuenow", q.rating);
    rate.setAttribute("aria-valuetext", q.rating ? q.rating + " out of 5 stars" : "Not rated");
    get("rate-v").innerHTML = q.rating ? stars(q.rating) + ' <button type="button" class="plink" data-q-clear>Clear</button>' : "Not rated";
  };
  const setRating = (n) => { q.rating = Math.max(0, Math.min(5, n)); paint(); };
  rate.onclick = (ev) => { const b = rate.getBoundingClientRect(); setRating(Math.max(0.5, Math.ceil((ev.clientX - b.left) / b.width * 10) / 2)); };
  rate.onkeydown = (ev) => {
    const to = { ArrowRight: q.rating + 0.5, ArrowUp: q.rating + 0.5, ArrowLeft: q.rating - 0.5, ArrowDown: q.rating - 0.5, Home: 0, End: 5 }[ev.key];
    if (to !== undefined) { ev.preventDefault(); setRating(to); }
  };
  date.onchange = () => { q.watched = date.value; };
  wireContext(tool, q);
  tool.querySelector(".quick-log").addEventListener("click", (ev) => {
    const d = ev.target.closest("button")?.dataset;
    if (!d) return;
    if (d.qWhen) {
      other = d.qWhen === "other";
      q.watched = other ? date.value : d.qWhen;
      paint();
      if (other) date.focus(); else tool.querySelector('[data-q-when="' + d.qWhen + '"]').focus();
    }
    if (d.qStatus) { q.status = d.qStatus; paint(); tool.querySelector('[data-q-status="' + d.qStatus + '"]').focus(); }
    if ("qClear" in d) { setRating(0); rate.focus(); }
  });
  const ready = () => {
    if (other) q.watched = date.value;
    if (canBeWatchedOn(q.watched)) return true;
    get("error").textContent = "Choose a day that isn’t in the future.";
    date.focus();
    return false;
  };
  get("save").onclick = () => {
    if (!ready()) return;
    // The title may have been changed or removed while this window was open.
    const latest = entryById(id, true);
    if (!latest) { tool.close(); return toast("That title isn’t on your watchlist any more."); }
    const before = structuredClone(appState.store);
    if (!saveEntry(loggedFrom(latest, { ...q, again }, episodesOf(latest)))) { get("error").textContent = "Couldn’t save. This browser’s storage may be full."; return; }
    tool.close();
    offerUndo(before, "Logged " + latest.title);
    render();
    markCard(id);
    toast("Saved to Diary.");
  };
  get("full").onclick = () => {
    if (!ready()) return;
    const latest = entryById(id, true);
    tool.close();
    if (latest) openSheet(null, { fromWl: latest, quick: { ...q, ongoing: q.status === "watching", rewatch: again } });
  };
  paint();
}
