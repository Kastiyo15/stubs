// Watchlists that several friends edit. They live in the account, not in anyone's
// library, so each window reads them afresh and nothing is kept in the browser.
import { popup, tool } from "../components/dialog.js";
import { avatar, titleRow } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { raw } from "../core/library.js";
import { normItem } from "../core/lists.js";
import { seenCheck } from "../core/title-identity.js";
import { okDate } from "../core/validation.js";
import { suggestionInfo } from "../features/suggestion-details.js";
import { canLookUp } from "../services/film-access.js";
import { groupAct, groupItem, readGroup, readGroups, readPeople, saveGroup } from "../services/friends.js";
import { tmdb } from "../services/tmdb.js";
import { statNote } from "../stats/charts.js";
import { openPerson } from "./friends.js";

const PAGE = 60;
const titleKey = (t) => t.kind + "#" + t.tmdb;
const titles = (n) => n + (n === 1 ? " title" : " titles");
const button = (action, id, label, name = "", more = "") => '<button type="button" class="btn sm' + more + '" data-group="' + action + '" data-id="' + esc(id) + '"' + (name ? ' aria-label="' + esc(label + ": " + name) + '"' : "") + ">" + label + "</button>";
// Tells the Friends page to read everything again.
let refresh = () => {};

/* ---------- on the Friends page ---------- */
export const invitesHtml = (invited) => '<ul class="people">' + invited.map((l) => '<li class="person"><div class="person-main">' + avatar(l.person) + "<span><b>" + esc(l.name) + "</b><small>From " + esc(l.person.name) + '</small></span></div><div class="person-acts">' +
  button("join", l.id, "Join", l.name, " pri") + button("decline", l.id, "Decline", l.name) + "</div></li>").join("") + "</ul>";
export function groupsHtml(joined) {
  const others = (l) => l.people.filter((p) => !p.me && p.role !== "invited").map((p) => p.name);
  const list = joined.map((l) => '<li class="person"><button type="button" class="person-main" data-group="open" data-id="' + esc(l.id) + '"><span><b>' + esc(l.name) + "</b><small>" + titles(l.count) + " · " +
    (others(l).length ? "with " + esc(others(l).slice(0, 3).join(", ")) + (others(l).length > 3 ? " and " + (others(l).length - 3) + " more" : "") : "only you so far") + "</small></span></button></li>").join("");
  return (list ? '<ul class="people">' + list + "</ul>" : '<p class="hint">Keep a list with friends of what to watch together. Everyone on it can add and remove titles.</p>') +
    '<button type="button" class="btn sm profile-more" data-group="new">New shared watchlist</button>';
}

/* ---------- windows ---------- */
export const failed = (box, e, retry) => {
  if (!box.isConnected) return;
  box.innerHTML = statNote(esc(e.message)) + '<button type="button" class="btn sm profile-more" id="group-retry">Try again</button>';
  box.querySelector("#group-retry").onclick = retry;
};
// Runs a change from a button. True once the account has it.
export async function change(b, work) {
  if (b) b.disabled = true;
  try { await work(); return true; }
  catch (e) { toast(e.message); if (b?.isConnected) b.disabled = false; return false; }
}
function nameForm(title, value, label, save) {
  popup(title, '<form id="group-form"><div class="f"><label for="group-name">Name</label><input type="text" id="group-name" required maxlength="80" placeholder="e.g. Friday films" value="' + esc(value) + '"></div><p class="note err" id="group-error" role="alert"></p><div class="cloud-actions"><button type="submit" class="btn pri">' + label + "</button></div></form>");
  const form = tool.querySelector("form"), input = tool.querySelector("#group-name"), submit = form.querySelector("[type=submit]");
  input.focus();
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (!input.value.trim()) return input.focus();
    submit.disabled = true;
    try { await save(input.value.trim(), () => form.isConnected); }
    catch (e) { submit.disabled = false; if (form.isConnected) tool.querySelector("#group-error").textContent = e.message; }
  };
}
export function newGroup(title = null) {
  let made = "";
  nameForm("New shared watchlist", "", "Create", async (name, here) => {
    // If only the title failed, trying again doesn't make a second list.
    made = made ? await saveGroup(made, name) : await saveGroup(null, name);
    if (title) await groupItem(made, title, true);
    toast("Created “" + name + "”." + (title ? " " + title.title + " is on it." : ""));
    void refresh();
    if (here()) void openPeople(made);
  });
}
// Inviting and removing people, for shared watchlists and challenges.
export async function openInvites(opts) {
  popup("People", '<div id="group-people">' + statNote("Loading…") + "</div>");
  const box = tool.querySelector("#group-people");
  let l, friends;
  try { [l, { friends = [] } = {}] = await Promise.all([opts.read(), readPeople().then((p) => p || {})]); }
  catch (e) { return failed(box, e, () => openInvites(opts)); }
  if (!box.isConnected) return;
  tool.querySelector("#tools-title").textContent = opts.title(l);
  const on = new Map(l.people.map((p) => [p.id, p.role]));
  const row = (p) => '<li class="person"><div class="person-main">' + avatar(p) + "<span><b>" + esc(p.name) + "</b><small>" + ({ member: opts.on, invited: "Invited, hasn’t answered" }[on.get(p.id)] || "@" + esc(p.username)) + '</small></span></div><div class="person-acts">' +
    (on.has(p.id) ? button("remove", p.id, on.get(p.id) === "invited" ? "Cancel invitation" : "Remove", p.name) : button("invite", p.id, "Invite", p.name, " pri")) + "</div></li>";
  box.innerHTML = '<button type="button" class="btn sm" data-group="back">‹ ' + esc(l.name) + "</button>" + (friends.length ? '<ul class="people">' + friends.map(row).join("") + "</ul>" : statNote("Add a friend first, then invite them here.")) + '<p class="note">' + opts.note + "</p>";
  box.onclick = async (ev) => {
    const b = ev.target.closest("[data-group]");
    if (!b) return;
    if (b.dataset.group === "back") return void opts.back();
    if (!(await change(b, () => opts.act(b.dataset.group, b.dataset.id)))) return;
    void opts.refresh();
    if (box.isConnected) void openInvites(opts);
  };
}
const openPeople = (id) => openInvites({ title: (l) => "People on " + l.name, on: "On the list", note: "People you invite can see the list and everyone on it once they join. They can add and remove titles.",
  read: async () => { const l = await readGroup(id); if (!l) throw new Error("This shared watchlist isn’t available any more."); return l; },
  act: (action, person) => groupAct(id, action, person), back: () => openGroup(id), refresh: () => refresh() });
function confirmEnd(l) {
  const [title, note, label, action, done] = l.mine ? ["Delete " + l.name + "?", "This deletes the list for everyone on it. It can’t be undone. Nobody’s own library or watchlist changes.", "Delete", "delete", "Deleted."]
    : ["Leave " + l.name + "?", "Titles you added stay on the list, without your name. You’ll need another invitation to come back.", "Leave", "leave", "You left the list."];
  popup(title, statNote(note) + '<div class="cloud-actions friend-confirm"><button type="button" class="btn danger" id="group-yes">' + label + '</button> <button type="button" class="btn" id="group-no">Cancel</button></div>');
  tool.querySelector("#group-no").onclick = () => openGroup(l.id);
  tool.querySelector("#group-yes").onclick = async (ev) => {
    if (!(await change(ev.target, () => groupAct(l.id, action)))) return;
    if (ev.target.isConnected) tool.close();
    toast(done);
    void refresh();
  };
}
export async function openGroup(id, name = "Shared watchlist") {
  popup(name, '<div id="group-view">' + statNote("Loading…") + "</div>");
  const box = tool.querySelector("#group-view");
  let l, shown = PAGE;
  const read = async () => {
    const next = await readGroup(id);
    if (!next) throw new Error("This shared watchlist isn’t available. You may have been removed, or it may have been deleted.");
    l = next;
  };
  try { await read(); } catch (e) { return failed(box, e, () => openGroup(id, name)); }
  if (!box.isConnected) return;
  tool.querySelector("#tools-title").textContent = l.name;
  box.innerHTML = '<div class="group-people">' + l.people.map((p) => '<button type="button" class="feed-who" data-group="person" data-id="' + esc(p.id) + '">' + avatar(p, "small") + "<b>" + esc(p.me ? "You" : p.name) + (p.role === "invited" ? " (invited)" : "") + "</b></button>").join("") + "</div>" +
    '<div class="person-acts top">' + (l.mine ? button("people", id, "Invite friends", "", " pri") + button("rename", id, "Rename") + button("end", id, "Delete") : button("end", id, "Leave")) + "</div>" +
    '<input type="text" inputmode="search" enterkeyhint="search" id="group-q" placeholder="Add a title" aria-label="Search for a title to add" autocomplete="off" maxlength="100"><div id="group-found" aria-live="polite"></div><div id="group-items"></div>';
  const q = box.querySelector("#group-q"), found = box.querySelector("#group-found"), items = box.querySelector("#group-items");
  const paint = () => {
    const library = raw(), seen = seenCheck(library), wanted = new Set(library.filter((e) => e.wl && e.tmdb).map(titleKey)), who = new Map(l.people.map((p) => [p.id, p.me ? "you" : p.name]));
    items.innerHTML = l.items.length ? '<p class="note" role="status">' + titles(l.items.length) + '</p><ul class="profile-logs">' + l.items.slice(0, shown).map((t) => titleRow(t, '<p class="note">Added' + (who.has(t.by) ? " by " + esc(who.get(t.by)) : "") + " · " + esc(fmtDate(okDate(t.added))) +
      (seen(t) ? " · You’ve watched this" : wanted.has(titleKey(t)) ? " · On your watchlist" : "") + '</p><div class="person-acts">' + button("drop", titleKey(t), "Remove", t.title) + "</div>")).join("") + "</ul>" +
      (l.items.length > shown ? '<button type="button" class="btn sm profile-more" data-group="more">Show more</button>' : "") : '<p class="hint">Nothing here yet. Search above to add the first title.</p>';
  };
  paint();

  let matches = [], timer = 0, turn = 0;
  const draw = (note = "") => {
    const on = new Set(l.items.map(titleKey));
    found.innerHTML = matches.map((t, i) => '<button type="button" class="tool-row custom-pick" data-group="add" data-id="' + i + '"' + (on.has(titleKey(t)) ? " disabled" : "") + ">" + (t.po ? '<img class="tiny" alt="" loading="lazy" src="https://image.tmdb.org/t/p/w92' + t.po + '">' : "") +
      "<span>" + esc(t.title) + "<small>" + (t.kind === "tv" ? "TV" : "Film") + (t.year ? " · " + t.year : "") + '</small></span><span class="custom-pick-action">' + (on.has(titleKey(t)) ? "Added" : "Add") + "</span></button>").join("") + (note ? '<p class="hint">' + esc(note) + "</p>" : "");
  };
  const search = async () => {
    const words = q.value.trim(), now = ++turn, keys = new Set();
    matches = [];
    if (words.length < 2) return draw();
    const add = (t) => { if (t.title && t.tmdb && !keys.has(titleKey(t)) && matches.length < 10) { keys.add(titleKey(t)); matches.push(t); } };
    raw().filter((e) => e.tmdb && e.title.toLowerCase().includes(words.toLowerCase())).slice(0, 40).map(normItem).forEach((t) => { if (matches.length < 5) add(t); });
    if (!canLookUp()) return draw(matches.length ? "" : "No matching titles in your library.");
    draw("Searching…");
    let note = "";
    try {
      const { results = [] } = await tmdb("/search/multi", { query: words, include_adult: "false" });
      if (now !== turn) return;
      results.filter((r) => !r.adult && ["movie", "tv"].includes(r.media_type)).forEach((r) => add(normItem({ title: r.title || r.name, kind: r.media_type === "tv" ? "tv" : "film", tmdb: r.id, po: r.poster_path, releaseDate: r.release_date || r.first_air_date })));
      if (!matches.length) note = "No matching titles.";
    } catch { if (now !== turn) return; note = "Couldn’t reach TMDB. Try again."; }
    if (box.isConnected) draw(note);
  };
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(search, 350); };
  q.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); clearTimeout(timer); void search(); } };

  box.onclick = async (ev) => {
    const open = ev.target.closest("[data-title]"), b = ev.target.closest("[data-group]"), action = b?.dataset.group;
    if (open) return void suggestionInfo(JSON.parse(open.dataset.title), { feedback: false });
    if (!b) return;
    if (action === "person") return void openPerson(b.dataset.id, l.people.find((p) => p.id === b.dataset.id).name);
    if (action === "people") return void openPeople(id);
    if (action === "end") return confirmEnd(l);
    if (action === "more") { shown += PAGE; return paint(); }
    if (action === "rename") return nameForm("Rename " + l.name, l.name, "Save", async (next, here) => { await saveGroup(id, next); toast("Renamed."); void refresh(); if (here()) void openGroup(id, next); });
    const adding = action === "add", title = adding ? matches[+b.dataset.id] : l.items.find((t) => titleKey(t) === b.dataset.id);
    if (!title || !(await change(b, () => groupItem(id, title, adding)))) return;
    toast(adding ? "Added " + title.title + "." : "Removed " + title.title + ".");
    void refresh();
    // Reading it again also picks up what others changed meanwhile.
    try { await read(); } catch (e) { return failed(box, e, () => openGroup(id, name)); }
    if (!box.isConnected) return;
    paint();
    if (adding) { draw(); q.focus({ preventScroll: true }); }
  };
}
// From a title's details.
export async function openAddToGroup(e) {
  popup("Add to a shared watchlist", '<div id="group-pick">' + statNote("Loading…") + "</div>");
  const box = tool.querySelector("#group-pick");
  let joined;
  try { ({ joined } = await readGroups(e.kind === "tv" ? "tv" : "film", e.tmdb)); }
  catch (err) { return failed(box, err, () => openAddToGroup(e)); }
  if (!box.isConnected) return;
  box.innerHTML = joined.map((l) => '<button type="button" class="tool-row custom-pick" data-id="' + esc(l.id) + '"' + (l.has ? " disabled" : "") + "><span>" + esc(l.name) + "<small>" + titles(l.count) + '</small></span><span class="custom-pick-action">' + (l.has ? "Added" : "Add") + "</span></button>").join("") +
    '<button type="button" class="btn sm profile-more" id="group-new">New shared watchlist</button>';
  box.onclick = async (ev) => {
    if (ev.target.closest("#group-new")) return newGroup(e);
    const b = ev.target.closest("[data-id]");
    if (!b || !(await change(b, () => groupItem(b.dataset.id, e, true)))) return;
    b.querySelector(".custom-pick-action").textContent = "Added";
    toast("Added " + e.title + " to “" + joined.find((l) => l.id === b.dataset.id).name + "”.");
  };
}
export function initGroups(reload) {
  refresh = reload;
  $("#friends").addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-group]"), action = b?.dataset.group, id = b?.dataset.id;
    if (action === "new") return newGroup();
    if (action === "open") return void openGroup(id, b.querySelector("b").textContent);
    if (action !== "join" && action !== "decline") return;
    if (!(await change(b, () => groupAct(id, action === "join" ? "join" : "leave")))) return void refresh();
    toast(action === "join" ? "You joined the list." : "Invitation declined.");
    void refresh();
    if (action === "join" && !tool.open) void openGroup(id);
  });
}
