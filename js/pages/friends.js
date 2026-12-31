// The Friends page and every page inside it. What anyone can see is decided by
// the database; this only shows what it is given.
import { matchOf } from "../components/compare-view.js";
import { confirmPanel } from "../components/confirm-panel.js";
import { tool } from "../components/dialog.js";
import { actionButton, backLink, block, failed, hero, initMenus, moreMenu, pageTabs, settle, showHero, showTab, startPage, waitCard } from "../components/page-hero.js";
import { listLinks, personHead, personTabBar, personTabs, profileOverview, reviewsTab, statStrip, togetherTab, watchlistTab, youStars } from "../components/profile-page.js";
import { ago, avatar, copyButton, feedDays, listBody, opener, posterItems, reviewCard, starsHtml } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, uid } from "../core/format.js";
import { goFriends } from "../core/navigation.js";
import { libraryRows, newestFirst, raw } from "../core/library.js";
import { scrollPage } from "../core/page-scroll.js";
import { candidateFromItem } from "../core/title-candidates.js";
import { seenCheck } from "../core/title-identity.js";
import { ui, viewState } from "../core/state.js";
import { normList } from "../core/lists.js";
import { friendHash, personHash } from "../core/routes.js";
import { okDate, safeImg } from "../core/validation.js";
import { freshChoices, mountTitles } from "../features/profile-titles.js";
import { openRecommendTo } from "../features/recommend.js";
import { suggestionInfo } from "../features/suggestion-details.js";
import { forgetMarks, initReviewTalk, newsCard, onReviewSeen, openThread, reviewActs, showMarks } from "../features/review-talk.js";
import { forgetTitleFriends } from "../features/title-friends.js";
import { cloudState } from "../services/cloud-account.js";
import { addWl } from "../features/metadata.js";
import { saveList } from "../services/writes.js";
import { actOnReview, answerRecommendation, comparePeople, connectWith, findPeople, forgetPeople, morePerson, personStats, personTitles, readChallenges, readFeed, readGroups, readPeople, readRecommendations, readReviewNews, requestCount, viewPerson } from "../services/friends.js";
import { readProfile } from "../services/profile.js";
import { initChallenges, raceInviteCard, racesHtml, showRace } from "./challenges.js";
import { groupsHtml, initGroups, inviteCard, showGroup } from "./shared-lists.js";
import { statNote } from "../stats/charts.js";

// people: undefined until read, null when this account has no profile.
let people, owner = "", problem = "", reading = false, painted = "", waiting = 0, changes = 0;
// feed: undefined until read. `shown` grows as more is asked for.
let feed, feedEnd = false, feedNote = "", shown = 12;
const NOT_THERE = "This isn’t available. The link may be wrong, or it isn’t shared with you.";
// recs: titles friends have sent that haven't been answered.
let recs = [], recNote = "";
// groups: shared watchlists. groupNote is why they couldn't be read.
const noGroups = { joined: [], invited: [] };
let groups = noGroups, groupNote = "";
// races: group challenges, in the same shape.
let races = noGroups, raceNote = "";
// news: the reader's own reviews with likes or comments they haven't seen.
let news = [], newsNote = "";
// Everything that needs an answer sits in one row until asked for all of it.
const FEW = 4;
let everything = false;
let words = "", found = null, searchNote = "", searchTurn = 0, searchTimer = 0;
const button = actionButton("friend", "person");
const empty = (title, note, control) => '<div class="empty"><h2>' + title + "</h2><p>" + note + "</p>" + control + "</div>";

const CHOICES = {
  friends: () => "", none: (p) => button("ask", p.id, "Add friend", p.name, " pri"), sent: (p) => button("cancel", p.id, "Cancel request", p.name),
  received: (p) => button("accept", p.id, "Accept", p.name, " pri") + button("decline", p.id, "Decline", p.name),
};
const card = (p, connection, note = "") => '<li class="person"><button type="button" class="person-main" data-friend="open" data-person="' + esc(p.id) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '">' + avatar(p) +
  "<span><b>" + esc(p.name) + "</b><small>@" + esc(p.username) + (note ? " · " + note : "") + "</small></span></button>" +
  '<div class="person-acts">' + (CHOICES[connection]?.(p) || "") + "</div></li>";
const listOf = (rows, connection, note) => '<ul class="people">' + rows.map((p) => card(p, connection || p.connection, note?.(p))).join("") + "</ul>";
const panel = (id, title, body) => '<section class="panel setsec" aria-labelledby="' + id + '"><h2 id="' + id + '">' + title + "</h2>" + body + "</section>";

const connectionOf = (id) => ["friends", "received", "sent"].find((k) => people?.[k].some((p) => p.id === id)) || "none";
function resultsHtml() {
  if (searchNote) return '<p class="hint">' + esc(searchNote) + "</p>";
  if (!found) return "";
  if (!found.length) return '<p class="hint">Nobody found. They need a profile, and to allow being found by searching.</p>';
  return listOf(found.map((p) => ({ ...p, connection: connectionOf(p.id) })), "", (p) => (p.connection === "friends" ? "Friend" : p.connection === "received" ? "Asked to be friends" : ""));
}
function recCards() {
  const library = raw(), seen = seenCheck(library), wanted = new Set(library.filter((e) => e.wl && e.tmdb).map((e) => e.kind + "#" + e.tmdb));
  return recs.map((r) => {
    const have = wanted.has(r.kind + "#" + r.tmdb) ? "On your watchlist" : seen(r) ? "You’ve watched this" : "", po = safeImg(r.po);
    return waitCard({ label: "Recommended by " + esc(r.person.name), face: po ? '<img alt="" loading="lazy" src="' + IMG + "w92" + po + '">' : '<span class="noposter" aria-hidden="true"></span>',
      title: opener(r, true, "<b>" + esc(r.title) + "</b>"), sub: r.note ? "“" + esc(r.note) + "”" : esc(ago(okDate(r.sent))), note: have,
      acts: (have ? "" : button("rec-add", r.id, "+ Watchlist", r.title, " pri")) + button("rec-dismiss", r.id, "Dismiss", r.title) });
  });
}
function waitingHtml() {
  const cards = [...people.received.map((p) => waitCard({ label: "Friend request", face: avatar(p), title: '<button type="button" class="title-open text" data-friend="open" data-person="' + esc(p.id) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '"><b>' + esc(p.name) + "</b></button>", sub: "@" + esc(p.username),
    note: "You’ll each see what the other shares with friends.", acts: CHOICES.received(p) })), ...recCards(), ...groups.invited.map(inviteCard), ...races.invited.map(raceInviteCard), ...news.map(newsCard)];
  const notes = [recNote, newsNote].filter(Boolean).map((n) => '<p class="hint">' + esc(n) + "</p>").join("");
  if (!cards.length) return notes;
  return block("Waiting for you", '<ul class="wait-cards' + (everything ? " all" : "") + '">' + (everything ? cards : cards.slice(0, FEW)).join("") + "</ul>" + notes, cards.length > FEW ? link(everything ? "less" : "everything", everything ? "Show fewer" : "Show all " + cards.length) : "", "fr-wait");
}
const link = (action, label) => '<button type="button" class="part-link" data-friend="' + action + '">' + label + "</button>";
const tabLink = (id, label, about) => '<button type="button" class="part-link" data-ftab="' + id + '" aria-label="' + about + '">' + label + "</button>";
const plus = (what, label) => '<button type="button" class="part-link" data-' + what + '="new" aria-label="' + label + '">New</button>';
function peopleHtml() {
  const { friends, sent, blocked } = people;
  return block("Find people", '<input type="text" inputmode="search" enterkeyhint="search" id="friend-q" placeholder="Name or username" aria-label="Find people by name or username" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="50"><div id="friend-results" aria-live="polite"></div>', "", "fr-find") +
    block("Your friends" + (friends.length ? " · " + friends.length : ""), friends.length ? listOf(friends, "friends", (p) => "Since " + esc(fmtDate(okDate(p.since)))) : '<p class="hint">No friends yet. Search for someone by name or username, or tell them yours.</p>', "", "fr-all") +
    (sent.length ? block("Waiting for an answer", listOf(sent, "sent"), "", "fr-out") : "") +
    (blocked.length ? '<details class="cloud-advanced panel" id="friend-blocked"><summary>Blocked · ' + blocked.length + "</summary>" + blocked.map((b) => '<div class="setrow"><div><b>' + esc(b.name || "Someone who removed their profile") + "</b>" + (b.username ? '<p class="note">@' + esc(b.username) + "</p>" : "") + "</div>" + button("unblock", b.id, "Unblock", b.name || "") + "</div>").join("") + "</details>" : "");
}
function overviewHtml() {
  const { friends } = people, face = (p) => '<li><button type="button" class="friend-face" data-friend="open" data-person="' + esc(p.id) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '">' + avatar(p, "mid") + "<b>" + esc(p.name) + "</b></button></li>";
  if (!friends.length && !groups.joined.length && !races.joined.length) return waitingHtml() + empty("Watch along with friends", "See what they’re watching, compare your taste, and keep watchlists and challenges together.", '<button type="button" class="btn pri" data-friend="find">Find people</button>');
  return waitingHtml() + '<div class="friend-cols"><div class="friend-main">' + block("What friends are watching", '<div id="friend-latest"></div>', tabLink("activity", "View all", "View all friends’ activity"), "fr-feed") + '</div><div class="friend-side">' +
    block("Your friends", friends.length ? '<ul class="friend-faces panel">' + friends.slice(0, 8).map(face).join("") + "</ul>" : '<p class="hint">No friends yet.</p>', tabLink("people", "View all", "View all your friends"), "fr-some") +
    block("Challenges", raceNote ? '<p class="hint">' + esc(raceNote) + "</p>" : racesHtml(races.joined.slice(0, 2)), races.joined.length > 2 ? tabLink("challenges", "View all", "View all challenges") : plus("race", "New challenge"), "fr-races") +
    block("Shared watchlists", groupNote ? '<p class="hint">' + esc(groupNote) + "</p>" : groupsHtml(groups.joined.slice(0, 3)), groups.joined.length > 3 ? tabLink("watchlists", "View all", "View all shared watchlists") : plus("group", "New shared watchlist"), "fr-groups") + "</div></div>";
}
// What to say instead of any page here, or nothing when it can be shown.
function gate() {
  const s = cloudState(), signIn = '<button type="button" class="btn pri" data-act="welcome-signin">Sign in</button>';
  if (!s.supported || !s.config) return empty("Friends need an account", "Accounts aren’t available in this copy of Stubs. Your diary works without one.", "");
  if (!s.signedIn && onPage()) return empty("Sign in to open this link", "Profiles and lists are only shown to people with a Stubs account. This page opens it once you’re in.", signIn);
  if (!s.signedIn) return empty("See what friends are watching", "Sign in to your account to find friends.", signIn);
  return "";
}
function html() {
  const closed = gate(), tab = viewState.friendPage?.id || "overview";
  if (closed) return closed;
  if (people === undefined && !cloudState().live) return '<p class="hint" role="status">Connecting to your account. Friends need an internet connection.</p>';
  if (problem) return empty("Friends couldn’t be loaded", esc(problem), '<button type="button" class="btn pri" data-friend="retry">Try again</button>');
  if (people === undefined) return '<p class="hint" role="status">Loading your friends…</p>';
  if (!people) return empty("Create a profile first", "Friends need a name to find and recognise you by. You choose what they can see.", '<button type="button" class="btn pri" id="friends-profile" data-friend="profile">Go to Profile</button>');
  const body = { people: peopleHtml, activity: () => block("What friends are watching", '<div id="friend-feed"></div>', "", "fr-feed"),
    watchlists: () => block("Shared watchlists", groupNote ? '<p class="hint">' + esc(groupNote) + "</p>" : groupsHtml(groups.joined, " wide-cards"), '<button type="button" class="btn sm pri" data-group="new">New shared watchlist</button>', "fr-groups"),
    challenges: () => block("Challenges", raceNote ? '<p class="hint">' + esc(raceNote) + "</p>" : racesHtml(races.joined, " wide-cards"), '<button type="button" class="btn sm pri" data-race="new">New challenge</button>', "fr-races") };
  return pageTabs([["overview", "Overview"], ["activity", "Activity"], ["people", "Friends", people.friends.length], ["watchlists", "Watchlists", groups.joined.length], ["challenges", "Challenges", races.joined.length]], tab, "ftab", "Friends") + (body[tab] || overviewHtml)();
}
// Goes under the page's name.
export const friendsSummary = () => (!people ? "Find people and see what they share with you" : people.friends.length + (people.friends.length === 1 ? " friend" : " friends") + (waiting ? " · " + waiting + " waiting" : ""));
function paintResults() {
  const box = $("#friend-results"), next = resultsHtml();
  if (box && box.innerHTML !== next) box.innerHTML = next;
}
const named = (p) => '<button type="button" class="feed-who" data-friend="open" data-person="' + esc(p.id) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '">' + avatar(p, "small") + "<b>" + esc(p.name) + "</b></button>";
// Reviews of titles the reader hasn't seen are covered.
function unseen() { const seen = seenCheck(raw()); return (t) => !seen(t); }
const landscape = (x) => {
  const art = safeImg(x.bd) || safeImg(x.po);
  return '<li class="land">' + opener(x, true, (art ? '<img alt="" loading="lazy" src="' + IMG + (safeImg(x.bd) ? "w780" : "w500") + art + '">' : "") + '<span class="land-words"><b>' + esc(x.title) + "</b><span>" + starsHtml(x.rating) + "<small>" + esc(ago(okDate(x.watched))) + "</small></span></span>", " land-open") + named(x.person) +
    (x.review ? '<button type="button" class="land-review" data-thread="' + esc(x.id) + '" data-person="' + esc(x.person.id) + '" aria-label="' + esc("Read " + x.person.name + "’s review of " + x.title) + '">Review</button>' : "") + "</li>";
};
const feedOpts = () => ({ open: true, covered: unseen() });
const fromFriend = (x, opts) => reviewCard(x, { ...opts, who: named(x.person), under: (a) => reviewActs(x.person.id, a.id) });
function paintFeed() {
  const all = $("#friend-feed"), box = all || $("#friend-latest");
  if (!box) return;
  const opts = feedOpts();
  let next;
  if (!feed) next = '<p class="hint" role="status">' + (feedNote ? esc(feedNote) : "Loading…") + "</p>";
  else if (!feed.length) next = '<p class="hint">Nothing from the last year yet. Viewings appear here when friends log them with a date and share their activity.</p>';
  else if (all) next = '<div class="feed-days">' + feedDays(feed.slice(0, shown)) + "</div>" +
    (feedNote ? '<p class="hint">' + esc(feedNote) + "</p>" : "") + (feed.length > shown || !feedEnd ? '<button type="button" class="btn sm profile-more" data-friend="feed">Show more</button>' : "");
  else {
    // The newest review leads, then the latest titles.
    const lead = feed.slice(0, 12).find((x) => x.review);
    next = (lead ? '<ul class="profile-logs review-cards lead">' + fromFriend(lead, opts) + "</ul>" : "") + '<ul class="lands">' + feed.filter((x) => x !== lead).slice(0, 6).map(landscape).join("") + "</ul>";
  }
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
    if (!last) shown = 12;
  } catch (e) { feedNote = e.message; }
  paintFeed();
}
// One person, list, comparison, shared watchlist or challenge, not a tab.
const onPage = () => !!viewState.friendPage && viewState.friendPage.kind !== "tab";
function paint() {
  if (ui.view !== "friends") return;
  const el = $("#friends");
  $("#friends-find").hidden = !people || onPage() || viewState.friendPage?.id === "people";
  if (onPage()) {
    // Pages fill themselves in, once the account is connected.
    const s = cloudState(), next = gate() || (s.live ? "" : '<p class="hint" role="status">Connecting to your account. Friends need an internet connection.</p>');
    if (!next) { if (painted !== null) { painted = null; showPage(viewState.friendPage); } else redraw?.(); }
    else if (painted !== null && next !== painted) { showHero(false); el.innerHTML = painted = next; showTab(el); }
    return;
  }
  showHero(false);
  $("#count").textContent = friendsSummary();
  const next = html();
  if (next !== painted || !el.firstChild) {
    const had = el.contains(document.activeElement) ? document.activeElement : null, open = $("#friend-blocked")?.open;
    const input = had?.id === "friend-q", at = input ? had.selectionStart : 0;
    el.innerHTML = painted = next;
    showTab(el);
    const q = $("#friend-q");
    if (q) q.value = words;
    if (open && $("#friend-blocked")) $("#friend-blocked").open = true;
    if (input && q) { q.focus({ preventScroll: true }); q.setSelectionRange(at, at); }
  }
  paintResults();
  paintFeed();
}
function showPage({ kind, id, list }) {
  const name = people?.friends.find((p) => p.id === id)?.name;
  if (kind === "group") return void showGroup(id, groups.joined.find((l) => l.id === id)?.name);
  if (kind === "race") return void showRace(id, races.joined.find((c) => c.id === id)?.name);
  redraw = null;
  void (kind === "compare" ? showPerson(id, name, "together") : kind === "list" ? showList(id, list, name) : showPerson(id, name));
}
function setWaiting(n) {
  waiting = Number(n) || 0;
  const label = waiting + " new from friends";
  for (const node of document.querySelectorAll("[data-requests]")) {
    node.hidden = !waiting;
    node.textContent = waiting > 9 ? "9+" : String(waiting);
    node.title = label;
  }
  if (ui.view === "friends") $("#count").textContent = friendsSummary();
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
let drawn = null;
export function renderFriends(switching) {
  const page = viewState.friendPage, key = friendHash(page), was = drawn;
  if (!switching && key === drawn) return paint();
  drawn = key;
  painted = "";
  $("#friends").replaceChildren();
  // Moving between tabs shows what is already here; coming back checks for more.
  if (onPage() || (!switching && was?.startsWith("#/friends") && people !== undefined && page && !/[0-9a-f]{8}-/.test(was))) return paint();
  void load();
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
    people = feed = undefined; feedNote = recNote = ""; recs = []; everything = false; groups = noGroups; groupNote = ""; races = noGroups; raceNote = ""; news = []; newsNote = ""; forgetMarks(); found = null; words = searchNote = problem = ""; owner = accountId; checked = 0;
    searchTurn++;
    forgetPeople();
    forgetTitleFriends();
    setWaiting(0);
  }
  if (live) { void check(); if (followLink()) return; }
  if (ui.view !== "friends") return;
  if (live && people === undefined && !problem && !onPage()) void load(); else paint();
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
  if (viewState.friendPage?.id === id) showPage(viewState.friendPage);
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
function confirmEnding(action, p) {
  if (action === "block") confirmPanel("Block " + p.name + "?", "You won’t be able to find or see each other, and any friendship or request ends. They aren’t told. You can unblock them later from the Friends page.", "Block", () => act(action, p.id));
  else confirmPanel("Remove " + p.name + "?", "You’ll both stop seeing what the other shares with friends. They aren’t told. Either of you can ask again.", "Remove friend", () => act(action, p.id));
}
// Opens a friend's title in the usual details panel. True when it was one.
function openTitle(ev) {
  const b = ev.target.closest("[data-title]");
  if (!b) return false;
  suggestionInfo(JSON.parse(b.dataset.title), { feedback: false });
  return true;
}
/* ---------- one person ---------- */
const HOME = ["#/friends", "Friends"];
export const openPerson = (id) => goFriends({ kind: "person", id });
// Null when there is nothing to show, once the page says so. A missing, private
// and blocked profile all read the same, and so do lists.
async function fetchFor(box, back, title, read, retry, usable = (v) => v) {
  let v;
  try { v = await read(); }
  catch (e) { failed(box, e.message, retry, hero({ back, title })); return null; }
  if (!box.isConnected) return null;
  if (v && usable(v)) return v;
  failed(box, NOT_THERE + (v?.connection === "self" ? " Check that this list is still there and isn’t set to Only me." : ""), null, hero({ back, title: "Not available" }));
  return null;
}
async function saveCopy(b, person, name, l) {
  b.disabled = true;
  try { if (await copyList(person, name, l)) b.textContent = "Saved"; else b.disabled = false; }
  catch (e) { b.disabled = false; toast(e.message); }
}
// Adds the next rows to the list before a Show more button.
async function addMore(b, read, draw, full) {
  const ul = b.previousElementSibling, first = ul.children.length;
  b.disabled = true;
  try {
    const rows = await read(first);
    if (!b.isConnected) return;
    if (!rows) throw new Error(NOT_THERE);
    ul.insertAdjacentHTML("beforeend", draw(rows));
    void showMarks(ul);
    b.hidden = rows.length < full;
    ul.children[first]?.querySelector("button")?.focus({ preventScroll: true });
  } catch (e) { toast(e.message); }
  b.disabled = false;
}
// What the reader's own library says about someone else's titles.
function mineCheck() {
  const library = libraryRows(), seen = seenCheck(library), saved = new Set(), rated = new Map();
  for (const e of library) if (e.tmdb) {
    const key = e.kind + "#" + e.tmdb, had = rated.get(key);
    if (e.wl) saved.add(key); else if (e.rating > 0 && (!had || newestFirst(e, had) < 0)) rated.set(key, e);
  }
  return (t) => { const key = t.kind + "#" + t.tmdb; return { seen: rated.has(key) || seen(t), rating: rated.get(key)?.rating || 0, saved: saved.has(key) }; };
}
const wanted = (t) => ({ title: t.title, kind: t.kind, year: t.year, tmdb: t.tmdb, po: t.po });
// Draws the open person's page again after the reader's library has changed.
let redraw = null;
async function showPerson(id, name = "Profile", tab = "profile") {
  redraw = null;
  const counts = personStats(id).then((s) => ({ s }), () => ({ s: null }));
  const box = startPage("person-view", name, HOME), v = await fetchFor(box, HOME, name, () => viewPerson(id), () => showPerson(id, name, tab));
  if (!v) return;
  const p = { id, name: v.name }, friend = v.connection === "friends", self = v.connection === "self", compares = friend, choices = { diary: freshChoices(), titles: freshChoices() };
  let s = null, c = null, cNote = "", me = null, reviews = null, end = true, browse = null;
  const match = () => (compares && !cNote ? (c ? (matchOf(c) === null ? null : matchOf(c) + "%") : "…") : null);
  box.innerHTML = personHead({ back: backLink(HOME), name: v.name, face: avatar(v, "huge"), sub: "@" + esc(v.username) + (friend && okDate(v.since) ? '<span class="pro-since"> · friends since ' + esc(fmtDate(okDate(v.since))) + "</span>" : ""), bio: esc(v.bio || ""),
    acts: (friend ? button("suggest", id, "Recommend a title", "", " pri") : CHOICES[v.connection]?.(p) || "") +
      (self ? "" : moreMenu("More about " + v.name, (friend ? button("remove", id, "Remove friend", v.name) : "") + button("block", id, "Block", v.name))) }) + '<div id="person-tabs"></div><div id="person-body"></div>';
  const body = box.querySelector("#person-body"), put = (el, next) => { if (el.drawn !== next) { el.innerHTML = el.drawn = next; return true; } };
  const talk = friend || self, opts = () => ({ open: true, covered: self ? null : unseen(), under: talk ? (a) => reviewActs(self ? null : id, a.id) : null, listHref: (l) => personHash(id, l) });
  const pages = {
    profile: () => profileOverview(v, s, { ...opts(), own: self, c, me, reviews }) + (v.favourites?.length || v.activity || v.watchlist?.length || v.lists?.length ? "" : statNote(friend ? esc(v.name) + " isn’t sharing anything else with friends." : "You may see more once you’re friends.")),
    reviews: () => reviewsTab(reviews, { ...opts(), more: !end }), lists: () => listLinks(v.lists, opts().listHref),
    watchlist: () => { const mine = mineCheck(); return watchlistTab(v, { open: true, more: true, under: self ? null : (t) => { const m = mine(t); return '<p class="pro-under">' + (m.seen ? "Seen by you" : m.saved ? "On yours too" : "") + "</p>"; } }); },
    together: () => togetherTab(v, c, me, cNote),
  };
  const browsing = () => tab === "diary" || tab === "titles";
  const draw = () => {
    if (!box.isConnected) return;
    const tabs = personTabs(v, s, compares);
    if (!tabs.some(([k]) => k === tab)) tab = "profile";
    box.dataset.tab = tab;
    put(box.querySelector(".pro-stat-slot"), statStrip(v, s, match()));
    if (put(box.querySelector("#person-tabs"), personTabBar(tabs, tab, v.name))) showTab(box);
    if (browsing()) return browse?.draw();
    if (put(body, pages[tab]())) void showMarks(body);
  };
  const open = (next) => {
    tab = next;
    browse = null;
    body.drawn = "";
    if (browsing()) {
      body.replaceChildren(document.createElement("div"));
      const part = tab;
      browse = mountTitles(body.firstChild, { part, choices: choices[part], unseen: !self, stats: () => s, read: (filter, skip) => personTitles(id, part, filter, skip), opts: () => {
        const mine = self ? null : mineCheck();
        return { open: true, person: id, talk, mine: mine && ((t) => { const m = mine(t); return m.seen ? youStars(m.rating) : m.saved ? '<span class="pro-you">On your watchlist</span>' : t.tmdb ? '<button type="button" class="pro-add" data-want="' + esc(JSON.stringify(wanted(t))) + '" aria-label="' + esc("Add " + t.title + " to your watchlist") + '">+ Watchlist</button>' : ""; }) };
      } });
    }
    draw();
  };
  open(tab);
  settle(box);
  redraw = draw;
  box.onclick = async (ev) => {
    const to = ev.target.closest("[data-tab]"), b = ev.target.closest("[data-more]"), part = b?.dataset.more, want = ev.target.closest("[data-want]");
    if (to && to !== box) {
      if (to.dataset.loved) choices.titles = { ...freshChoices(), unseen: true, stars: "4", sort: "rating" };
      open(to.dataset.tab);
      box.querySelector('#person-tabs [data-tab="' + tab + '"]')?.focus({ preventScroll: true });
      if (!to.closest(".page-tabs")) scrollPage(0);
      return;
    }
    if (want) {
      const all = () => [...body.querySelectorAll(".pro-row")], at = all().indexOf(want.closest(".pro-row"));
      if (addWl(candidateFromItem(JSON.parse(want.dataset.want)))) draw();
      if (!want.isConnected) all()[at]?.querySelector("button")?.focus({ preventScroll: true });
      return;
    }
    if (!b) return;
    if (part === "seen") return void addMore(b, (skip) => comparePeople(id, skip), (rows) => posterItems(rows, true), 60);
    // The page keeps what has been read, so changing tab doesn't lose it.
    b.disabled = true;
    try {
      const from = reviews?.at(-1), rows = await morePerson(id, part, part === "reviews" ? { watched: from.watched, id: from.id } : { skip: v.watchlist.length });
      const first = part === "reviews" ? reviews.length : v.watchlist.length;
      if (part === "reviews") { reviews = reviews.concat(rows); end = rows.length < 30; } else { v.watchlist = v.watchlist.concat(rows); if (!rows.length) v.saved = v.watchlist.length; }
      draw();
      body.querySelector("ul")?.children[first]?.querySelector("button")?.focus({ preventScroll: true });
    } catch (e) { toast(e.message); b.disabled = false; }
  };
  void counts.then((found) => { s = found.s; draw(); });
  if (v.activity && v.reviewed) morePerson(id, "reviews", null).then((rows) => { reviews = rows; end = rows.length < 30; },
    // Before the SOC-3A SQL there is no list of reviews, so use the ones in view.
    () => { reviews = v.activity.filter((a) => a.review); }).then(draw);
  if (compares) {
    // Photos are a nicety, so the page doesn't wait on their mistakes.
    readProfile().then((mine) => { me = mine && { photo: mine.photo, name: mine.display_name }; draw(); }, () => {});
    comparePeople(id).then((found) => { c = found; if (!found) cNote = NOT_THERE; }, (e) => { cNote = e.message; }).then(draw);
  }
}
async function showList(person, list, name = "Profile") {
  const back = [personHash(person), name], box = startPage("person-view", "Shared list", back), pick = (v) => v.lists?.find((l) => l.id === list);
  const v = await fetchFor(box, back, "Shared list", () => viewPerson(person), () => showList(person, list, name), pick);
  if (!v) return;
  const l = pick(v);
  box.innerHTML = hero({ back: [back[0], v.name], title: l.name || "Untitled list", sub: "By " + esc(v.name) + " · " + l.count + (l.count === 1 ? " title" : " titles"), acts: v.connection !== "self" && l.count ? copyButton(l) : "" }) + '<div class="profile-view">' + listBody(l, { open: true, more: true }) + "</div>";
  settle(box);
  box.onclick = (ev) => {
    const copy = ev.target.closest("[data-copy]"), b = ev.target.closest("[data-more]");
    if (copy) return void saveCopy(copy, person, v.name, l);
    if (b) void addMore(b, (skip) => morePerson(person, "list", { skip }, l.id), (rows) => posterItems(rows, true), 60);
  };
}

/* ---------- links ---------- */
// The address says which page to open. Signing in can take someone elsewhere, so
// a link they arrived with is kept for this tab for up to an hour.
const LINK = "stubs:cloud:link";
let arrived = null;
try { arrived = JSON.parse(sessionStorage.getItem(LINK)); } catch {}
if (!(Date.now() - arrived?.at < 3600000) || !arrived.page) arrived = null;
function keepLink(next) {
  arrived = next;
  try { if (next) sessionStorage.setItem(LINK, JSON.stringify(next)); else sessionStorage.removeItem(LINK); } catch {}
}
export function keepFriendLink() {
  if (onPage() && !cloudState().signedIn) keepLink({ page: viewState.friendPage, at: Date.now() });
}
// Signing in can also load the app again on another page, so the link is only
// finished with once its page is open and the reader has moved on.
export function leaveFriendLink(from) { if (arrived && cloudState().signedIn && from === friendHash(arrived.page)) keepLink(null); }
// True when it moved to another page.
function followLink() {
  if (!arrived) return false;
  const { page } = arrived, there = () => ui.view === "friends" && friendHash(viewState.friendPage) === friendHash(page);
  if (there()) return false;
  // Never replaces a window someone is using.
  if (tool.open) { tool.addEventListener("close", () => setTimeout(() => { if (arrived && !there()) goFriends(page); }), { once: true }); return false; }
  goFriends(page);
  return true;
}
export function initFriends(go) {
  const el = $("#friends");
  const again = () => { changes++; return load(); };
  const find = () => { goFriends({ kind: "tab", id: "people" }); $("#friend-q")?.focus(); };
  $("#friends-find").onclick = find;
  initGroups(again);
  initChallenges(again);
  initReviewTalk();
  initMenus();
  // Reading a review's comments clears it from here, wherever it was opened.
  onReviewSeen(() => { if (news.length) void again(); });
  el.addEventListener("click", async (ev) => {
    const thread = ev.target.closest("[data-thread]"), tab = ev.target.closest("[data-ftab]")?.dataset.ftab;
    if (thread) return void openThread(thread.dataset.person, thread.dataset.thread);
    if (tab) {
      goFriends(tab === "overview" ? null : { kind: "tab", id: tab });
      return el.querySelector('[data-ftab="' + tab + '"][aria-pressed]')?.focus({ preventScroll: true });
    }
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
    if (action === "open") return openPerson(id);
    if (action === "find") return find();
    if (action === "everything" || action === "less") { everything = action === "everything"; return paint(); }
    if (action === "remove" || action === "block" || action === "suggest") {
      const p = { id, name: el.querySelector("h1").textContent };
      return action === "suggest" ? void openRecommendTo(p) : confirmEnding(action, p);
    }
    b.disabled = true;
    if (action === "rec-add" || action === "rec-dismiss") {
      await answer(action, id);
      if (b.isConnected) b.disabled = false;
      return;
    }
    if (action === "feed") {
      const had = shown;
      shown += 12;
      if (feed.length < shown && !feedEnd) await loadFeed(feed.at(-1)); else paintFeed();
      $("#friend-feed")?.querySelectorAll(".feed-rows li")[had]?.querySelector("button")?.focus({ preventScroll: true });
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
