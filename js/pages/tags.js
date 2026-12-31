// The Tags page, opened from Settings: every tag, how often it is used, and changing
// one everywhere at once.
import { popup, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { libraryRows, raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { palette } from "../core/review-data.js";
import { appState, ui } from "../core/state.js";
import { cleanTag, existingTag, planTags, TAG_LENGTH, tagUsage } from "../core/tags.js";
import { saveEntry, saveList, transaction } from "../services/writes.js";
import { statNote } from "../stats/charts.js";

const COLOURS = ["Lilac", "Mint", "Pink", "Gold", "Blue", "Lime"];
const page = { q: "", sort: "used", chosen: new Set() };
const plural = (n, one, many = one + "s") => n.toLocaleString("en-GB") + " " + (n === 1 ? one : many);
const lists = () => appState.store.lists;
const usage = () => tagUsage(libraryRows(), lists());
const pill = (t) => '<button type="button" class="user-tag" style="--tc:' + t.color + '" data-tag-search="' + esc(t.name) + '" aria-label="Show titles tagged ' + esc(t.name) + '">' + esc(t.name) + "</button>";
const uses = (t) => [t.diary && plural(t.diary, "diary entry", "diary entries"), t.watch && t.watch.toLocaleString("en-GB") + " on your watchlist", t.lists && plural(t.lists, "Smart List")].filter(Boolean).join(" · ");
const listed = (names) => names.map((n) => "“" + n + "”").join(", ");

function rowsHtml(tags) {
  const q = page.q.trim().toLowerCase(), found = tags.filter((t) => t.name.toLowerCase().includes(q));
  if (page.sort === "name") found.sort((a, b) => a.name.localeCompare(b.name));
  return found.length ? '<ul class="tag-list">' + found.map((t) => '<li class="tag-row"><label class="tag-pick"><input type="checkbox" data-tag-pick="' + esc(t.name) + '"' + (page.chosen.has(t.name) ? " checked" : "") + ' aria-label="Select ' + esc(t.name) + '"></label>' +
    '<div class="tag-about">' + pill(t) + "<small>" + uses(t) + '</small></div><button type="button" class="btn sm" data-tag-edit="' + esc(t.name) + '" aria-label="Edit ' + esc(t.name) + '">Edit</button></li>').join("") + "</ul>" : '<p class="hint">No tags match.</p>';
}
const barHtml = () => (page.chosen.size ? "<span>" + plural(page.chosen.size, "tag") + ' selected</span><button type="button" class="btn sm" data-tag-do="merge"' + (page.chosen.size < 2 ? " disabled" : "") + '>Merge</button><button type="button" class="btn sm dng" data-tag-do="delete">Delete</button><button type="button" class="plink" data-tag-do="clear">Clear</button>' : '<span class="hint">Select two or more tags to merge them.</span>');

export function renderTags(entering = false) {
  if (entering) { page.q = ""; page.chosen.clear(); }
  const tags = usage(), names = new Set(tags.map((t) => t.name));
  for (const name of page.chosen) if (!names.has(name)) page.chosen.delete(name);
  $("#count").textContent = tags.length ? plural(tags.length, "tag") : "Your own labels for titles";
  $("#tags").innerHTML = '<a class="hero-back" href="#/settings"><span aria-hidden="true">‹</span> Settings</a>' + (tags.length
    ? '<div class="tag-tools"><input type="search" id="tag-q" aria-label="Search tags" placeholder="Search tags" value="' + esc(page.q) + '"><select id="tag-sort" aria-label="Sort tags"><option value="used">Most used</option><option value="name"' + (page.sort === "name" ? " selected" : "") + '>A to Z</option></select></div><div class="tag-bar" id="tag-bar" role="status">' + barHtml() + '</div><div id="tag-rows">' + rowsHtml(tags) + "</div>"
    : '<div class="empty"><h2>No tags yet</h2><p>Add tags when you log or edit a title, and they appear here.</p></div>');
  if (!tags.length) return;
  $("#tag-q").oninput = (ev) => { page.q = ev.target.value; $("#tag-rows").innerHTML = rowsHtml(usage()); };
  $("#tag-sort").onchange = (ev) => { page.sort = ev.target.value; $("#tag-rows").innerHTML = rowsHtml(usage()); };
  $("#tag-rows").onchange = (ev) => {
    const name = ev.target.dataset.tagPick;
    if (name === undefined) return;
    if (ev.target.checked) page.chosen.add(name); else page.chosen.delete(name);
    $("#tag-bar").innerHTML = barHtml();
  };
}

const swatches = (color) => '<fieldset class="tag-colours"><legend>Colour</legend>' + palette.map((c, i) => '<label style="--tc:' + c + '"><input type="radio" name="tag-colour" value="' + c + '"' + (c === color ? " checked" : "") + "><span>" + COLOURS[i] + "</span></label>").join("") + "</fieldset>";

// One form for editing a single tag and for merging several.
function openForm(names) {
  const all = usage(), tags = all.filter((t) => names.includes(t.name)), many = tags.length > 1;
  if (!tags.length) return;
  popup(many ? "Merge tags" : "Edit tag", (many ? "<p>" + esc(listed(tags.map((t) => t.name))) + " become one tag.</p>" : "") +
    '<form id="tag-form"><div class="f"><label for="tag-name">' + (many ? "Name to keep" : "Name") + '</label><input id="tag-name" type="text" maxlength="' + TAG_LENGTH + '" value="' + esc(tags[0].name) + '" autocomplete="off"><p class="note" id="tag-note" role="status"></p></div>' + swatches(tags[0].color) +
    '<div class="act-row">' + (many ? "" : '<button type="button" class="btn dng away" id="tag-delete">Delete tag</button>') + '<button type="submit" class="btn pri">Review changes</button></div></form>');
  const input = $("#tag-name"), note = $("#tag-note"), others = all.map((t) => t.name);
  const target = () => existingTag(cleanTag(input.value), others, names);
  const joins = () => { const to = target(); return !names.includes(to) && others.includes(to) ? to : ""; };
  let picked = false;
  $(".tag-colours").onchange = () => { picked = true; };
  input.oninput = () => {
    const to = joins();
    note.textContent = to ? "You already have “" + to + "”, so " + (many ? "these tags" : "this tag") + " will be merged into it." : "";
    // Joining a tag offers its colour, unless one has been picked here.
    if (!picked) tool.querySelector('[name="tag-colour"][value="' + (to ? all.find((t) => t.name === to) : tags[0]).color + '"]').checked = true;
  };
  if (!many) $("#tag-delete").onclick = () => review(names, "", "");
  $("#tag-form").onsubmit = (ev) => {
    ev.preventDefault();
    const to = target(), color = tool.querySelector('[name="tag-colour"]:checked')?.value || "";
    if (!to) { note.textContent = "Enter a name."; return input.focus(); }
    review(names, to, color);
  };
}

const stamp = (plan) => JSON.stringify([plan.entries.map(({ e, patch }) => [e.id, e.u, patch.tags]), plan.lists.map((l) => [l.id, l.u]), plan.stranded.map((l) => l.id)]);
// What would change, before anything does.
function review(names, to, color) {
  const plan = planTags(raw(), lists(), names, to, color), n = plan.entries.length;
  if (!n && !plan.lists.length) { tool.close(); return toast("Nothing to change."); }
  const diary = plan.entries.filter(({ e }) => !e.wl).length, renamed = names.some((x) => x !== to);
  const what = !to ? "Delete " + listed(names) : renamed ? listed(names.filter((x) => x !== to)) + " → “" + to + "”" : "New colour for “" + to + "”";
  popup("Review tag changes", '<p class="tag-what">' + esc(what) + "</p><p><b>" + plural(n, "entry", "entries") + "</b> will change: " + diary.toLocaleString("en-GB") + " in your diary and " + (n - diary).toLocaleString("en-GB") + " on your watchlist." +
    (plan.lists.length ? " " + plural(plan.lists.length, "Smart List") + " will follow the new name." : "") + "</p>" +
    (plan.stranded.length ? statNote((plan.stranded.length === 1 ? "The Smart List " : "The Smart Lists ") + esc(listed(plan.stranded.map((l) => l.name))) + (plan.stranded.length === 1 ? " looks" : " look") + " for this tag and will be empty until you change the rule.") : "") +
    (to ? "" : statNote("Only the tag is removed. Your titles, ratings and reviews stay.")) +
    '<div class="preview-rows">' + plan.entries.slice(0, 200).map(({ e }) => "<div>" + esc(e.title) + "</div>").join("") + (n > 200 ? "<div>and " + (n - 200).toLocaleString("en-GB") + " more</div>" : "") +
    '</div><div class="act-row"><button type="button" class="btn" id="tag-back">Cancel</button><button type="button" class="btn ' + (to ? "pri" : "dng") + '" id="tag-apply">' + (to ? "Apply to " : "Delete from ") + plural(n, "entry", "entries") + "</button></div>");
  $("#tag-back").onclick = () => tool.close();
  $("#tag-apply").onclick = () => {
    // Syncing can change the library while this is open.
    const now = planTags(raw(), lists(), names, to, color);
    if (stamp(now) !== stamp(plan)) { review(names, to, color); return toast("Your library changed. Check the new numbers."); }
    if (!transaction(() => {
      for (const { e, patch } of now.entries) saveEntry({ ...e, ...patch }, true);
      for (const l of now.lists) saveList(l, true);
    }, to ? "Tag change" : "Tag deletion")) { tool.close(); return toast("Nothing was saved. This device is out of storage."); }
    followFilters(names, to);
    page.chosen.clear();
    tool.close();
    render();
  };
}
// A page still filtered to the old name would look empty.
function followFilters(names, to) {
  for (const values of [ui.extra, ui.wextra, ui.seenextra]) if (values && names.includes(values.tags)) { if (to) values.tags = to; else delete values.tags; }
}

export function openTags() {
  if (tool.open) tool.close();
  location.hash = "#/tags";
}
export function handleTags(t) {
  const d = t.dataset;
  if (d.tagEdit !== undefined) { openForm([d.tagEdit]); return true; }
  if (d.tagDo === "merge") { openForm(usage().map((x) => x.name).filter((x) => page.chosen.has(x))); return true; }
  if (d.tagDo === "delete") { review([...page.chosen], "", ""); return true; }
  if (d.tagDo === "clear") { page.chosen.clear(); renderTags(); return true; }
  return false;
}
