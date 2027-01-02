// The Friends page and every page inside it. What anyone can see is decided by
// the database; this only shows what it is given.
import { matchOf } from "../components/compare-view.js";
import { confirmPanel } from "../components/confirm-panel.js";
import { tool } from "../components/dialog.js";
import { bothHtml, faceStrip, feedHtml, feedRows, feedTools, friendRows, lovedHtml, mineHtml } from "../components/friend-feed.js";
import { actionButton, backLink, failed, hero, initMenus, moreMenu, pageTabs, section, settle, showHero, showTab, startPage, waitCard } from "../components/page-hero.js";
import { theirLevel } from "../components/their-level.js";
import { settleStrips } from "../stats/kit.js";
import { theirBadges } from "../components/badges.js";
import { plainBadges } from "../core/badges.js";
import { hideLevels, levelFor, monthNow, sharedXp } from "../core/levels.js";
import { levelOf } from "../core/profile.js";
import { levelPages, libraryXp } from "../features/badges.js";
import { firstName, listLinks, personHead, personTabBar, personTabs, profileOverview, reviewsTab, statStrip, togetherTab, watchlistTab } from "../components/profile-page.js";
import { avatar, copyButton, listBody, opener, posterItems } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, plural, uid } from "../core/format.js";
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
import { forgetMarks, initReviewTalk, onReviewSeen, openThread, reviewActs, showMarks } from "../features/review-talk.js";
import { forgetTitleFriends } from "../features/title-friends.js";
import { cloudState } from "../services/cloud-account.js";
import { addWl } from "../features/metadata.js";
import { saveList } from "../services/writes.js";
import { actOnReview, answerRecommendation, comparePeople, connectWith, findPeople, forgetPeople, morePerson, personInsights, personStats, personTitles, needsPageSql, readChallenges, readFeed, readGlance, readGroups, readLevels, readPeople, readRecommendations, requestCount, viewPerson } from "../services/friends.js";
import { readProfile } from "../services/profile.js";
import { current, finishedHtml, initChallenges, raceInviteCard, racesHtml, racesWith, showRace } from "./challenges.js";
import { groupsHtml, initGroups, inviteCard, showGroup } from "./shared-lists.js";
import { statNote } from "../stats/charts.js";

// people: undefined until read, null when this account has no profile.
let people, owner = "", problem = "", reading = false, painted = "", waiting = 0, changes = 0;
// feed: undefined until read. `shown` grows as more is asked for.
const PART = 15;
let feed, feedEnd = false, feedNote = "", shown = PART, feedTurn = 0;
// What the reader chose to see: a kind ("", "reviews", "film" or "tv") and one friend.
const noPick = () => ({ kind: "", person: "" });
let pick = noPick();
// glance: the parts beside the feed. pageNote says when their SQL hasn't been run.
let glance = null, pageNote = "";
const NOT_THERE = "This isn’t available. The link may be wrong, or it isn’t shared with you.";
// recs: titles friends have sent that haven't been answered.
let recs = [], recNote = "";
// groups: shared watchlists. groupNote is why they couldn't be read.
const noGroups = { joined: [], invited: [] };
let groups = noGroups, groupNote = "";
// races: group challenges, in the same shape.
let races = noGroups, raceNote = "";
// me: the reader's own photo and name, for the pairs of stars.
let me = { name: "You" };
// table: friends' XP this month, { month, rows, mine: the choices it was read with } or { error }.
let table = null, tableTurn = 0, monthOpen = false;
// A few things that need an answer show until asked for all of them.
const FEW = 3;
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
    return waitCard({ label: "<b>" + esc(firstName(r.person)) + "</b> thinks you’d like", face: po ? '<img alt="" loading="lazy" src="' + IMG + "w92" + po + '">' : '<span class="noposter" aria-hidden="true"></span>',
      title: opener(r, true, "<b>" + esc(r.title) + "</b>", " text"), sub: r.note ? "“" + esc(r.note) + "”" : "", note: have,
      acts: (have ? "" : button("rec-add", r.id, "+ Watchlist", r.title, " pri")) + button("rec-dismiss", r.id, have ? "Dismiss" : "Not now", r.title) });
  });
}
const waitingCards = () => [...people.received.map((p) => waitCard({ label: "Friend request", face: avatar(p, "line"), title: '<button type="button" class="title-open text" data-friend="open" data-person="' + esc(p.id) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '"><b>' + esc(p.name) + "</b></button>", sub: "@" + esc(p.username),
  note: "You’ll each see what the other shares with friends.", acts: CHOICES.received(p) })), ...recCards(), ...groups.invited.map(inviteCard), ...races.invited.map(raceInviteCard)];
const hint = (note) => '<p class="hint">' + note + "</p>";
function waitingHtml() {
  const cards = waitingCards(), note = recNote ? hint(esc(recNote)) : "";
  if (!cards.length) return note;
  return section("waiting", "Waiting for you", '<ul class="wait-cards">' + (everything ? cards : cards.slice(0, FEW)).join("") + "</ul>" + note, cards.length > FEW ? link(everything ? "less" : "everything", everything ? "Show fewer" : "Show all " + cards.length) : '<span class="pro-count">' + cards.length + "</span>");
}
const link = (action, label) => '<button type="button" class="part-link" data-friend="' + action + '">' + label + "</button>";
const tabLink = (id, label, about) => '<button type="button" class="part-link" data-ftab="' + id + '" aria-label="' + about + '">' + label + "</button>";
const plus = (what, label) => '<button type="button" class="part-link" data-' + what + '="new" aria-label="' + label + '">New</button>';
const groupsPart = (list) => (groupNote ? hint(esc(groupNote)) : groupsHtml(list)), racesPart = (list) => (raceNote ? hint(esc(raceNote)) : racesHtml(list));
// Someone's card by ID. People who are no longer friends keep the name they came with.
const personOf = (id, name = "A friend") => { const p = people?.friends.find((x) => x.id === id); return p ? { ...p, known: true } : { id, name }; };
const glanceOf = () => glance && new Map(glance.friends.map((g) => [g.id, g]));
function peopleHtml() {
  const { friends, received, sent, blocked } = people;
  return '<div class="pro-cols two fr-people"><div>' + (received.length ? section("asked", "Friend requests", listOf(received, "received"), '<span class="pro-count">' + received.length + "</span>") : "") +
    section("friends", "Your friends", friends.length ? friendRows(friends, glanceOf(), " wide", (p) => "<span>@" + esc(p.username) + " · since " + esc(fmtDate(okDate(p.since))) + "</span>") : hint("No friends yet. Search for someone by name or username, or tell them yours."), friends.length ? '<span class="pro-count">' + friends.length + "</span>" : "") + "</div><div>" +
    section("find", "Find people", '<input type="text" inputmode="search" enterkeyhint="search" id="friend-q" placeholder="Name or username" aria-label="Find people by name or username" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="50"><div id="friend-results" aria-live="polite"></div>') +
    (sent.length ? section("sent", "Waiting for an answer", listOf(sent, "sent")) : "") +
    (blocked.length ? '<details class="cloud-advanced panel" id="friend-blocked"><summary>Blocked · ' + blocked.length + "</summary>" + blocked.map((b) => '<div class="setrow"><div><b>' + esc(b.name || "Someone who removed their profile") + "</b>" + (b.username ? '<p class="note">@' + esc(b.username) + "</p>" : "") + "</div>" + button("unblock", b.id, "Unblock", b.name || "") + "</div>").join("") + "</details>" : "") + "</div></div>";
}
function monthHtml() {
  const draw = levelPages(paint), loading = '<p class="hint" role="status">Loading this month…</p>';
  if (table?.error) return hint(esc(table.error)) + '<button type="button" class="btn sm" data-friend="retry-month">Try again</button>';
  if (!table || !draw) return loading;
  // Your own row is what friends get, so everyone sees the same table.
  const { month, rows, mine } = table, shares = levelOf(mine?.sharing, "level") !== "me", own = libraryXp(), all = { total: own.total, gained: own.months[month] || 0 }, you = shares ? sharedXp(libraryRows(), mine.shared_from) : all;
  const list = [...rows.map((r) => ({ id: esc(r.id), face: avatar(personOf(r.id, r.name)), name: esc(r.name), gained: r.gained, total: r.total })), { me: true, face: avatar(me), gained: you.gained, total: you.total }]
    .sort((a, b) => b.gained - a.gained || b.total - a.total || !!b.me - !!a.me).map((r) => ({ ...r, level: levelFor(r.total).level }));
  return draw.monthTable(list, month, (rows.length ? "Only friends who share their level are here." : "No friends share their level yet.") + (!shares ? " Friends can’t see you here until you share yours, under “Who can see what” on your profile." : you.total < all.total ? " Viewings you’ve hidden from friends aren’t counted." : ""));
}
async function loadMonth() {
  const id = cloudState().accountId, turn = ++tableTurn, month = monthNow();
  let next;
  try {
    const [rows, mine] = await Promise.all([readLevels(month), readProfile()]);
    if (mine) me = { photo: mine.photo, name: mine.display_name };
    next = { month, mine, rows: rows.filter((r) => Number.isSafeInteger(r.total) && Number.isSafeInteger(r.gained)) };
  } catch (e) { next = { error: e.message }; }
  if (turn !== tableTurn || id !== cloudState().accountId) return;
  table = next;
  paint();
}
function activityHtml() {
  const { friends } = people, invites = waitingHtml(), both = glance?.both || [], loved = glance?.loved || [];
  if (!friends.length && !groups.joined.length && !races.joined.length) return (invites ? '<div class="fr-alone">' + invites + "</div>" : "") + empty("Watch along with friends", "See what they’re watching, compare your taste, and keep watchlists and challenges together.", '<button type="button" class="btn pri" data-friend="find">Find people</button>');
  return (friends.length ? faceStrip(friends) : "") + '<div class="pro-cols fr-cols"><div><div id="friend-feed"></div></div><div>' + invites +
    (both.length ? section("both", "You and a friend both watched", bothHtml(both, (t) => personOf(t.person), me)) : "") +
    (loved.length ? section("loved", "Loved by friends, not seen by you", lovedHtml(loved, (t) => personOf(t.person))) : "") + "</div><div>" +
    section("friends", "Your friends", friends.length ? friendRows(friends.slice(0, 8), glanceOf()) : hint("No friends yet."), friends.length > 8 ? tabLink("people", "All " + friends.length, "All your friends") : '<span class="pro-count">' + (friends.length || "") + "</span>") +
    section("groups", "Shared watchlists", groupsPart(groups.joined.slice(0, 3)), groups.joined.length > 3 ? tabLink("watchlists", "All " + groups.joined.length, "All shared watchlists") : plus("group", "New shared watchlist")) +
    section("races", "Challenges", racesPart(current(races.joined).slice(0, 2)), races.joined.length > Math.min(2, current(races.joined).length) ? tabLink("challenges", "All " + races.joined.length, "All challenges") : plus("race", "New challenge")) + "</div></div>";
}
const invitesHtml = (cards) => (cards.length ? section("waiting", "Waiting for you", '<ul class="wait-cards">' + cards.join("") + "</ul>") : "");
// What to say instead of any page here, or nothing when it can be shown.
function gate() {
  const s = cloudState(), signIn = '<button type="button" class="btn pri" data-act="welcome-signin">Sign in</button>';
  if (!s.supported || !s.config) return empty("Friends need an account", "Accounts aren’t available in this copy of Stubs. Your diary works without one.", "");
  if (!s.signedIn && onPage()) return empty("Sign in to open this link", "Profiles and lists are only shown to people with a Stubs account. This page opens it once you’re in.", signIn);
  if (!s.signedIn) return empty("See what friends are watching", "Sign in to your account to find friends.", signIn);
  return "";
}
function html() {
  const closed = gate(), tab = viewState.friendPage?.id || "activity";
  if (closed) return closed;
  if (people === undefined && !cloudState().live) return '<p class="hint" role="status">Connecting to your account. Friends need an internet connection.</p>';
  if (problem) return empty("Friends couldn’t be loaded", esc(problem), '<button type="button" class="btn pri" data-friend="retry">Try again</button>');
  if (people === undefined) return '<p class="hint" role="status">Loading your friends…</p>';
  if (!people) return empty("Create a profile first", "Friends need a name to find and recognise you by. You choose what they can see.", '<button type="button" class="btn pri" id="friends-profile" data-friend="profile">Go to Profile</button>');
  const body = { people: peopleHtml, activity: activityHtml, ...(hideLevels() ? {} : { month: monthHtml }),
    watchlists: () => '<div class="fr-tab">' + invitesHtml(groups.invited.map(inviteCard)) + section("groups", "Shared watchlists", groupsPart(groups.joined), '<button type="button" class="btn sm pri" data-group="new">New shared watchlist</button>') + "</div>",
    challenges: () => '<div class="fr-tab">' + invitesHtml(races.invited.map(raceInviteCard)) + section("races", "Challenges", racesPart(current(races.joined)), '<button type="button" class="btn sm pri" data-race="new">New challenge</button>') + (raceNote ? "" : finishedHtml(races.joined)) + "</div>" };
  return pageTabs([["activity", "Activity"], ["people", "People", people.friends.length], ...(hideLevels() ? [] : [["month", "XP table"]]), ["watchlists", "Watchlists", groups.joined.length], ["challenges", "Challenges", current(races.joined).length]], body[tab] ? tab : "activity", "ftab", "Friends") + (pageNote ? hint(esc(pageNote)) : "") + (body[tab] || activityHtml)();
}
// Goes under the page's name.
export const friendsSummary = () => (!people ? "Find people and see what they share with you" : plural(people.friends.length, "friend") + (waiting ? " · " + waiting + (waitingCards().length ? " waiting for you" : " new") : ""));
function paintResults() {
  const box = $("#friend-results"), next = resultsHtml();
  if (box && box.innerHTML !== next) box.innerHTML = next;
}
// Reviews of titles the reader hasn't seen are covered.
function unseen() { const seen = seenCheck(raw()); return (t) => !seen(t); }
const feedChosen = () => !!(pick.kind || pick.person);
const allRows = () => feedRows(feed, pick.kind || !glance ? [] : glance.events.filter((e) => !pick.person || e.person === pick.person), feedEnd);
function paintFeed() {
  const box = $("#friend-feed");
  if (!box || !people) return;
  const covered = unseen(), mine = mineCheck(), tools = pageNote || (!feedChosen() && !feed?.length) ? "" : feedTools(pick, people.friends), all = feed ? allRows() : [], some = all.slice(0, shown);
  let next;
  if (!feed) next = '<p class="hint" role="status">' + (feedNote ? esc(feedNote) + '</p><p><button type="button" class="btn sm" data-friend="retry-feed">Try again</button>' : "Loading…") + "</p>";
  else if (!all.length) next = hint(feedChosen() ? "Nothing like that from the last year." : "Nothing from the last year yet. Viewings appear here when friends log them with a date and share their activity.");
  else next = feedHtml(some, { covered, mine: (t) => mineHtml(t, mine(t), wanted(t)), under: (x) => reviewActs(x.person.id, x.id), person: (e) => personOf(e.person, e.name) }) +
    (feedNote ? hint(esc(feedNote)) : "") + (all.length > shown || !feedEnd ? '<button type="button" class="btn sm profile-more" data-friend="feed">Show older</button>' : "");
  next = tools + next;
  // Compared with what was drawn, so an opened review stays open.
  if (box.drawn !== next) { box.innerHTML = box.drawn = next; void showMarks(box); }
  void markSeen(some);
}
// Likes and comments count as seen once their row has been on screen. They keep
// their mark until the page is read again. told: the newest one seen, by review.
const told = new Map();
const isNew = (e) => e.fresh && !(told.get(e.id) >= e.at);
const unread = () => [...new Set((glance?.events || []).filter(isNew).map((e) => e.id))];
async function markSeen(rows) {
  if (document.visibilityState === "hidden") return;
  const id = cloudState().accountId, last = new Map();
  for (const { event: e } of rows) if (e && isNew(e) && !(last.get(e.id) > e.at)) last.set(e.id, e.at);
  for (const [review, at] of last) told.set(review, at);
  for (const [review, at] of last) {
    try { await actOnReview(null, review, "seen", at); } catch { told.delete(review); continue; }
    if (id !== cloudState().accountId) return;
    if (!unread().includes(review)) setWaiting(waiting - 1);
  }
}
async function loadFeed(last) {
  const id = cloudState().accountId, turn = ++feedTurn, filter = { ...(pick.kind === "reviews" ? { reviews: true } : pick.kind ? { kind: pick.kind } : {}), ...(pick.person ? { person: pick.person } : {}) };
  try {
    let rows;
    // Before the PRO-2 SQL is run, the plain feed still works.
    try { rows = await readFeed(last, pageNote ? null : filter); }
    catch (e) { if (!needsPageSql(e)) throw e; pageNote = e.message; pick = noPick(); rows = await readFeed(last); }
    if (turn !== feedTurn || id !== cloudState().accountId) return;
    feed = last ? feed.concat(rows) : rows;
    feedEnd = rows.length < 30;
    feedNote = "";
    if (!last) shown = PART;
  } catch (e) { if (turn !== feedTurn) return; feedNote = e.message; }
  paintFeed();
}
async function loadGlance() {
  const id = cloudState().accountId;
  try {
    const next = await readGlance();
    if (id !== cloudState().accountId) return;
    glance = next;
    setWaiting(waitingCards().length + unread().length);
  } catch (e) { if (needsPageSql(e)) pageNote = e.message; }
  paint();
}
async function choose(next) {
  pick = { ...pick, ...next };
  const box = $("#friend-feed");
  box?.setAttribute("aria-busy", "true");
  // The chosen button lights up at once; the rows follow.
  box?.querySelectorAll("[data-feed]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.feed === pick.kind)));
  const from = document.activeElement?.id === "feed-person" ? "#feed-person" : '[data-feed="' + pick.kind + '"]';
  await loadFeed();
  box?.removeAttribute("aria-busy");
  if (!document.activeElement || document.activeElement === document.body) box?.querySelector(from)?.focus({ preventScroll: true });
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
  const onMonth = viewState.friendPage?.id === "month" && !!people && !hideLevels();
  // Opening the tab asks again, and keeps showing what it had.
  if (onMonth && !monthOpen) void loadMonth();
  monthOpen = onMonth;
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
// The tab a person's page was left on, for coming back from one of their challenges.
let left = null, lastKind = "";
function showPage({ kind, id, list }) {
  const back = lastKind === "race" && left?.id === id ? left.tab : undefined;
  lastKind = kind;
  const name = people?.friends.find((p) => p.id === id)?.name;
  if (kind === "group") return void showGroup(id, groups.joined.find((l) => l.id === id)?.name);
  if (kind === "race") return void showRace(id, races.joined.find((c) => c.id === id)?.name);
  redraw = null;
  void (kind === "compare" ? showPerson(id, name, "together") : kind === "list" ? showList(id, list, name) : showPerson(id, name, back));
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
  for (const id of ["#v-friends", "#p-friends"]) $(id)?.setAttribute("aria-label", "Friends" + (waiting ? ", " + label : ""));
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
    const before = changes, [next, sent, shared, dares] = await Promise.all([readPeople(), readRecommendations().then((rows) => ({ rows }), (e) => ({ rows: [], note: e.message })),
      readGroups().then((found) => ({ found }), (e) => ({ found: noGroups, note: e.message })),
      readChallenges().then((found) => ({ found }), (e) => ({ found: noGroups, note: e.message }))]);
    if (id !== cloudState().accountId || before !== changes) again = true;
    else { people = next; owner = id; recs = next ? sent.rows : []; recNote = next && sent.note || ""; groups = next ? shared.found : noGroups; groupNote = shared.note || ""; races = next ? dares.found : noGroups; raceNote = dares.note || ""; if (pick.person && !next?.friends.some((p) => p.id === pick.person)) pick = noPick(); setWaiting(next ? waitingCards().length + unread().length : 0); }
  } catch (e) { if (people === undefined) problem = e.message; }
  finally { reading = false; }
  if (again) return load();
  paint();
  if (!people?.friends.length || problem) { feed = undefined; glance = null; return; }
  readProfile().then((mine) => { if (mine && id === cloudState().accountId) { me = { photo: mine.photo, name: mine.display_name }; paint(); } }, () => {});
  await Promise.all([loadFeed(), loadGlance()]);
}
let drawn = null;
export function renderFriends(switching) {
  const page = viewState.friendPage, key = friendHash(page), was = drawn;
  if (!switching && key === drawn) return paint();
  drawn = key;
  painted = "";
  monthOpen = false;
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
    people = feed = undefined; feedNote = recNote = ""; recs = []; everything = false; groups = noGroups; groupNote = ""; races = noGroups; raceNote = ""; pick = noPick(); glance = null; table = null; pageNote = ""; me = { name: "You" }; told.clear(); forgetMarks(); found = null; words = searchNote = problem = ""; owner = accountId; checked = 0;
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
async function readRaces() {
  try { races = await readChallenges(); raceNote = ""; } catch (e) { raceNote = e.message; }
}
async function showPerson(id, name = "Profile", tab = "profile") {
  redraw = null;
  const counts = personStats(id).then((s) => ({ s }), () => ({ s: null }));
  const box = startPage("person-view", name, HOME), v = await fetchFor(box, HOME, name, () => viewPerson(id), () => showPerson(id, name, tab));
  if (!v) return;
  if (v.badges) v.badges = plainBadges(v.badges);
  const p = { id, name: v.name }, friend = v.connection === "friends", self = v.connection === "self", compares = friend, choices = { diary: freshChoices(), titles: freshChoices() };
  let s = null, c = null, cNote = "", me = null, reviews = null, end = true, browse = null;
  // Their Stats, by year; "" is all time. A message stands in for what couldn't be read.
  let year = null, told = new Map();
  const shared = () => racesWith({ id, name: v.name, first: firstName(v) }, races, raceNote);
  const match = () => (compares && !cNote ? (c ? (matchOf(c) === null ? null : matchOf(c) + "%") : "…") : null);
  box.innerHTML = personHead({ back: backLink(HOME), name: v.name, ...theirLevel(v, avatar(v, "huge")), sub: "@" + esc(v.username) + (friend && okDate(v.since) ? '<span class="pro-since"> · friends since ' + esc(fmtDate(okDate(v.since))) + "</span>" : ""), bio: esc(v.bio || ""),
    acts: (friend ? button("suggest", id, "Recommend a title", "", " pri") : CHOICES[v.connection]?.(p) || "") +
      (self ? "" : moreMenu("More about " + v.name, (friend ? button("remove", id, "Remove friend", v.name) : "") + button("block", id, "Block", v.name))) }) + '<div id="person-tabs"></div><div id="person-body"></div>';
  const body = box.querySelector("#person-body"), put = (el, next) => { if (el.drawn !== next) { el.innerHTML = el.drawn = next; return true; } };
  const talk = friend || self, opts = () => ({ open: true, covered: self ? null : unseen(), under: talk ? (a) => reviewActs(self ? null : id, a.id) : null, listHref: (l) => personHash(id, l) });
  const pages = {
    profile: () => profileOverview(v, s, { ...opts(), own: self, c, me, reviews }) + (v.favourites?.length || v.activity || v.watchlist?.length || v.lists?.length || v.badges?.length || v.stats || v.xp ? "" : statNote(friend ? esc(v.name) + " isn’t sharing anything else with friends." : "You may see more once you’re friends.")),
    reviews: () => reviewsTab(reviews, { ...opts(), more: !end }), lists: () => listLinks(v.lists, opts().listHref),
    watchlist: () => { const mine = mineCheck(); return watchlistTab(v, { open: true, more: true, under: self ? null : (t) => { const m = mine(t); return '<p class="pro-under">' + (m.seen ? "Seen by you" : m.saved ? "On yours too" : "") + "</p>"; } }); },
    badges: () => theirBadges(v.badges),
    challenges: () => shared().html,
    stats: () => { const x = told.get(year); return !x ? '<p class="hint" role="status">Loading stats…</p>' : x.error ? statNote(esc(x.error)) + '<button type="button" class="btn sm" data-again>Try again</button>' : levelPages(() => redraw?.())?.statsPage(x, { name: firstName(v), year }) ?? '<p class="hint" role="status">Loading stats…</p>'; },
    together: () => togetherTab(v, c, me, cNote),
  };
  const browsing = () => tab === "diary" || tab === "titles";
  const draw = () => {
    if (!box.isConnected) return;
    const tabs = personTabs(v, s, compares, compares ? shared().count : 0);
    if (!tabs.some(([k]) => k === tab)) tab = "profile";
    box.dataset.tab = tab;
    put(box.querySelector(".pro-stat-slot"), statStrip(v, s, match()));
    if (put(box.querySelector("#person-tabs"), personTabBar(tabs, tab, v.name))) showTab(box);
    if (browsing()) return browse?.draw();
    if (put(body, pages[tab]())) { settleStrips(body); void showMarks(body); }
  };
  const readStats = async () => {
    const which = year;
    if (told.get(which) && !told.get(which).error) return;
    told.delete(which);
    draw();
    try { told.set(which, (await personInsights(id, which)) || { error: NOT_THERE }); } catch (e) { told.set(which, { error: e.message }); }
    draw();
  };
  const open = (next) => {
    tab = next;
    left = { id, tab };
    browse = null;
    body.drawn = "";
    if (browsing()) {
      body.replaceChildren(document.createElement("div"));
      const part = tab;
      browse = mountTitles(body.firstChild, { part, choices: choices[part], unseen: !self, stats: () => s, read: (filter, skip) => personTitles(id, part, filter, skip), opts: () => {
        const mine = self ? null : mineCheck();
        return { open: true, person: id, talk, mine: mine && ((t) => { const m = mine(t); return mineHtml(t, m, wanted(t)); }) };
      } });
    }
    draw();
    if (tab === "stats") void readStats();
  };
  open(tab);
  settle(box);
  box.onchange = (ev) => {
    if (ev.target.id !== "ps-year") return;
    year = Number(ev.target.value) || null;
    void readStats().then(() => box.querySelector("#ps-year")?.focus({ preventScroll: true }));
  };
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
    if (ev.target.closest("[data-again]")) return void readStats();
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
    void readRaces().then(draw);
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
  box.innerHTML = hero({ back: [back[0], v.name], title: l.name || "Untitled list", sub: "By " + esc(v.name) + " · " + plural(l.count, "title"), acts: v.connection !== "self" && l.count ? copyButton(l) : "" }) + '<div class="profile-view">' + listBody(l, { open: true, more: true }) + "</div>";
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
  onReviewSeen(() => { if (unread().length) void again(); });
  el.addEventListener("click", async (ev) => {
    const thread = ev.target.closest("[data-thread]"), tab = ev.target.closest("[data-ftab]")?.dataset.ftab;
    if (thread) return void openThread(thread.dataset.person, thread.dataset.thread);
    if (tab) {
      goFriends(tab === "activity" ? null : { kind: "tab", id: tab });
      return el.querySelector('[data-ftab="' + tab + '"][aria-pressed]')?.focus({ preventScroll: true });
    }
    if (openTitle(ev)) return;
    const item = ev.target.closest("[data-news]"), kind = ev.target.closest("[data-feed]"), want = !onPage() && ev.target.closest("[data-want]");
    if (item) return void openThread(null, item.dataset.news);
    if (kind) return kind.dataset.feed === pick.kind ? undefined : void choose({ kind: kind.dataset.feed });
    if (want) {
      const box = $("#friend-feed"), at = [...box.querySelectorAll(".fr-row")].indexOf(want.closest(".fr-row"));
      if (addWl(candidateFromItem(JSON.parse(want.dataset.want)))) paintFeed();
      if (!want.isConnected) box.querySelectorAll(".fr-row")[at]?.querySelector(".fr-words button")?.focus({ preventScroll: true });
      return;
    }
    const b = ev.target.closest("[data-friend]"), action = b?.dataset.friend, id = b?.dataset.person;
    if (!b) return;
    if (action === "profile") return go("v-profile");
    if (action === "retry") { people = undefined; return void load(); }
    if (action === "retry-month") { table = null; paint(); return void loadMonth(); }
    if (action === "retry-feed") { feedNote = ""; paintFeed(); return void loadFeed(); }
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
      const had = $("#friend-feed").querySelectorAll(".fr-row").length;
      shown += PART;
      if (allRows().length < shown && !feedEnd) await loadFeed(feed.at(-1)); else paintFeed();
      $("#friend-feed")?.querySelectorAll(".fr-row")[had]?.querySelector("button")?.focus({ preventScroll: true });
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
  el.addEventListener("change", (ev) => { if (ev.target.id === "feed-person") void choose({ person: ev.target.value }); });
  el.addEventListener("keydown", (ev) => { if (ev.target.id === "friend-q" && ev.key === "Enter") void search(); });
  document.addEventListener("visibilitychange", () => void check());
}
