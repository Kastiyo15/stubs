// Titles that were changed in two places. Everything else keeps syncing while
// these wait; until a choice is made the account's version is shown everywhere.
import { ask } from "../components/confirm-panel.js";
import { popup, tool } from "../components/dialog.js";
import { stars } from "../components/ratings.js";
import { toast } from "../components/toast.js";
import { PLACES } from "../core/viewing-context.js";
import { STATUS } from "../core/validation.js";
import { openConflicts, resolveConflict } from "../core/account-merge.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, plural } from "../core/format.js";
import { norm } from "../core/library.js";
import { normList } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState } from "../core/state.js";
import { canWriteStore } from "../core/storage.js";
import { snapshot } from "../services/backups.js";
import { readConflicts, writeConflicts } from "../services/account-sync.js";
import { transaction, saveEntry, saveList } from "../services/writes.js";
import { statNote } from "../stats/charts.js";

const NAMES = { title: "Title", watched: "Viewing", progress: "Progress", rating: "Rating", review: "Review", note: "Note", fav: "Favourite", liked: "Liked", priv: "Hidden from friends",
  place: "Where", via: "Watched on", company: "With", tags: "Tags", scores: "Scores", epr: "Episode ratings", epd: "Episode dates", eprev: "Episode reviews", sr: "Season ratings", srev: "Season reviews", gp: "Guided reflection",
  name: "Name", desc: "Description", ranked: "Ranked", items: "Titles and order", rule: "Smart list rules", pinned: "Pinned" };
const NONE = "Nothing";
function value(name, v) {
  if (name === "title") return [v.title, v.year, v.kind === "tv" ? "TV" : "Film"].filter(Boolean).join(" · ");
  if (name === "watched") return v.wl ? "On the watchlist" : (v.watched ? "Watched " + fmtDate(v.watched) : "Watched, no date") + (v.rewatch ? " · rewatch" : "");
  if (name === "progress") return [STATUS[v.status], v.seasons && "Seasons " + v.seasons,
    ...Object.entries(v.eps || {}).map(([s, n]) => "Season " + s + ": " + (Array.isArray(n) ? n.length : n) + " episodes")].filter(Boolean).join(" · ") || NONE;
  const x = v[name];
  if (x === undefined || x === "" || x === 0 || (Array.isArray(x) && !x.length)) return NONE;
  if (typeof x === "boolean") return x ? "Yes" : "No";
  if (name === "place") return PLACES[x] || String(x);
  if (name === "rating") return stars(x);
  if (name === "items") return plural(x.length, "title: ", "titles: ") + x.map((i) => i.title).join(", ");
  if (Array.isArray(x)) return x.join(", ");
  if (typeof x === "object") return Object.entries(x).map(([k, y]) => k.replace(".", "×") + ": " + (typeof y === "object" ? JSON.stringify(y) : y)).join(", ") || NONE;
  return String(x);
}
const recordOf = (c) => appState.store[c.collection].find((r) => String(r.id) === c.id);
const pending = () => openConflicts(readConflicts(), appState.store);

function card(c, i) {
  const r = recordOf(c) || c.record, gone = !recordOf(c), shown = { ...r, ...(c.collection === "entries" ? norm(r) : normList(r)) };
  const button = (choice, label) => '<button type="button" class="btn sm" data-choose="' + choice + '" data-at="' + i + '">' + label + "</button>";
  const head = '<div class="conflict"><h3>' + esc(r.title || r.name || c.name) + "</h3>";
  if (c.type !== "edited")
    return head + statNote(c.type === "deleted-here" ? "You deleted this here, but it was changed on another device. It has been kept." : "This was deleted on another device, but you changed it here. It has been kept.") +
      '<div class="cloud-actions">' + button("keep", "Keep it") + button("delete", "Delete everywhere") + "</div></div>";
  const side = (label, get) => '<div class="conflict-side"><b>' + label + "</b><dl>" + c.groups.map((g) =>
    "<dt>" + esc(NAMES[g.name] || g.name) + "</dt><dd>" + esc(value(g.name, get(g))) + "</dd>").join("") + "</dl></div>";
  return head + '<div class="conflict-sides">' + side("This device’s version", (g) => g.mine) + (gone ? '<div class="conflict-side"><b>Account</b><p class="note">Deleted on another device.</p></div>' : side("Account’s version, in use now", () => shown)) + "</div>" +
    '<div class="cloud-actions">' + button("mine", gone ? "Restore this device’s" : "Use this device’s") + button("account", gone ? "Leave it deleted" : "Keep the account’s") + "</div></div>";
}

function choose(items, choice) {
  if (!canWriteStore()) return toast("Another Stubs tab may be editing. Close it first.");
  const done = new Set(items.map((c) => c.key)), changes = items.map((c) => [c, resolveConflict(c, choice, recordOf(c))]).filter(([, next]) => next !== undefined);
  if (changes.length) {
    snapshot(appState.store, "Before resolving sync choices");
    const ok = transaction(() => {
      for (const [c, next] of changes) {
        if (next) (c.collection === "lists" ? saveList : saveEntry)(next, true);
        else {
          const old = recordOf(c);
          appState.store[c.collection] = appState.store[c.collection].filter((r) => r !== old);
          appState.store.tomb[c.id] = Math.max(Date.now(), (Number(old?.u) || 0) + 1);
        }
      }
    });
    // The choice stays listed, so nothing is lost by a failed save.
    if (!ok) return toast("Couldn’t save that choice. Check browser storage.");
  }
  writeConflicts(readConflicts().filter((c) => !done.has(c.key)));
  render();
  showConflicts(true);
}

export function showConflicts(continuing = false) {
  const items = pending();
  if (!items.length) {
    if (continuing) { tool.close(); toast("All choices made. Your account will update shortly."); }
    else popup("Choices needed", statNote("Nothing needs your choice. Everything is in step."));
    return;
  }
  const edited = items.filter((c) => c.type === "edited"), LIMIT = 40;
  popup("Choices needed", statNote("These were changed in two places before the changes could meet. Your other titles keep syncing. Details changed in only one place are already combined.") +
    (edited.length > 1 ? '<div class="cloud-actions"><button type="button" class="btn sm" data-all="mine">Use this device’s for all ' + edited.length + '</button> <button type="button" class="btn sm" data-all="account">Keep the account’s for all ' + edited.length + "</button></div>" : "") +
    items.slice(0, LIMIT).map(card).join("") + (items.length > LIMIT ? statNote("Showing the first " + LIMIT + " of " + items.length + ".") : ""));
  tool.querySelectorAll("[data-choose]").forEach((b) => (b.onclick = () => choose([items[b.dataset.at]], b.dataset.choose)));
  tool.querySelectorAll("[data-all]").forEach((b) => (b.onclick = async () => {
    if (await ask(b.textContent + " titles?", "A backup is saved in this browser first.", "Use for all", { tone: "pri" })) choose(edited, b.dataset.all);
  }));
}
export function paintConflicts() {
  const n = readConflicts().length, button = $("#conflict-alert");
  if (!button) return;
  button.hidden = !n;
  button.textContent = n === 1 ? "1 title needs your choice" : n + " titles need your choice";
}
