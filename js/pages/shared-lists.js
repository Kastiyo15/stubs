// Watchlists that several friends edit. They live in the account, not in anyone's
// library, so each page reads them afresh and nothing is kept in the browser.
import { popup, tool } from "../components/dialog.js";
import { failed as pageFailed, hero, moreMenu, settle, startPage, waitCard } from "../components/page-hero.js";
import { avatar, covers, posterItems } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { raw } from "../core/library.js";
import { goFriends } from "../core/navigation.js";
import { seenCheck } from "../core/title-identity.js";
import { initPicker, pickKey as titleKey, pickerHtml } from "../features/title-picker.js";
import { groupAct, groupItem, readGroup, readGroups, readPeople, saveGroup } from "../services/friends.js";
import { statNote } from "../stats/charts.js";

const PAGE = 60;
const titles = (n) => n + (n === 1 ? " title" : " titles");
const button = (action, id, label, name = "", more = "") => '<button type="button" class="btn sm' + more + '" data-group="' + action + '" data-id="' + esc(id) + '"' + (name ? ' aria-label="' + esc(label + ": " + name) + '"' : "") + ">" + label + "</button>";
// Tells the Friends page to read everything again.
let refresh = () => {};
// Reads the list on screen again, after a change made in a window over it.
let reread = () => {};
const changed = () => { void refresh(); void reread(); };

/* ---------- on the Friends page ---------- */
export const inviteCard = (l) => waitCard({ label: "Shared watchlist", face: avatar(l.person), title: "<b>" + esc(l.name) + "</b>", sub: esc(l.person.name) + " invited you",
  note: "Everyone on it will see your name, photo and the titles you add.", acts: button("join", l.id, "Join", l.name, " pri") + button("decline", l.id, "Decline", l.name) });
export function groupsHtml(joined, look = "") {
  const others = (l) => l.people.filter((p) => !p.me && p.role !== "invited").map((p) => p.name);
  // Without posters yet, the people on it stand in for them.
  const art = (l) => (l.covers?.length ? covers(l.covers) : '<span class="faces-small">' + l.people.filter((p) => p.role !== "invited").slice(0, 3).map((p) => avatar(p)).join("") + "</span>");
  return joined.length ? '<ul class="list-cards' + look + '">' + joined.map((l) => '<li><button type="button" class="list-card" data-group="open" data-id="' + esc(l.id) + '">' + art(l) + "<span><b>" + esc(l.name) + "</b><small>" + titles(l.count) + " · " +
    (others(l).length ? "with " + esc(others(l).slice(0, 3).join(", ")) + (others(l).length > 3 ? " and " + (others(l).length - 3) + " more" : "") : "only you so far") + "</small></span></button></li>").join("") + "</ul>"
    : '<p class="hint">Keep a list with friends of what to watch together. Everyone on it can add and remove titles.</p>';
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
    if (!here()) return;
    openGroup(made);
    void openPeople(made);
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
  box.innerHTML = (friends.length ? '<ul class="people">' + friends.map(row).join("") + "</ul>" : statNote("Add a friend first, then invite them here.")) + '<p class="note">' + opts.note + '</p><div class="cloud-actions"><button type="button" class="btn" data-group="done">Done</button></div>';
  box.onclick = async (ev) => {
    const b = ev.target.closest("[data-group]");
    if (!b) return;
    if (b.dataset.group === "done") return tool.close();
    if (!(await change(b, () => opts.act(b.dataset.group, b.dataset.id)))) return;
    void opts.refresh();
    if (box.isConnected) void openInvites(opts);
  };
}
const openPeople = (id) => openInvites({ title: (l) => "People on " + l.name, on: "On the list", note: "People you invite can see the list and everyone on it once they join. They can add and remove titles.",
  read: async () => { const l = await readGroup(id); if (!l) throw new Error("This shared watchlist isn’t available any more."); return l; },
  act: (action, person) => groupAct(id, action, person), refresh: changed });
function confirmEnd(l) {
  const [title, note, label, action, done] = l.mine ? ["Delete " + l.name + "?", "This deletes the list for everyone on it. It can’t be undone. Nobody’s own library or watchlist changes.", "Delete", "delete", "Deleted."]
    : ["Leave " + l.name + "?", "Titles you added stay on the list, without your name. You’ll need another invitation to come back.", "Leave", "leave", "You left the list."];
  popup(title, statNote(note) + '<div class="cloud-actions friend-confirm"><button type="button" class="btn danger" id="group-yes">' + label + '</button> <button type="button" class="btn" id="group-no">Cancel</button></div>');
  tool.querySelector("#group-no").onclick = () => tool.close();
  tool.querySelector("#group-yes").onclick = async (ev) => {
    if (!(await change(ev.target, () => groupAct(l.id, action)))) return;
    if (ev.target.isConnected) { tool.close(); goFriends(); }
    toast(done);
    void refresh();
  };
}
export const openGroup = (id) => goFriends({ kind: "group", id });
const HOME = ["#/friends", "Friends"];
export async function showGroup(id, name = "Shared watchlist") {
  const box = startPage("group-view", name, HOME), fail = (e) => pageFailed(box, e.message, () => showGroup(id, name), hero({ back: HOME, title: name }));
  let l, shown = PAGE, view = "all", order = "new";
  const read = async () => {
    const next = await readGroup(id);
    if (!next) throw new Error("This shared watchlist isn’t available. You may have been removed, or it may have been deleted.");
    l = next;
  };
  try { await read(); } catch (e) { return fail(e); }
  if (!box.isConnected) return;
  box.innerHTML = '<div id="group-head"></div><div id="group-add" class="panel" hidden>' + pickerHtml("group", "Search for a title to add") + '</div><div id="group-items"></div>';
  const adder = box.querySelector("#group-add"), items = box.querySelector("#group-items");
  const joined = () => l.people.filter((p) => p.role !== "invited"), invited = () => l.people.filter((p) => p.role === "invited");
  const heading = () => {
    name = l.name;
    const names = joined().map((p) => (p.me ? "You" : p.name)).sort((a, b) => (b === "You") - (a === "You"));
    box.querySelector("#group-head").innerHTML = hero({ back: HOME, title: l.name, sub: '<span class="hero-people">' + joined().map((p) => (p.me ? '<span class="face-link">' + avatar(p) + "</span>" : '<button type="button" class="face-link" data-friend="open" data-person="' + esc(p.id) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '">' + avatar(p) + "</button>")).join("") + "</span> " +
      esc(names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : "Only you so far") + " · " + titles(l.items.length) + (invited().length ? '<br><small>Invited: ' + esc(invited().map((p) => p.name).join(", ")) + "</small>" : ""),
      acts: button("adding", id, "+ Add a title", "", " pri") + (l.mine ? button("people", id, "Invite") : "") + moreMenu("More about this list", l.mine ? button("rename", id, "Rename") + button("end", id, "Delete list") : button("end", id, "Leave list")) });
  };
  const paint = () => {
    const library = raw(), seen = seenCheck(library), wanted = new Set(library.filter((e) => e.wl && e.tmdb).map(titleKey)), who = new Map(l.people.map((p) => [p.id, p]));
    const rows = l.items.filter((t) => (view === "unseen" ? !seen(t) : view === "mine" ? who.get(t.by)?.me : true));
    if (order === "name") rows.sort((a, b) => a.title.localeCompare(b.title));
    const under = (t) => {
      const p = who.get(t.by), note = seen(t) ? "You’ve watched this" : wanted.has(titleKey(t)) ? "On your watchlist" : "";
      return (p ? '<p class="poster-note by">' + avatar(p, "small") + "<small>Added by " + esc(p.me ? "you" : p.name) + "</small></p>" : "") + (note ? '<p class="poster-note"><small>' + note + "</small></p>" : "") +
        moreMenu("More about " + t.title, button("drop", titleKey(t), "Remove", t.title), "poster-menu");
    };
    const chip = (key, label) => '<button type="button" class="chip" data-group="view" data-id="' + key + '" aria-pressed="' + (view === key) + '">' + label + "</button>";
    items.innerHTML = !l.items.length ? '<div class="empty"><h2>Nothing here yet</h2><p>Add the first title and everyone on the list will see it.</p></div>'
      : '<div class="list-tools"><div class="frow" role="group" aria-label="Show">' + chip("all", "All") + chip("unseen", "I haven’t watched") + chip("mine", "Added by me") + '</div><select id="group-order" aria-label="Order"><option value="new">Newest first</option><option value="name"' + (order === "name" ? " selected" : "") + ">A to Z</option></select></div>" +
        (rows.length ? '<ul class="profile-posters wide">' + posterItems(rows.slice(0, shown), true, under) + "</ul>" : '<p class="hint">No titles match.</p>') + (rows.length > shown ? '<button type="button" class="btn sm profile-more" data-group="more">Show more</button>' : "");
  };
  heading();
  paint();
  settle(box);
  if (!l.items.length) adder.hidden = false;

  // Reading it again also picks up what others changed meanwhile.
  const again = async () => {
    try { await read(); } catch (e) { return fail(e); }
    if (!box.isConnected) return;
    heading();
    paint();
    redraw();
  };
  reread = () => (box.isConnected ? again() : undefined);
  const put = async (b, title, adding) => {
    if (!title || !(await change(b, () => groupItem(id, title, adding)))) return;
    toast(adding ? "Added " + title.title + "." : "Removed " + title.title + ".");
    void refresh();
    await again();
    if (adding && box.isConnected) box.querySelector("#group-q").focus({ preventScroll: true });
  };
  const redraw = initPicker(box, "group", { action: "Add", done: "Added", taken: (t) => l.items.some((x) => titleKey(x) === titleKey(t)), pick: (t, b) => put(b, t, true) });
  box.onchange = (ev) => { if (ev.target.id === "group-order") { order = ev.target.value; paint(); box.querySelector("#group-order").focus(); } };
  box.onclick = (ev) => {
    const b = ev.target.closest("[data-group]"), action = b?.dataset.group;
    if (action === "adding") { adder.hidden = !adder.hidden; if (!adder.hidden) box.querySelector("#group-q").focus(); return; }
    if (action === "people") return void openPeople(id);
    if (action === "end") return confirmEnd(l);
    if (action === "more") { shown += PAGE; return paint(); }
    if (action === "view") { view = b.dataset.id; shown = PAGE; paint(); return box.querySelector('[data-group="view"][data-id="' + view + '"]').focus({ preventScroll: true }); }
    if (action === "rename") return nameForm("Rename " + l.name, l.name, "Save", async (next, here) => { await saveGroup(id, next); toast("Renamed."); changed(); if (here()) tool.close(); });
    if (action === "drop") return void put(b, l.items.find((t) => titleKey(t) === b.dataset.id), false);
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
    if (action === "open") return openGroup(id);
    if (action !== "join" && action !== "decline") return;
    if (!(await change(b, () => groupAct(id, action === "join" ? "join" : "leave")))) return void refresh();
    toast(action === "join" ? "You joined the list." : "Invitation declined.");
    void refresh();
    if (action === "join" && !tool.open) openGroup(id);
  });
}
