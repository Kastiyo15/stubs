// Group challenges. The account does the counting from each person's diary, so a new
// viewing counts once it has synced. Other people's titles never reach this page.
import { confirmPanel } from "../components/confirm-panel.js";
import { CANCEL, popup, tool } from "../components/dialog.js";
import { actionButton, block, failed, hero, moreMenu, section, settle, startPage, waitCard } from "../components/page-hero.js";
import { avatar, posterRow } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { GENRES } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, plural, today } from "../core/format.js";
import { goFriends } from "../core/navigation.js";
import { personHash } from "../core/routes.js";
import { okDate } from "../core/validation.js";
import { challengeAct, readChallenge, saveChallenge } from "../services/friends.js";
import { change, nameForm, openInvites } from "./shared-lists.js";

const PAGE = 60;
const button = actionButton("race");
let refresh = () => {};
// Reads the challenge on screen again, after a change made in a window over it.
let reread = () => {};
const changed = () => { void refresh(); void reread(); };

/* ---------- describing one ---------- */
const things = (c, n) => (c.genre ? esc(c.genre) + " " : "") + (c.media === "film" ? (n === 1 ? "film" : "films") : c.media === "tv" ? (n === 1 ? "show" : "shows") : n === 1 ? "title" : "titles");
export const rulesText = (c) => c.goal + " " + things(c, c.goal) + (c.together ? " together" : " each") + " · " + esc(fmtDate(okDate(c.first))) + " to " + esc(fmtDate(okDate(c.last)));
function timeLeft(c) {
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000), now = today();
  if (now < c.first) { const n = days(now, c.first); return "Starts " + (n === 1 ? "tomorrow" : "in " + n + " days"); }
  if (now > c.last) return "Finished";
  const n = days(now, c.last);
  return n ? plural(n, "day left", "days left") : "Last day";
}
const bar = (done, goal, label) => '<progress class="collection-progress" max="' + goal + '" value="' + Math.min(done, goal) + '" aria-label="' + esc(label) + '"></progress>';
const reached = (done, goal) => done + " of " + goal + (done >= goal ? " · done" : "");

/* ---------- on the Friends page ---------- */
export const raceInviteCard = (c) => waitCard({ label: "<b>" + esc(c.person.name) + "</b> invited you to a challenge", face: avatar(c.person, "line"), title: "<b>" + esc(c.name) + "</b>", sub: rulesText(c),
  note: "Everyone in it sees your name, photo and how many of your titles count, even if you don’t share activity. Never which titles.", acts: button("join", c.id, "Join", c.name, " pri") + button("decline", c.id, "Decline", c.name) });
const byScore = (people) => people.filter((p) => p.role !== "invited").sort((a, b) => b.done - a.done);
export const racesHtml = (joined) => (joined.length ? '<ul class="race-cards">' + joined.map((c) => '<li><button type="button" class="race-card" data-race="open" data-id="' + esc(c.id) + '"><span class="race-top"><b>' + esc(c.name) + "</b><small>" + timeLeft(c) + '</small></span><small>' + rulesText(c) + "</small>" +
  (c.together ? '<span class="race-line">' + bar(c.total, c.goal, "Shared progress") + "<small>" + reached(c.total, c.goal) + "</small></span>"
    : byScore(c.people).slice(0, 3).map((p) => '<span class="race-line">' + avatar(p, "small") + bar(p.done, c.goal, (p.me ? "Your" : p.name + "’s") + " progress") + "<small>" + reached(p.done, c.goal) + "</small></span>").join("")) + "</button></li>").join("") + "</ul>"
  : '<p class="hint">Set a goal with friends, such as 10 horror films in October. It counts from each person’s diary.</p>');

// The ones still to start or under way, and a part for the rest.
const over = (c) => c.last < today();
export const current = (joined) => joined.filter((c) => !over(c));
export const finishedHtml = (joined) => { const done = joined.filter(over); return done.length ? section("races", "Finished", racesHtml(done)) : ""; };

/* ---------- windows ---------- */
const field = (id, label, control) => '<div class="f"><label for="' + id + '">' + label + "</label>" + control + "</div>";
const select = (id, options) => '<select id="' + id + '">' + options.map(([v, t]) => '<option value="' + esc(v) + '">' + esc(t) + "</option>").join("") + "</select>";
// friend: { id, name } of someone to invite as soon as it is made.
function newRace(friend = null) {
  const now = today(), [y, m] = now.split("-").map(Number), end = y + "-" + String(m).padStart(2, "0") + "-" + String(new Date(y, m, 0).getDate()).padStart(2, "0");
  // The same window keeps its ID, so trying again after a lost reply can't make two.
  const id = crypto.randomUUID();
  popup(friend ? "New challenge with " + friend.name : "New challenge", '<form id="race-form">' + field("race-name", "Name", '<input type="text" id="race-name" required maxlength="80" placeholder="e.g. October horror">') +
    '<div class="two">' + field("race-goal", "How many", '<input type="number" id="race-goal" required min="1" max="999" step="1" inputmode="numeric" value="10">') + field("race-who", "Counted", select("race-who", [["", "For each person"], ["1", "All together"]])) + "</div>" +
    '<div class="two">' + field("race-media", "What", select("race-media", [["film", "Films"], ["tv", "Shows"], ["", "Films and shows"]])) + field("race-genre", "Genre", select("race-genre", [["", "Any genre"], ...GENRES.map((g) => [g, g])])) + "</div>" +
    '<div class="two">' + field("race-first", "From", '<input type="date" id="race-first" required value="' + now.slice(0, 8) + '01">') + field("race-last", "To", '<input type="date" id="race-last" required value="' + end + '">') + "</div>" +
    '<p class="note">Only the name can be changed later, because friends join on these terms. A challenge can start up to a month ago and last up to a year.</p>' + (friend ? '<p class="note">' + esc(friend.name) + " gets an invitation, and is in once they join.</p>" : "") + '<p class="note err" id="race-error" role="alert"></p><div class="act-row">' + CANCEL + '<button type="submit" class="btn pri">Create</button></div></form>');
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
      if (!friend) {
        toast("Created “" + name + "”.");
        void refresh();
        if (form.isConnected) { openRace(id); void openPeople(id); }
        return;
      }
      // It exists now, so a failed invitation is put right from the list of people.
      let invited = true;
      try { await challengeAct(id, "invite", friend.id); } catch { invited = false; }
      toast(invited ? "Created “" + name + "” and invited " + friend.name + "." : "Created “" + name + "”, but " + friend.name + " couldn’t be invited. Try again here.");
      void refresh();
      if (!form.isConnected) return;
      if (invited) tool.close(); else void openPeople(id);
    } catch (e) { submit.disabled = false; if (form.isConnected) get("error").textContent = e.message; }
  };
}
const openPeople = (id) => openInvites({ title: (c) => "People in " + c.name, on: "Taking part", note: "People you invite see everyone taking part and how many titles each has counted.",
  read: async () => { const c = await readChallenge(id); if (!c) throw new Error("This challenge isn’t available any more."); return c; },
  act: (action, person) => challengeAct(id, action, person), refresh: changed });
const rename = (c) => nameForm("Rename " + c.name, c.name, "Save", async (name, open) => { await saveChallenge(c.id, name); toast("Renamed."); changed(); if (open()) tool.close(); });
function confirmEnd(c) {
  const [title, note, label, action, done] = c.mine ? ["Delete " + c.name + "?", "This deletes the challenge for everyone in it. It can’t be undone. Nobody’s diary changes.", "Delete", "delete", "Deleted."]
    : ["Leave " + c.name + "?", "Your titles stop counting. You’ll need another invitation to come back.", "Leave", "leave", "You left the challenge."];
  confirmPanel(title, note, label, async (open) => {
    if (!(await change(null, () => challengeAct(c.id, action)))) return false;
    if (open()) { tool.close(); goFriends(); }
    toast(done);
    void refresh();
    return true;
  });
}
const openRace = (id) => goFriends({ kind: "race", id });
// The tab on a friend's profile: what the two of you are both in, and a way to start one.
export function racesWith({ id, name, first }, races, note = "") {
  const ours = races.joined.filter((c) => c.people.some((p) => p.id === id)), asked = races.invited.filter((c) => c.person.id === id);
  const waiting = ours.filter((c) => c.people.some((p) => p.id === id && p.role === "invited")).map((c) => c.name), on = current(ours);
  const start = '<button type="button" class="btn sm pri" data-race="new" data-person="' + esc(id) + '" data-name="' + esc(name) + '">New challenge with ' + esc(first) + "</button>";
  return { count: on.length, html: '<div class="fr-tab" data-from="' + esc(id) + '" data-name="' + esc(name) + '">' + (asked.length ? section("waiting", "Waiting for you", '<ul class="wait-cards">' + asked.map(raceInviteCard).join("") + "</ul>") : "") +
    section("races", "You and " + esc(first), (note ? '<p class="hint">' + esc(note) + "</p>" : on.length ? racesHtml(on) : '<p class="hint">' + (ours.length ? "Nothing on at the moment." : "No challenges together yet.") + " Set a goal, such as 10 horror films in October, and it counts from both your diaries.</p>") +
      (waiting.length ? '<p class="note">' + esc(first) + " hasn’t joined " + esc(waiting.join(", ")) + " yet.</p>" : ""), start) + finishedHtml(ours) + "</div>" };
}
// Where the page of a challenge goes back to: the friend it was opened from, or Friends.
let cameFrom = null;
const HOME = ["#/friends", "Friends"];
export async function showRace(id, name = "Challenge") {
  const home = cameFrom?.race === id ? cameFrom.back : HOME, box = startPage("race-view", name, home);
  let c, shown = PAGE;
  const read = async () => {
    try { c = await readChallenge(id); if (!c) throw new Error("This challenge isn’t available. You may have been removed, or it may have been deleted."); }
    catch (e) { failed(box, e.message, () => showRace(id, name), hero({ back: home, title: name })); return false; }
    return box.isConnected;
  };
  const row = (p, i) => '<li class="panel">' + (c.together ? "" : '<span class="race-place">' + (i + 1) + "</span>") + avatar(p) + '<div class="race-line-main"><div class="race-who">' + (p.me ? "<b>You</b>" : '<button type="button" class="feed-who" data-friend="open" data-person="' + esc(p.id) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '"><b>' + esc(p.name) + "</b></button>") + "<small>" + (c.together ? p.done : reached(p.done, c.goal)) + "</small></div>" +
    bar(p.done, c.goal, (p.me ? "Your" : p.name + "’s") + " progress") + "</div></li>";
  const watched = (t) => '<p class="poster-note"><small>' + esc(fmtDate(okDate(t.watched))) + "</small></p>";
  const paint = () => {
    name = c.name;
    const waiting = c.people.filter((p) => p.role === "invited"), n = c.titles.length;
    box.innerHTML = hero({ back: home, title: c.name, sub: rulesText(c) + " · " + timeLeft(c), acts: (c.mine ? button("people", id, "Invite friends", "", " pri") : "") + moreMenu("More about this challenge", c.mine ? button("rename", id, "Rename") + button("end", id, "Delete challenge") : button("end", id, "Leave challenge")) }) +
      '<div class="race-cols">' + block(c.together ? "Together" : "Standings", (c.together ? '<div class="race-total panel"><b>' + reached(c.total, c.goal) + "</b>" + bar(c.total, c.goal, "Shared progress") + "</div>" : "") +
        '<ol class="race-people">' + byScore(c.people).map(row).join("") + "</ol>" + (waiting.length ? '<p class="note">Invited: ' + esc(waiting.map((p) => p.name).join(", ")) + "</p>" : "")) +
      block("Your titles that count · " + n, '<p class="note">Only you see these. Friends just see the number.</p>' + (n ? posterRow(c.titles.slice(0, shown), true, watched, " wide") + (n > shown ? '<button type="button" class="btn sm profile-more" data-race="more">Show more</button>' : "") : '<p class="hint">Nothing yet.</p>') +
        '<details class="cloud-advanced"><summary>What counts</summary><p class="note">' + (c.media === "film" ? "A film counts" : c.media === "tv" ? "A show counts" : "A title counts") + " once, by the date you watched it" + (c.media === "film" ? "" : ", and shows count when they’re finished") +
        ". Viewings hidden from friends don’t count, or any from before the date you share from." + (c.genre ? " The genre is the one saved with your entry." : "") + "</p></details>") + "</div>";
  };
  if (!(await read())) return;
  paint();
  settle(box);
  reread = async () => { if (box.isConnected && await read()) paint(); };
  box.onclick = (ev) => {
    const action = ev.target.closest("[data-race]")?.dataset.race;
    if (action === "people") return void openPeople(id);
    if (action === "rename") return rename(c);
    if (action === "end") return confirmEnd(c);
    if (action === "more") { shown += PAGE; paint(); }
  };
}
export function initChallenges(reload) {
  refresh = reload;
  $("#friends").addEventListener("click", async (ev) => {
    const b = ev.target.closest("[data-race]"), action = b?.dataset.race, id = b?.dataset.id;
    if (action === "new") return newRace(b.dataset.person ? { id: b.dataset.person, name: b.dataset.name } : null);
    const from = b?.closest("[data-from]")?.dataset;
    if (from && id) cameFrom = { race: id, back: [personHash(from.from), from.name] }; else if (action === "open") cameFrom = null;
    if (action === "open") return openRace(id);
    if (action !== "join" && action !== "decline") return;
    if (!(await change(b, () => challengeAct(id, action === "join" ? "join" : "leave")))) return void refresh();
    toast(action === "join" ? "You joined the challenge." : "Invitation declined.");
    void refresh();
    if (action === "join" && !tool.open) openRace(id);
  });
}
