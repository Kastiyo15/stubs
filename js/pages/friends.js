// Finding people, answering requests and opening a friend's profile. What anyone
// can see is decided by the database; this page only shows what it is given.
import { popup, tool } from "../components/dialog.js";
import { compareView } from "../components/compare-view.js";
import { activityRow, avatar, listBody, posterItems, profileView, titleRow } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, uid } from "../core/format.js";
import { render } from "../core/navigation.js";
import { raw } from "../core/library.js";
import { candidateFromItem } from "../core/title-candidates.js";
import { seenCheck } from "../core/title-identity.js";
import { ui } from "../core/state.js";
import { normList } from "../core/lists.js";
import { okDate } from "../core/validation.js";
import { suggestionInfo } from "../features/suggestion-details.js";
import { forgetMarks, initReviewTalk, newsHtml, onReviewSeen, openThread, reviewActs, showMarks } from "../features/review-talk.js";
import { forgetTitleFriends } from "../features/title-friends.js";
import { cloudState } from "../services/cloud-account.js";
import { addWl } from "../features/metadata.js";
import { saveList } from "../services/writes.js";
import { actOnReview, answerRecommendation, comparePeople, connectWith, findPeople, forgetPeople, morePerson, readChallenges, readFeed, readGroups, readPeople, readRecommendations, readReviewNews, requestCount, viewPerson } from "../services/friends.js";
import { initChallenges, raceInvitesHtml, racesHtml } from "./challenges.js";
import { groupsHtml, initGroups, invitesHtml } from "./shared-lists.js";
import { statNote } from "../stats/charts.js";

// people: undefined until read, null when this account has no profile.
let people, owner = "", problem = "", reading = false, painted = "", waiting = 0, changes = 0;
// feed: undefined until read. `shown` grows as more is asked for.
let feed, feedEnd = false, feedNote = "", shown = 6;
const NOT_THERE = "This isn’t available. The link may be wrong, or it isn’t shared with you.";
// recs: titles friends have sent that haven't been answered.
let recs = [], recNote = "", recShown = 4;
// groups: shared watchlists. groupNote is why they couldn't be read.
const noGroups = { joined: [], invited: [] };
let groups = noGroups, groupNote = "";
// races: group challenges, in the same shape.
let races = noGroups, raceNote = "";
// news: the reader's own reviews with likes or comments they haven't seen.
let news = [], newsNote = "";
let words = "", found = null, searchNote = "", searchTurn = 0, searchTimer = 0;
const button = (action, id, label, name, more = "") => '<button type="button" class="btn sm' + more + '" data-friend="' + action + '" data-person="' + esc(id) + '" aria-label="' + esc(label + (name ? ": " + name : "")) + '">' + label + "</button>";
const empty = (title, note, control) => '<div class="empty"><h2>' + title + "</h2><p>" + note + "</p>" + control + "</div>";

const CHOICES = {
  friends: () => "", none: (p) => button("ask", p.id, "Add friend", p.name, " pri"), sent: (p) => button("cancel", p.id, "Cancel request", p.name),
  received: (p) => button("accept", p.id, "Accept", p.name, " pri") + button("decline", p.id, "Decline", p.name),
};
const card = (p, connection, note = "") => '<li class="person"><button type="button" class="person-main" data-friend="open" data-person="' + esc(p.id) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '">' + avatar(p) +
  "<span><b>" + esc(p.name) + "</b><small>@" + esc(p.username) + (note ? " · " + note : "") + "</small></span></button>" +
  '<div class="person-acts">' + (CHOICES[connection]?.(p) || "") + "</div></li>";
const list = (rows, connection, note) => '<ul class="people">' + rows.map((p) => card(p, connection || p.connection, note?.(p))).join("") + "</ul>";
const panel = (id, title, body) => '<section class="panel setsec" aria-labelledby="' + id + '"><h2 id="' + id + '">' + title + "</h2>" + body + "</section>";

const connectionOf = (id) => ["friends", "received", "sent"].find((k) => people?.[k].some((p) => p.id === id)) || "none";
function resultsHtml() {
  if (searchNote) return '<p class="hint">' + esc(searchNote) + "</p>";
  if (!found) return "";
  if (!found.length) return '<p class="hint">Nobody found. They need a profile, and to allow being found by searching.</p>';
  return list(found.map((p) => ({ ...p, connection: connectionOf(p.id) })), "", (p) => (p.connection === "friends" ? "Friend" : p.connection === "received" ? "Asked to be friends" : ""));
}
function recsHtml() {
  if (!recs.length) return recNote ? panel("fr-rec", "Recommended to you", '<p class="hint">' + esc(recNote) + "</p>") : "";
  const library = raw(), seen = seenCheck(library), wanted = new Set(library.filter((e) => e.wl && e.tmdb).map((e) => e.kind + "#" + e.tmdb));
  return panel("fr-rec", "Recommended to you · " + recs.length, '<ul class="profile-logs">' + recs.slice(0, recShown).map((r) => {
    const have = wanted.has(r.kind + "#" + r.tmdb) ? "On your watchlist" : seen(r) ? "You’ve watched this" : "";
    return titleRow(r, (r.note ? '<p class="rec-note">“' + esc(r.note) + "”</p>" : "") + '<p class="note">' + esc(fmtDate(okDate(r.sent))) + (have ? " · " + have : "") + "</p>" +
      '<div class="person-acts">' + (have ? "" : button("rec-add", r.id, "+ Watchlist", r.title, " pri")) + button("rec-dismiss", r.id, "Dismiss", r.title) + "</div>", true, named(r.person));
  }).join("") + "</ul>" + (recs.length > recShown ? '<button type="button" class="btn sm profile-more" data-friend="rec-more">Show more</button>' : ""));
}
function html() {
  const s = cloudState();
  if (!s.supported || !s.config) return empty("Friends need an account", "Accounts aren’t available in this copy of Stubs. Your diary works without one.", "");
  if (!s.signedIn && link) return empty("Sign in to open this link", "Profiles and lists are only shown to people with a Stubs account. This page opens it once you’re in.", '<button type="button" class="btn pri" data-act="welcome-signin">Sign in</button>');
  if (!s.signedIn) return empty("See what friends are watching", "Sign in to your account to find friends.", '<button type="button" class="btn pri" data-act="welcome-signin">Sign in</button>');
  if (people === undefined && !s.live) return '<p class="hint" role="status">Connecting to your account. Friends need an internet connection.</p>';
  if (problem) return empty("Friends couldn’t be loaded", esc(problem), '<button type="button" class="btn pri" data-friend="retry">Try again</button>');
  if (people === undefined) return '<p class="hint" role="status">Loading your friends…</p>';
  if (!people) return empty("Create a profile first", "Friends need a name to find and recognise you by. You choose what they can see.", '<button type="button" class="btn pri" id="friends-profile" data-friend="profile">Go to Profile</button>');
  const { friends, received, sent, blocked } = people;
  return '<div class="setpage">' + (received.length ? panel("fr-in", "Friend requests", list(received, "received") + '<p class="note">Accepting lets each of you see what the other shares with friends.</p>') : "") +
    (groups.invited.length ? panel("fr-inv", "Shared watchlist invitations", invitesHtml(groups.invited) + '<p class="note">Everyone on the list will see your name, username and photo, and which titles you add.</p>') : "") +
    (races.invited.length ? panel("fr-dare", "Challenge invitations", raceInvitesHtml(races.invited) + '<p class="note">If you join, everyone in it sees your name, username, photo and how many titles in your diary count, even if your profile doesn’t share activity. They never see which titles through the challenge.</p>') : "") +
    (news.length ? panel("fr-news", "New on your reviews · " + news.length, newsHtml(news)) : newsNote ? panel("fr-news", "New on your reviews", '<p class="hint">' + esc(newsNote) + "</p>") : "") +
    recsHtml() +
    (friends.length || groups.joined.length ? panel("fr-groups", "Shared watchlists", groupNote ? '<p class="hint">' + esc(groupNote) + "</p>" : groupsHtml(groups.joined)) : "") +
    (friends.length || races.joined.length ? panel("fr-races", "Challenges", raceNote ? '<p class="hint">' + esc(raceNote) + "</p>" : racesHtml(races.joined)) : "") +
    (friends.length ? panel("fr-feed", "What friends are watching", '<div id="friend-feed"></div>') : "") +
    panel("fr-find", "Find people", '<input type="text" inputmode="search" enterkeyhint="search" id="friend-q" placeholder="Name or username" aria-label="Find people by name or username" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="50"><div id="friend-results" aria-live="polite"></div>') +
    panel("fr-all", "Your friends" + (friends.length ? " · " + friends.length : ""), friends.length ? list(friends, "friends", (p) => "Friends since " + esc(fmtDate(okDate(p.since)))) : '<p class="hint">No friends yet. Search for someone by name or username, or tell them yours.</p>') +
    (sent.length ? panel("fr-out", "Waiting for an answer", list(sent, "sent")) : "") +
    (blocked.length ? '<section class="panel setsec"><details class="cloud-advanced" id="friend-blocked"><summary>Blocked · ' + blocked.length + "</summary>" + blocked.map((b) => '<div class="setrow"><div><b>' + esc(b.name || "Someone who removed their profile") + "</b>" + (b.username ? '<p class="note">@' + esc(b.username) + "</p>" : "") + "</div>" + button("unblock", b.id, "Unblock", b.name || "") + "</div>").join("") + "</details></section>" : "") + "</div>";
}
function paintResults() {
  const box = $("#friend-results"), next = resultsHtml();
  if (box && box.innerHTML !== next) box.innerHTML = next;
}
const named = (p) => '<button type="button" class="feed-who" data-friend="open" data-person="' + esc(p.id) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '">' + avatar(p, "small") + "<b>" + esc(p.name) + "</b></button>";
// Reviews of titles the reader hasn't seen are covered.
function unseen() { const seen = seenCheck(raw()); return (t) => !seen(t); }
function paintFeed() {
  const box = $("#friend-feed");
  if (!box) return;
  const covered = unseen();
  const next = !feed ? '<p class="hint" role="status">' + (feedNote ? esc(feedNote) : "Loading…") + "</p>"
    : !feed.length ? '<p class="hint">Nothing from the last year yet. Viewings appear here when friends log them with a date and share their activity.</p>'
    : '<ul class="profile-logs">' + feed.slice(0, shown).map((x) => activityRow(x, { open: true, covered, who: named(x.person), under: (a) => reviewActs(x.person.id, a.id) })).join("") + "</ul>" +
      (feedNote ? '<p class="hint">' + esc(feedNote) + "</p>" : "") + (feed.length > shown || !feedEnd ? '<button type="button" class="btn sm profile-more" data-friend="feed">Show more</button>' : "");
  // Compared with what was drawn, so an opened review stays open.
  if (box.drawn !== next) { box.innerHTML = box.drawn = next; void showMarks(box); }
}
async function loadFeed(last) {
  const id = cloudState().accountId;
  try {
    const rows = await readFeed(last);
    if (id !== cloudState().accountId) return;
    feed = last ? feed.concat(rows) : rows;
    feedEnd = rows.length < 30;
    feedNote = "";
    if (!last) shown = 6;
  } catch (e) { feedNote = e.message; }
  paintFeed();
}
function paint() {
  if (ui.view !== "friends") return;
  const el = $("#friends"), next = html();
  if (next !== painted || !el.firstChild) {
    const had = el.contains(document.activeElement) ? document.activeElement : null, open = $("#friend-blocked")?.open;
    const input = had?.id === "friend-q", at = input ? had.selectionStart : 0;
    el.innerHTML = painted = next;
    const q = $("#friend-q");
    if (q) q.value = words;
    if (open && $("#friend-blocked")) $("#friend-blocked").open = true;
    if (input && q) { q.focus({ preventScroll: true }); q.setSelectionRange(at, at); }
  }
  paintResults();
  paintFeed();
}
function setWaiting(n) {
  waiting = Number(n) || 0;
  const label = waiting + " new from friends";
  for (const node of document.querySelectorAll("[data-requests]")) {
    node.hidden = !waiting;
    node.textContent = waiting > 9 ? "9+" : String(waiting);
    node.title = label;
  }
  $("#v-friends")?.setAttribute("aria-label", "Friends" + (waiting ? ", " + label : ""));
}
async function load() {
  if (reading) return;
  if (!cloudState().live) return paint();
  reading = true;
  problem = "";
  const id = cloudState().accountId;
  let again = false;
  paint();
  try {
    const before = changes, [next, sent, shared, talk, dares] = await Promise.all([readPeople(), readRecommendations().then((rows) => ({ rows }), (e) => ({ rows: [], note: e.message })),
      readGroups().then((found) => ({ found }), (e) => ({ found: noGroups, note: e.message })),
      readReviewNews().then((rows) => ({ rows }), (e) => ({ rows: [], note: e.message })),
      readChallenges().then((found) => ({ found }), (e) => ({ found: noGroups, note: e.message }))]);
    if (id !== cloudState().accountId || before !== changes) again = true;
    else { people = next; owner = id; recs = next ? sent.rows : []; recNote = next && sent.note || ""; groups = next ? shared.found : noGroups; groupNote = shared.note || ""; news = next ? talk.rows : []; newsNote = next && talk.note || ""; races = next ? dares.found : noGroups; raceNote = dares.note || ""; setWaiting(next ? next.received.length + recs.length + groups.invited.length + races.invited.length + news.length : 0); }
  } catch (e) { if (people === undefined) problem = e.message; }
  finally { reading = false; }
  if (again) return load();
  paint();
  if (people?.friends.length && !problem) await loadFeed(); else feed = undefined;
}
export function renderFriends(switching) {
  if (switching) void load(); else paint();
}

/* ---------- the count on the menu ---------- */
let checked = 0;
async function check() {
  if (!cloudState().live || document.visibilityState === "hidden" || Date.now() - checked < 5 * 60000) return;
  checked = Date.now();
  const id = cloudState().accountId;
  // Quiet: the app works without this, and the page itself explains problems.
  try { const n = await requestCount(); if (id === cloudState().accountId) setWaiting(n); } catch {}
}
export function friendsAccountChanged() {
  const { accountId, live } = cloudState();
  if (owner !== accountId) {
    people = feed = undefined; feedNote = recNote = ""; recs = []; recShown = 4; groups = noGroups; groupNote = ""; races = noGroups; raceNote = ""; news = []; newsNote = ""; forgetMarks(); found = null; words = searchNote = problem = ""; owner = accountId; checked = 0;
    searchTurn++;
    forgetPeople();
    forgetTitleFriends();
    setWaiting(0);
  }
  if (live) { void check(); followLink(); }
  if (ui.view !== "friends") return;
  if (live && people === undefined && !problem) void load(); else paint();
}

/* ---------- searching ---------- */
async function search() {
  clearTimeout(searchTimer);
  const turn = ++searchTurn, q = words.trim().replace(/^@/, "");
  if (q.length < 2) { found = null; searchNote = q ? "Type at least two letters." : ""; return paintResults(); }
  try {
    const next = await findPeople(q);
    if (turn !== searchTurn) return;
    found = next; searchNote = "";
  } catch (e) {
    if (turn !== searchTurn) return;
    found = null; searchNote = e.message;
  }
  paintResults();
}

/* ---------- acting ---------- */
const DONE = { sent: "Request sent.", friends: "You’re now friends.", blocked: "Blocked." };
const ENDED = { cancel: "Request cancelled.", decline: "Request declined.", remove: "Friend removed.", unblock: "Unblocked." };
// Resolves true once the account has the change.
async function act(action, id) {
  let result;
  try { result = await connectWith(id, action); }
  catch (e) { toast(e.message); await load(); return false; }
  changes++;
  toast(ENDED[action] || DONE[result] || "Saved.");
  if (action === "block") found = found && found.filter((p) => p.id !== id);
  await load();
  return true;
}
async function answer(action, id) {
  const r = recs.find((x) => x.id === id);
  if (!r) return;
  if (action === "rec-add" && !addWl(candidateFromItem(r), { undo: false })) return;
  try { await answerRecommendation(id); }
  catch (e) { toast(e.message); return paint(); }
  recs = recs.filter((x) => x !== r);
  changes++;
  setWaiting(waiting - 1);
  toast(action === "rec-add" ? "Added to Watchlist." : "Dismissed.");
  paint();
}
// A copy is an ordinary list in this library. It doesn't change when theirs does.
async function copyList(person, name, l) {
  const items = [...l.items];
  while (items.length < l.count) {
    const rows = await morePerson(person, "list", { skip: items.length }, l.id);
    if (!rows.length) break;
    items.push(...rows);
  }
  const from = " (from " + name + ")", copy = normList({ id: "l" + uid().slice(1), name: [...(l.name || "Untitled list")].slice(0, Math.max(20, 80 - from.length)).join("") + from, desc: l.desc, ranked: l.ranked, items });
  if (!saveList(copy)) return false;
  toast("Saved to your lists as “" + copy.name + "”.");
  return true;
}
function confirmPanel(action, p) {
  const block = action === "block";
  popup(block ? "Block " + p.name + "?" : "Remove " + p.name + "?", statNote(block ? "You won’t be able to find or see each other, and any friendship or request ends. They aren’t told. You can unblock them later from the Friends page."
    : "You’ll both stop seeing what the other shares with friends. They aren’t told. Either of you can ask again.") +
    '<div class="cloud-actions friend-confirm"><button type="button" class="btn danger" id="friend-yes">' + (block ? "Block" : "Remove friend") + '</button> <button type="button" class="btn" id="friend-no">Cancel</button></div>');
  tool.querySelector("#friend-no").onclick = () => openPerson(p.id, p.name);
  tool.querySelector("#friend-yes").onclick = async (ev) => {
    const yes = ev.target;
    yes.disabled = true;
    if (await act(action, p.id)) { if (yes.isConnected) tool.close(); } else yes.disabled = false;
  };
}
// Opens a friend's title in the usual details panel. True when it was one.
function openTitle(ev) {
  const b = ev.target.closest("[data-title]");
  if (!b) return false;
  suggestionInfo(JSON.parse(b.dataset.title), { feedback: false });
  return true;
}
// Fills in the window's own message when there is nothing to show. A missing,
// private and blocked profile all read the same, and so do lists.
async function fetchPerson(box, id, retry, usable = (v) => v, read = viewPerson) {
  let v;
  try { v = await read(id); }
  catch (e) {
    if (!box.isConnected) return null;
    box.innerHTML = statNote(esc(e.message)) + '<button type="button" class="btn sm profile-more" id="person-retry">Try again</button>';
    box.querySelector("#person-retry").onclick = retry;
    return null;
  }
  if (!box.isConnected) return null;
  if (v && usable(v)) return v;
  box.innerHTML = statNote(NOT_THERE + (v?.connection === "self" ? " Check that this list is still there and isn’t set to Only me." : ""));
  return null;
}
// Opening a title, and the Show more buttons.
function showRest(box, id, v, view, read = morePerson) {
  let end = v.activity?.at(-1);
  box.onclick = async (ev) => {
    if (openTitle(ev)) return;
    const c = ev.target.closest("[data-copy]"), l = c && v.lists.find((x) => x.id === c.dataset.copy);
    if (l) {
      c.disabled = true;
      try { if (await copyList(id, v.name, l)) c.textContent = "Saved"; else c.disabled = false; }
      catch (e) { c.disabled = false; toast(e.message); }
      return;
    }
    const b = ev.target.closest("[data-more]"), part = b?.dataset.more;
    if (!b) return;
    const ul = b.previousElementSibling;
    b.disabled = true;
    try {
      const rows = await read(id, part, part === "activity" ? { watched: end.watched, id: end.id } : { skip: ul.children.length }, b.dataset.list || null);
      if (!b.isConnected) return;
      if (!rows) throw new Error(NOT_THERE);
      if (part === "activity" && rows.length) end = rows.at(-1);
      const first = ul.children.length;
      ul.insertAdjacentHTML("beforeend", part === "activity" ? rows.map((a) => activityRow(a, view)).join("") : posterItems(rows, true));
      if (part === "activity") void showMarks(ul);
      b.hidden = rows.length < (part === "activity" ? 30 : 60);
      ul.children[first]?.querySelector("button")?.focus({ preventScroll: true });
    } catch (e) { toast(e.message); }
    b.disabled = false;
  };
}
export async function openPerson(id, name = "Profile") {
  popup(name, '<div id="person-view" aria-live="polite">' + statNote("Loading…") + "</div>");
  const box = tool.querySelector("#person-view");
  const v = await fetchPerson(box, id, () => openPerson(id, name));
  if (!v) return;
  const shared = v.favourites?.length || v.activity || v.watchlist || v.lists?.length;
  const p = { id, name: v.name }, view = { open: true, more: true, copy: v.connection !== "self", covered: v.connection === "self" ? null : unseen(), under: ["friends", "self"].includes(v.connection) ? (a) => reviewActs(id, a.id) : null };
  box.innerHTML = '<div class="person-acts top">' + (CHOICES[v.connection]?.(p) || "") + (v.connection === "friends" ? button("compare", id, "Compare", v.name, " pri") + button("remove", id, "Remove friend", v.name) : "") +
    (v.connection === "self" ? "" : button("block", id, "Block", v.name)) + "</div>" + profileView(v, view) +
    (shared ? "" : statNote(v.connection === "friends" ? esc(v.name) + " isn’t sharing anything else with friends." : "You may see more once you’re friends."));
  showRest(box, id, v, view);
  void showMarks(box);
  box.querySelector(".person-acts").onclick = async (ev) => {
    const b = ev.target.closest("[data-friend]"), action = b?.dataset.friend;
    if (!b) return;
    if (action === "compare") return void openCompare(id, v.name);
    if (action === "remove" || action === "block") return confirmPanel(action, p);
    b.disabled = true;
    await act(action, id);
    if (box.isConnected) void openPerson(id, v.name);
  };
}
async function openCompare(id, name) {
  popup("You and " + name, '<div id="person-view" aria-live="polite">' + statNote("Comparing…") + "</div>");
  const box = tool.querySelector("#person-view");
  const c = await fetchPerson(box, id, () => openCompare(id, name), undefined, comparePeople);
  if (!c) return;
  box.innerHTML = '<button type="button" class="btn sm" id="compare-back">‹ Profile</button>' + compareView(c);
  showRest(box, id, c, {}, (person, part, { skip }) => comparePeople(person, skip));
  box.querySelector("#compare-back").onclick = () => openPerson(id, name);
}
async function openList(person, list) {
  popup("Shared list", '<div id="person-view" aria-live="polite">' + statNote("Loading…") + "</div>");
  const box = tool.querySelector("#person-view"), pick = (v) => v.lists?.find((l) => l.id === list);
  const v = await fetchPerson(box, person, () => openList(person, list), pick);
  if (!v) return;
  const l = pick(v), view = { open: true, more: true, copy: v.connection !== "self" };
  tool.querySelector("#tools-title").textContent = l.name || "Untitled list";
  box.innerHTML = '<button type="button" class="feed-who" id="list-owner" aria-label="' + esc("Open " + v.name + "’s profile") + '">' + avatar(v, "small") + "<b>" + esc(v.name) + "</b></button>" + listBody(l, view);
  showRest(box, person, v, view);
  box.querySelector("#list-owner").onclick = () => openPerson(person, v.name);
}

/* ---------- links ---------- */
// A link waits here until the account is connected. Signing in reloads the page,
// so it is kept for this tab until its window has been closed, for up to an hour.
const LINK = "stubs:cloud:link";
let link = null, linkOpen = false;
try { link = JSON.parse(sessionStorage.getItem(LINK)); } catch {}
if (!(Date.now() - link?.at < 3600000)) link = null;
function keepLink(next) {
  link = next;
  try { if (next) sessionStorage.setItem(LINK, JSON.stringify(next)); else sessionStorage.removeItem(LINK); } catch {}
}
export function openFriendLink({ person, list }) {
  keepLink({ person, list, at: Date.now() });
  linkOpen = false;
  followLink();
  painted = "";
  paint();
}
function followLink() {
  if (!link || linkOpen || !cloudState().live) return;
  linkOpen = true;
  const now = link, open = () => {
    if (link !== now) return;
    if (ui.view !== "friends") { ui.view = "friends"; render(); }
    tool.addEventListener("close", () => { if (link === now) keepLink(null); }, { once: true });
    void (now.list ? openList(now.person, now.list) : openPerson(now.person));
  };
  // Never replaces a window someone is using.
  if (tool.open) tool.addEventListener("close", () => setTimeout(open), { once: true }); else open();
}
export function initFriends(go) {
  const el = $("#friends");
  const again = () => { changes++; return load(); };
  initGroups(again);
  initChallenges(again);
  initReviewTalk();
  // Reading a review's comments clears it from here, wherever it was opened.
  onReviewSeen(() => { if (news.length) void again(); });
  el.addEventListener("click", async (ev) => {
    if (openTitle(ev)) return;
    const item = ev.target.closest("[data-news]");
    if (item?.dataset.news === "open") return void openThread(null, item.dataset.id);
    if (item) {
      item.disabled = true;
      try { await actOnReview(null, item.dataset.id, "seen", item.dataset.at); void again(); }
      catch (e) { toast(e.message); if (item.isConnected) item.disabled = false; }
      return;
    }
    const b = ev.target.closest("[data-friend]"), action = b?.dataset.friend, id = b?.dataset.person;
    if (!b) return;
    if (action === "profile") return go("v-profile");
    if (action === "retry") { people = undefined; return void load(); }
    if (action === "open") return void openPerson(id, b.querySelector("b").textContent);
    b.disabled = true;
    if (action === "rec-more") { recShown += 12; return paint(); }
    if (action === "rec-add" || action === "rec-dismiss") {
      await answer(action, id);
      if (b.isConnected) b.disabled = false;
      return;
    }
    if (action === "feed") {
      const had = shown;
      shown += 12;
      if (feed.length < shown && !feedEnd) await loadFeed(feed.at(-1)); else paintFeed();
      $("#friend-feed")?.querySelectorAll(".profile-log")[had]?.querySelector("button")?.focus({ preventScroll: true });
      if (b.isConnected) b.disabled = false;
      return;
    }
    await act(action, id);
    if (b.isConnected) b.disabled = false;
  });
  el.addEventListener("input", (ev) => {
    if (ev.target.id !== "friend-q") return;
    words = ev.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(search, 400);
  });
  el.addEventListener("keydown", (ev) => { if (ev.target.id === "friend-q" && ev.key === "Enter") void search(); });
  document.addEventListener("visibilitychange", () => void check());
}
