// Group challenges. The account does the counting from each person's diary, so a new
// viewing counts once it has synced. Other people's titles never reach this page.
import { popup, tool } from "../components/dialog.js";
import { avatar, titleRow } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { GENRES } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, today } from "../core/format.js";
import { okDate } from "../core/validation.js";
import { suggestionInfo } from "../features/suggestion-details.js";
import { challengeAct, readChallenge, saveChallenge } from "../services/friends.js";
import { statNote } from "../stats/charts.js";
import { openPerson } from "./friends.js";
import { change, failed, openInvites } from "./shared-lists.js";

const PAGE = 60;
const button = (action, id, label, name = "", more = "") => '<button type="button" class="btn sm' + more + '" data-race="' + action + '" data-id="' + esc(id) + '"' + (name ? ' aria-label="' + esc(label + ": " + name) + '"' : "") + ">" + label + "</button>";
let refresh = () => {};

/* ---------- describing one ---------- */
const things = (c, n) => (c.genre ? esc(c.genre) + " " : "") + (c.media === "film" ? (n === 1 ? "film" : "films") : c.media === "tv" ? (n === 1 ? "show" : "shows") : n === 1 ? "title" : "titles");
export const rulesText = (c) => c.goal + " " + things(c, c.goal) + (c.together ? " together" : " each") + " · " + esc(fmtDate(okDate(c.first))) + " to " + esc(fmtDate(okDate(c.last)));
function timeLeft(c) {
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000), now = today();
  if (now < c.first) { const n = days(now, c.first); return "Starts " + (n === 1 ? "tomorrow" : "in " + n + " days"); }
  if (now > c.last) return "Finished";
  const n = days(now, c.last);
  return n ? n + (n === 1 ? " day left" : " days left") : "Last day";
}
const bar = (done, goal, label) => '<progress class="collection-progress" max="' + goal + '" value="' + Math.min(done, goal) + '" aria-label="' + esc(label) + '"></progress>';
const score = (c) => (c.together ? c.total : c.people.find((p) => p.me)?.done || 0);
const reached = (done, goal) => done + " of " + goal + (done >= goal ? " · done" : "");

/* ---------- on the Friends page ---------- */
export const raceInvitesHtml = (invited) => '<ul class="people">' + invited.map((c) => '<li class="person"><div class="person-main">' + avatar(c.person) + "<span><b>" + esc(c.name) + "</b><small>" + rulesText(c) + " · from " + esc(c.person.name) + '</small></span></div><div class="person-acts">' +
  button("join", c.id, "Join", c.name, " pri") + button("decline", c.id, "Decline", c.name) + "</div></li>").join("") + "</ul>";
export const racesHtml = (joined) => (joined.length ? '<ul class="people">' + joined.map((c) => '<li class="person"><button type="button" class="person-main" data-race="open" data-id="' + esc(c.id) + '"><span class="race-row"><b>' + esc(c.name) + "</b><small>" + rulesText(c) + "</small>" +
  bar(score(c), c.goal, "Progress") + "<small>" + (c.together ? "Together: " : "You: ") + reached(score(c), c.goal) + " · " + timeLeft(c) + "</small></span></button></li>").join("") + "</ul>"
  : '<p class="hint">Set a goal with friends, such as 10 horror films in October. It counts from each person’s diary.</p>') + '<button type="button" class="btn sm profile-more" data-race="new">New challenge</button>';

/* ---------- windows ---------- */
const field = (id, label, control) => '<div class="f"><label for="' + id + '">' + label + "</label>" + control + "</div>";
const select = (id, options) => '<select id="' + id + '">' + options.map(([v, t]) => '<option value="' + esc(v) + '">' + esc(t) + "</option>").join("") + "</select>";
function newRace() {
  const now = today(), [y, m] = now.split("-").map(Number), end = y + "-" + String(m).padStart(2, "0") + "-" + String(new Date(y, m, 0).getDate()).padStart(2, "0");
  // The same window keeps its ID, so trying again after a lost reply can't make two.
  const id = crypto.randomUUID();
  popup("New challenge", '<form id="race-form">' + field("race-name", "Name", '<input type="text" id="race-name" required maxlength="80" placeholder="e.g. October horror">') +
    '<div class="two">' + field("race-goal", "How many", '<input type="number" id="race-goal" required min="1" max="999" step="1" inputmode="numeric" value="10">') + field("race-who", "Counted", select("race-who", [["", "For each person"], ["1", "All together"]])) + "</div>" +
    '<div class="two">' + field("race-media", "What", select("race-media", [["film", "Films"], ["tv", "Shows"], ["", "Films and shows"]])) + field("race-genre", "Genre", select("race-genre", [["", "Any genre"], ...GENRES.map((g) => [g, g])])) + "</div>" +
    '<div class="two">' + field("race-first", "From", '<input type="date" id="race-first" required value="' + now.slice(0, 8) + '01">') + field("race-last", "To", '<input type="date" id="race-last" required value="' + end + '">') + "</div>" +
    '<p class="note">Only the name can be changed later, because friends join on these terms. A challenge can start up to a month ago and last up to a year.</p><p class="note err" id="race-error" role="alert"></p><div class="cloud-actions"><button type="submit" class="btn pri">Create</button></div></form>');
  const form = tool.querySelector("form"), get = (k) => tool.querySelector("#race-" + k), submit = form.querySelector("[type=submit]");
  get("name").focus();
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const name = get("name").value.trim();
    if (!name) return get("name").focus();
    submit.disabled = true;
    get("error").textContent = "";
    try {
      await saveChallenge(id, name, { goal: +get("goal").value, together: !!get("who").value, media: get("media").value || null, genre: get("genre").value || null, first: get("first").value, last: get("last").value });
      toast("Created “" + name + "”.");
      void refresh();
      if (form.isConnected) openPeople(id);
    } catch (e) { submit.disabled = false; if (form.isConnected) get("error").textContent = e.message; }
  };
}
const openPeople = (id) => openInvites({ title: (c) => "People in " + c.name, on: "Taking part", note: "People you invite see everyone taking part and how many titles each has counted.",
  read: async () => { const c = await readChallenge(id); if (!c) throw new Error("This challenge isn’t available any more."); return c; },
  act: (action, person) => challengeAct(id, action, person), back: () => openRace(id), refresh: () => refresh() });
function rename(c) {
  popup("Rename " + c.name, '<form id="race-form">' + field("race-name", "Name", '<input type="text" id="race-name" required maxlength="80" value="' + esc(c.name) + '">') + '<p class="note err" id="race-error" role="alert"></p><div class="cloud-actions"><button type="submit" class="btn pri">Save</button></div></form>');
  const form = tool.querySelector("form"), input = tool.querySelector("#race-name"), submit = form.querySelector("[type=submit]");
  input.focus();
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (!input.value.trim()) return input.focus();
    submit.disabled = true;
    try { await saveChallenge(c.id, input.value.trim()); toast("Renamed."); void refresh(); if (form.isConnected) void openRace(c.id); }
    catch (e) { submit.disabled = false; if (form.isConnected) tool.querySelector("#race-error").textContent = e.message; }
  };
}
function confirmEnd(c) {
  popup((c.mine ? "Delete " : "Leave ") + c.name + "?", statNote(c.mine ? "This deletes the challenge for everyone in it. It can’t be undone. Nobody’s diary changes." : "Your titles stop counting. You’ll need another invitation to come back.") +
    '<div class="cloud-actions friend-confirm"><button type="button" class="btn danger" id="race-yes">' + (c.mine ? "Delete" : "Leave") + '</button> <button type="button" class="btn" id="race-no">Cancel</button></div>');
  tool.querySelector("#race-no").onclick = () => openRace(c.id);
  tool.querySelector("#race-yes").onclick = async (ev) => {
    if (!(await change(ev.target, () => challengeAct(c.id, c.mine ? "delete" : "leave")))) return;
    if (ev.target.isConnected) tool.close();
    toast(c.mine ? "Deleted." : "You left the challenge.");
    void refresh();
  };
}
async function openRace(id, name = "Challenge") {
  popup(name, '<div id="race-view">' + statNote("Loading…") + "</div>");
  const box = tool.querySelector("#race-view");
  let c, shown = PAGE;
  try { c = await readChallenge(id); if (!c) throw new Error("This challenge isn’t available. You may have been removed, or it may have been deleted."); }
  catch (e) { return failed(box, e, () => openRace(id, name)); }
  if (!box.isConnected) return;
  tool.querySelector("#tools-title").textContent = c.name;
  const joined = c.people.filter((p) => p.role !== "invited"), waiting = c.people.filter((p) => p.role === "invited");
  const row = (p) => '<li><div class="race-who"><button type="button" class="feed-who" data-race="person" data-id="' + esc(p.id) + '">' + avatar(p, "small") + "<b>" + esc(p.me ? "You" : p.name) + "</b></button><small>" + (c.together ? p.done : reached(p.done, c.goal)) + "</small></div>" +
    bar(p.done, c.goal, (p.me ? "Your" : p.name + "’s") + " progress") + "</li>";
  const titles = () => (c.titles.length ? '<ul class="profile-logs">' + c.titles.slice(0, shown).map((t) => titleRow(t, '<p class="note">' + esc(fmtDate(okDate(t.watched))) + "</p>")).join("") + "</ul>" + (c.titles.length > shown ? '<button type="button" class="btn sm profile-more" data-race="more">Show more</button>' : "") : '<p class="hint">Nothing yet.</p>');
  box.innerHTML = '<p class="note">' + rulesText(c) + " · " + timeLeft(c) + '</p><div class="person-acts top">' + (c.mine ? button("people", id, "Invite friends", "", " pri") + button("rename", id, "Rename") + button("end", id, "Delete") : button("end", id, "Leave")) + "</div>" +
    (c.together ? '<div class="race-total"><b>' + reached(c.total, c.goal) + "</b>" + bar(c.total, c.goal, "Shared progress") + "</div>" : "") +
    '<ul class="race-people">' + joined.map(row).join("") + "</ul>" + (waiting.length ? '<p class="note">Invited: ' + esc(waiting.map((p) => p.name).join(", ")) + "</p>" : "") +
    '<h3>Your titles that count · ' + c.titles.length + '</h3><p class="note">Only you see this list. ' + (c.media === "film" ? "A film counts" : c.media === "tv" ? "A show counts" : "A title counts") + " once, by the date you watched it" + (c.media === "film" ? "" : ", and shows count when they’re finished") +
    ". Private viewings don’t count, or any from before the date you share from." + (c.genre ? " The genre is the one saved with your entry." : "") + '</p><div id="race-titles">' + titles() + "</div>";
  box.onclick = (ev) => {
    const open = ev.target.closest("[data-title]"), b = ev.target.closest("[data-race]"), action = b?.dataset.race;
    if (open) return void suggestionInfo(JSON.parse(open.dataset.title), { feedback: false });
    if (action === "person") return void openPerson(b.dataset.id, c.people.find((p) => p.id === b.dataset.id).name);
    if (action === "people") return void openPeople(id);
    if (action === "rename") return rename(c);
    if (action === "end") return confirmEnd(c);
    if (action === "more") { shown += PAGE; box.querySelector("#race-titles").innerHTML = titles(); }
  };
}
export function initChallenges(reload) {
  refresh = reload;
  $("#friends").addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-race]"), action = b?.dataset.race, id = b?.dataset.id;
    if (action === "new") return newRace();
    if (action === "open") return void openRace(id, b.querySelector("b").textContent);
    if (action !== "join" && action !== "decline") return;
    if (!(await change(b, () => challengeAct(id, action === "join" ? "join" : "leave")))) return void refresh();
    toast(action === "join" ? "You joined the challenge." : "Invitation declined.");
    void refresh();
    if (action === "join" && !tool.open) void openRace(id);
  });
}
