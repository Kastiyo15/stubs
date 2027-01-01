// Importing from Letterboxd: read, show what would change, then save it all at once.
import { popup, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { LIMITS } from "../core/account-limits.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, num, plural } from "../core/format.js";
import { raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { letterboxdPart } from "../core/parts.js";
import { appState, viewState } from "../core/state.js";
import { saveEntry, saveList, transaction } from "../services/writes.js";
import { statNote } from "../stats/charts.js";
import { stars } from "../components/ratings.js";
import { canLookUp } from "../services/film-access.js";
import { repairImported } from "./import-repair.js";

const SHOWN = 300;
const failed = (message) => popup("Import failed", statNote(esc(message)));

// What reads the files comes when it is first needed. -> false when it can't be had.
let part = null;
async function ready() {
  try { part ||= await letterboxdPart(); }
  catch { failed("Stubs couldn’t load what it needs to read the file. Check your connection and try again."); }
  return !!part;
}
export async function importLetterboxdZip(file) {
  popup("Reading export", '<p role="status">Reading your Letterboxd export…</p>');
  if (!(await ready())) return;
  let files;
  try { files = await part.unzip(await file.arrayBuffer(), part.wantedFile); }
  catch (error) { return failed(error.message); }
  if (!files.size) return failed("This ZIP doesn’t look like a Letterboxd export. Export your data from Letterboxd’s settings and choose the ZIP it gives you.");
  review(part.readExport(files));
}
// One file on its own. -> false when it isn't from Letterboxd.
export async function importLetterboxdFile(text) {
  if (!(await ready())) return true;
  const kind = part.fileKind(text);
  if (!kind) return false;
  if (kind.startsWith("ask")) ask(text, kind); else review(part.readOne(text, kind));
  return true;
}
// Letterboxd gives several files the same columns, so only the person knows which this is.
function ask(text, kind) {
  const choices = kind === "ask" ? [["watched", "Films I’ve watched", "From watched.csv. Added without a viewing date."], ["watchlist", "My watchlist", "From watchlist.csv. Added to your watchlist."], ["likes", "Films I’ve liked", "From likes/films.csv. Added as watched and liked, without a date."]]
    : [["ratings", "My ratings", "From ratings.csv. Its dates are when you rated each film, so films are added without a viewing date."], ["diary", "Viewings with ratings", "Each date is the day you watched the film."]];
  popup("What is this file?", statNote("Letterboxd uses the same columns for different files. Choose what this one holds. Nothing is imported yet.") +
    '<div class="lb-choices">' + choices.map(([k, label, note]) => '<button type="button" class="tool-row" data-lb="' + k + '"><span>' + label + "<small>" + note + "</small></span></button>").join("") + "</div>");
  for (const b of tool.querySelectorAll("[data-lb]")) b.onclick = () => review({ ...part.readOne(text, b.dataset.lb), likesOnly: b.dataset.lb === "likes" });
}

const detail = (e) => [e.wl ? "" : e.watched ? fmtDate(e.watched) : "No date", e.year || "", e.rating && stars(e.rating), e.rewatch && "Rewatch", e.liked && "Liked", e.review && "Review", e.tags.length && plural(e.tags.length, "tag")].filter(Boolean).join(" · ");
const FILLED = { review: "review", rating: "rating", liked: "like", tags: "tags" };

function review(x) {
  const s = part.stageExport(x, raw(), appState.store.lists), before = JSON.stringify(appState.store);
  // [id, title, note, rows [{ id, title, sub }], on by default]
  const row = (e) => ({ id: e.id, title: e.title, sub: detail(e) });
  const groups = [
    ["dated", "Diary viewings", "", s.dated.map(row), true],
    ["undated", "Watched, no date", "These join your Watched page, not your dated diary.", s.undated.map(row), true],
    ["watchlist", "Watchlist", "", s.watchlist.map(row), true],
    ["lists", "Lists", s.notes ? plural(s.notes, "note") + " on single films can’t be kept." : "", s.lists.map((l) => ({ id: l.id, title: l.name, sub: plural(l.items.length, "film") })), true],
    ["fill", "Add missing details to titles you already have", "Fills blanks only. Anything you’ve already entered stays as it is.", s.fill.map(({ e, patch }) => ({ id: e.id, title: e.title, sub: "Adds " + Object.keys(FILLED).filter((k) => k in patch).map((k) => FILLED[k]).join(", ") })), false],
  ].filter((g) => g[3].length);
  const off = new Set(s.possible), on = new Map(groups.map((g) => [g[0], g[4]]));
  const count = (g) => (on.get(g[0]) ? g[3].filter((r) => !off.has(r.id)).length : 0);
  const left = [s.skipped.length && plural(s.skipped.length, "item") + " already in your library", s.watchedAlready && plural(s.watchedAlready, "watchlist film") + " you’ve since watched", s.lostLikes && plural(s.lostLikes, "like") + " for films not marked watched"].filter(Boolean);
  popup("Review Letterboxd import", (groups.length ? "<p>Nothing is saved until you select Import. Your existing entries are never overwritten.</p>" : "<p>Everything in this file is already in your library.</p>") +
    (s.possible.size ? statNote(plural(s.possible.size, "possible duplicate") + " unticked. Open the groups to check them.") : "") +
    groups.map((g) => '<div class="lb-group"><label class="preview-item"><input type="checkbox" data-lb-group="' + g[0] + '"' + (g[4] ? " checked" : "") + "><span>" + g[1] + '<small data-lb-count="' + g[0] + '"></small></span></label>' + (g[2] ? '<p class="note">' + g[2] + "</p>" : "") +
      '<details data-lb-rows="' + g[0] + '"><summary>Show all</summary><div class="preview-rows"></div></details></div>').join("") +
    (left.length ? '<details class="lb-left"><summary>Left out: ' + esc(left.join(", ")) + "</summary>" + (s.skipped.length ? statNote(esc(s.skipped.slice(0, 200).join(", ")) + (s.skipped.length > 200 ? " and " + num(s.skipped.length - 200) + " more" : "")) : "") + "</details>" : "") +
    '<p class="note" id="lb-note" role="status"></p>' + (groups.length ? '<div class="act-row"><button type="button" class="btn pri" id="lb-go">Import</button></div>' : ""));
  if (!groups.length) return;
  const update = () => {
    for (const g of groups) $('[data-lb-count="' + g[0] + '"]').textContent = on.get(g[0]) ? num(count(g)) + " of " + num(g[3].length) + " selected" : "Not selected · " + num(g[3].length) + " available";
    const n = groups.reduce((a, g) => a + count(g), 0), added = groups.reduce((a, g) => a + (["dated", "undated", "watchlist"].includes(g[0]) ? count(g) : 0), 0);
    const full = appState.store.entries.length + added > LIMITS.entries || appState.store.lists.length + (count(groups.find((g) => g[0] === "lists") || ["", "", "", []])) > LIMITS.lists;
    $("#lb-go").disabled = !n || full;
    $("#lb-go").textContent = n ? "Import " + plural(n, "item") : "Import";
    $("#lb-note").textContent = full ? "That is more than Stubs can hold (" + num(LIMITS.entries) + " entries and " + num(LIMITS.lists) + " lists). Untick some first." : "";
  };
  for (const box of tool.querySelectorAll("[data-lb-group]")) box.onchange = () => { on.set(box.dataset.lbGroup, box.checked); update(); };
  for (const d of tool.querySelectorAll("[data-lb-rows]")) {
    const rows = groups.find((g) => g[0] === d.dataset.lbRows)[3], sorted = [...rows.filter((r) => s.possible.has(r.id)), ...rows.filter((r) => !s.possible.has(r.id))];
    let shown = 0;
    const more = () => {
      const html = sorted.slice(shown, shown + SHOWN).map((r) => '<label class="preview-item"><input type="checkbox" data-lb-row="' + esc(r.id) + '"' + (off.has(r.id) ? "" : " checked") + "><span>" + esc(r.title) + "<small>" + (s.possible.has(r.id) ? (d.dataset.lbRows === "lists" ? "You have a list with this name · " : "Possible duplicate · ") : "") + esc(r.sub) + "</small></span></label>").join("");
      d.querySelector(".lb-more")?.remove();
      shown += SHOWN;
      d.querySelector(".preview-rows").insertAdjacentHTML("beforeend", html + (shown < sorted.length ? '<button type="button" class="btn sm lb-more">Show ' + num(Math.min(SHOWN, sorted.length - shown)) + " more</button>" : ""));
      const b = d.querySelector(".lb-more");
      if (b) b.onclick = more;
    };
    d.ontoggle = () => { if (d.open && !shown) more(); };
    d.onchange = (ev) => { const id = ev.target.dataset.lbRow; if (id === undefined) return; if (ev.target.checked) off.delete(id); else off.add(id); update(); };
  }
  update();
  $("#lb-go").onclick = () => {
    // Syncing can change the library while this is open.
    if (JSON.stringify(appState.store) !== before) { review(x); return toast("Your library changed. Check the import again."); }
    const chosen = (name, items, id = (v) => v.id) => (on.get(name) ? items.filter((v) => !off.has(id(v))) : []);
    const entries = [...chosen("dated", s.dated), ...chosen("undated", s.undated), ...chosen("watchlist", s.watchlist)], lists = chosen("lists", s.lists), fill = chosen("fill", s.fill, (v) => v.e.id);
    if (!transaction(() => {
      for (const e of entries) saveEntry(e, true);
      for (const { e, patch } of fill) saveEntry({ ...e, ...patch }, true);
      for (const l of lists) saveList(l, true);
    }, "Letterboxd import")) { $("#lb-note").textContent = "There isn’t enough room on this device for all of it, so nothing was imported. Untick some groups and try again."; return; }
    tool.close();
    viewState.settingsBuilt = false;
    render();
    toast("Imported " + [entries.length && plural(entries.length, "title"), lists.length && plural(lists.length, "list"), fill.length && "details for " + plural(fill.length, "title")].filter(Boolean).join(", ") + "." + (canLookUp() && (entries.length || lists.length) ? " Posters and details follow in a few seconds. Keep Stubs open until they’re done." : ""));
    if (entries.length || lists.length) void repairImported(entries.map((e) => e.id), lists.map((l) => l.id));
  };
}
