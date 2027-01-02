// Your profile and who can see each part of it. "View as" asks the
// database for the same answer another person would get.
import { badgeChoices, badgePart, badgesPage, shareOffer } from "../components/badges.js";
import { firstName } from "../components/profile-page.js";
import { popup, tool } from "../components/dialog.js";
import { backLink, hero, moreMenu, section, showHero, showTab } from "../components/page-hero.js";
import { listLinks, personHead, personTabBar, personTabs, profileOverview, reviewsTab, statStrip, watchlistTab } from "../components/profile-page.js";
import { avatar } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { PICKS, earnedBadges, pickKey, plainBadges, topBadges } from "../core/badges.js";
import { $, esc } from "../core/dom.js";
import { plural, today } from "../core/format.js";
import { all, libraryRows, newestFirst, raw, watchedTitles, wlAll } from "../core/library.js";
import { activeLibrary } from "../core/library-scope.js";
import { handpickedLists } from "../core/lists.js";
import { shrinkPhoto } from "../core/photo.js";
import { BIO, LEVELS, PARTS, PER_KIND, STARTING, cleanUsername, favouriteKey, levelOf, okUsername, pickable, shareable, suggestUsername } from "../core/profile.js";
import { readPreference, writePreference } from "../core/preference-store.js";
import { ownStats, pickTitles } from "../core/profile-titles.js";
import { pageScrollY, scrollPage } from "../core/page-scroll.js";
import { personHash, profileHash, routeHash } from "../core/routes.js";
import { ui, viewState } from "../core/state.js";
import { cloudState } from "../services/cloud-account.js";
import { canShareBadges, canShareLevel, deleteProfile, previewProfile, readProfile, saveProfile } from "../services/profile.js";
import { personInsights, personStats, readPeople } from "../services/friends.js";
import { syncNow } from "../services/sync.js";
import { statNote } from "../stats/charts.js";
import { picturesPart } from "../core/parts.js";
import { levelPages, libraryBadges, libraryXp } from "../features/badges.js";
import { levelHead } from "../components/level-ring.js";
import { theirLevel } from "../components/their-level.js";
import { hideLevels, levelFor, monthNow } from "../core/levels.js";
import { shareBadges } from "../features/shared-badges.js";
import { freshChoices, mountTitles } from "../features/profile-titles.js";
import { openThread, reviewActs, showMarks } from "../features/review-talk.js";
import { suggestionInfo } from "../features/suggestion-details.js";
import { goFriends, goProfile } from "../core/navigation.js";
import { openPerson } from "./friends.js";

// profile: undefined until read, null when there isn't one.
let profile, owner = "", problem = "", reading = false, painted = "";
// What the page is showing is in viewState.profilePage, which its address follows: a tab, your level, the
// sharing choices, or how someone else sees it. preview: who that is. friends: null until read.
// browse: the open diary or title list. drawn: the page shown last.
const STEP = 60;
let drawn = "", shown = STEP, preview = "", previewed = "", friends = null, choices, browse = null, browsed = null;
const fresh = () => { choices = { diary: freshChoices(), titles: freshChoices() }; };
fresh();
const button = (action, label, more = "") => '<button type="button" class="btn' + more + '" data-profile="' + action + '">' + label + "</button>";
const levels = (id, value, label) => '<select id="' + id + '" aria-label="' + esc(label) + '">' +
  LEVELS.map(([k, name]) => '<option value="' + k + '"' + (k === value ? " selected" : "") + ">" + name + "</option>").join("") + "</select>";
const row = (title, note, control) => '<div class="setrow"><div><b>' + title + "</b>" + (note ? '<p class="note">' + note + "</p>" : "") + "</div>" + control + "</div>";
const empty = (title, note, control) => '<div class="empty"><h2>' + title + "</h2><p>" + note + "</p>" + control + "</div>";
// Sharing badges needs the BADGE-2 SQL and a level the XP-3 SQL. The rest of the page doesn't.
const parts = () => PARTS.filter(([key]) => (key !== "badges" || canShareBadges()) && (key !== "level" || canShareLevel()));
const OFFERED = "badgeOffer", STATS_OFFERED = "statsOffer", LEVEL_OFFERED = "levelOffer";
const SEEN = { me: "Only you can see your level.", friends: "Friends can see your level", everyone: "Everyone on Stubs can see your level" };
function levelHtml() {
  const draw = levelPages(paint), xp = libraryXp(), who = levelOf(profile.sharing, "level");
  return draw ? draw.levelPage(xp, levelFor(xp.total), monthNow(), SEEN[who] + (who === "me" ? "" : ", worked out without anything you’ve hidden from friends.")) : statNote("This page needs a connection the first time you open it.");
}
// Your Stats tab is the one friends get, asked for in the same way, so it can't show
// more or less than theirs. By year; null is all time.
let year = null, told = new Map();
const statsShared = () => levelOf(profile.sharing, "stats") !== "me";
function ownStatsTab() {
  if (!statsShared()) return empty("Your stats are private", "Friends can’t see any stats for you yet. Share them, and you’ll see here exactly what they see.", button("stats-share", "Share with friends", " pri"));
  const x = told.get(year);
  if (!x || x.waiting) return '<p class="hint" role="status">Loading stats…</p>';
  if (x.error) return statNote(esc(x.error)) + button("stats-again", "Try again", " sm");
  const draw = levelPages(paint);
  if (!draw) return '<p class="hint" role="status">Loading stats…</p>';
  return '<p class="hint ps-own">' + (levelOf(profile.sharing, "stats") === "everyone" ? "This is what everyone on Stubs sees." : "This is what your friends see.") + " Private viewings aren’t counted, so <a class=\"part-link\" href=\"#/stats\">your full Stats</a> can show more.</p>" + draw.statsPage(x, { name: firstName({ name: profile.display_name, username: profile.username }), year });
}
async function readStats(byHand) {
  const which = year, into = told;
  into.set(which, { waiting: true });
  let x;
  try { x = (await personInsights(profile.public_id, which)) || { error: "Your stats couldn’t be loaded." }; } catch (e) { x = { error: e.message }; }
  into.set(which, x);
  if (into !== told) return;
  paint();
  // The menu is redrawn with the page, so someone using the keyboard keeps their place.
  if (byHand && which === year) $("#ps-year")?.focus({ preventScroll: true });
}
const waysIn = () => cloudState().signedIn && activeLibrary;

function sharingHtml() {
  const lists = handpickedLists(), shared = lists.filter((l) => levelOf(profile.lists, l.id) !== "me").length;
  return '<section class="panel setsec" aria-label="Who can see what"><p class="hint">Changes apply at once. Your name, username, photo and bio can be seen by everyone on Stubs.</p>' +
    parts().map(([key, title, note]) => row(title, note, levels("share-" + key, levelOf(profile.sharing, key), title))).join("") +
    row("Which viewings", profile.shared_from ? "Viewings dated earlier, or with no date, stay private." : canShareBadges() ? "Applies to activity, ratings, reviews, badges, stats and your level." : "Applies to activity, ratings and reviews.",
      '<div class="profile-dates"><select id="share-when" aria-label="Which viewings"><option value="all">All dates</option><option value="from"' + (profile.shared_from ? " selected" : "") + ">From a date</option></select>" +
      (profile.shared_from ? '<input type="date" id="share-from" aria-label="Share viewings from" value="' + esc(profile.shared_from) + '">' : "") + "</div>") +
    '<label class="switch"><span>Let people find me by searching</span><input type="checkbox" id="share-find"' + (profile.findable ? " checked" : "") + "></label>" +
    (lists.length ? '<details class="cloud-advanced" id="share-lists"><summary>Lists · ' + (shared ? shared + " shared" : "none shared") + '</summary><p class="hint">Sharing a list includes its name, description and titles. Smart Lists can’t be shared yet.</p>' +
      lists.map((l, i) => row(esc(l.name), plural(l.items.length, "title", "titles"), (levelOf(profile.lists, l.id) === "me" ? "" : '<button type="button" class="btn sm" data-profile="link" data-list="' + esc(l.id) + '" aria-label="' + esc("Copy link: " + l.name) + '">Copy link</button>') +
        levels("share-list-" + i, levelOf(profile.lists, l.id), l.name).replace("<select ", '<select data-list="' + esc(l.id) + '" '))).join("") + "</details>" : "") +
    '<p class="hint profile-never">Never shared: your email address, notes, guided reflections, tags, detailed scores and any viewing hidden from friends.</p></section>';
}
function html() {
  const s = cloudState();
  if (!s.supported || !s.config) return empty("Profiles need an account", "Accounts aren’t available in this copy of Stubs. Your diary works without one.", "");
  if (!s.signedIn) return empty("Create a profile", "Sign in to your account to set up a profile and choose what friends can see.", '<button type="button" class="btn pri" data-act="welcome-signin">Sign in</button>');
  if (!activeLibrary) return empty("Open your account library", "A profile shares titles from the library in your account. This device’s own library is open at the moment.", '<button type="button" class="btn pri" data-act="welcome-open">Open account library</button>');
  if (profile === undefined && !s.live) return '<p class="hint" role="status">Connecting to your account. Your profile needs an internet connection.</p>';
  if (problem) return empty("Your profile couldn’t be loaded", esc(problem), button("retry", "Try again", " pri"));
  if (profile === undefined) return '<p class="hint" role="status">Loading your profile…</p>';
  if (!profile) return empty("Create your profile", "Choose a name, then decide who can see each part of your library. Nothing is shared until you do.", button("create", "Create profile", " pri"));
  return page();
}
// Everything here comes from this device's library, so it is all of it, private
// viewings included. What others get is behind "Preview as a friend".
let worked = null;
function ownPage() {
  const source = libraryRows();
  if (worked?.source === source && worked.profile === profile) return worked;
  const library = all(), logs = library.filter((e) => e.watched).sort(newestFirst), written = library.filter((e) => e.review.trim()).sort(newestFirst), titles = watchedTitles(library), rated = library.filter((e) => e.rating > 0);
  const known = new Map(pickable(raw()).map((t) => [t.key, t])), favourites = profile.favourites.map((f) => known.get(favouriteKey(f))).filter(Boolean), wishes = wlAll().sort((a, b) => b.added - a.added);
  const lists = handpickedLists().map((l) => ({ id: l.id, name: l.name, count: l.items.length, items: l.items.slice(0, 3), franchise: l.franchise }));
  worked = { source, profile, badges: libraryBadges(), logs, written, titles, missing: profile.favourites.length - favourites.length, s: ownStats(library, titles),
    v: { username: profile.username, name: profile.display_name, photo: profile.photo, favourites, watched: titles.length, reviewed: written.length, average: rated.length ? rated.reduce((a, e) => a + e.rating, 0) / rated.length : null, activity: logs, watchlist: wishes, saved: wishes.length, lists } };
  return worked;
}
const LOCK = '<span class="pro-lock"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>Only you</span>';
const BACK = backLink([profileHash(), "Your profile"]);
const facesHtml = () => '<div class="pro-faces">' + friends.slice(0, 7).map((p) => '<button type="button" class="face-link" data-face="' + esc(p.id) + '" title="' + esc(p.name) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '">' + avatar(p) + "</button>").join("") + "</div>";
function page() {
  let tab = viewState.profilePage || "profile";
  if (tab === "sharing") return hero({ back: BACK, title: "Who can see what" }) + '<div class="setpage pro-sharing">' + sharingHtml() + '<section class="panel setsec">' + row("See what others see", "Your page exactly as a friend, or anyone else on Stubs, gets it.", button("view", "Preview")) + row("Remove profile", "Removes your profile, friends and every choice on this page. Your library isn’t touched.", button("remove", "Remove", " dng")) + "</section></div>";
  if (tab === "level" && !hideLevels()) return hero({ back: BACK, title: "Your level" }) + levelHtml();
  if (tab === "preview") return hero({ back: BACK, title: "How others see you" }) +
    '<div class="frow" role="group" aria-label="View as"><button type="button" class="chip" data-as="friend" aria-pressed="' + (preview === "friend") + '">A friend</button><button type="button" class="chip" data-as="member" aria-pressed="' + (preview === "member") + '">Anyone else on Stubs</button></div><div id="view-as" aria-live="polite">' + previewed + "</div>";
  const { v, s, written, missing } = ownPage(), own = earnedBadges(ownPage().badges), count = own.length, tabs = personTabs({ ...v, own: true, badges: count, stats: canShareBadges() }, s, false), locked = (k) => (levelOf(profile.sharing, k) === "me" ? LOCK : "");
  if (!tabs.some(([k]) => k === tab)) { tab = "profile"; viewState.profilePage = ""; }
  const opts = { open: "own", own: true, reviews: written, under: (a) => reviewActs(null, a.id), listHref: (id) => routeHash("lists", { id, ...(v.lists.find((l) => l.id === id)?.franchise ? { franchise: true } : { custom: true }) }) };
  // One question at a time.
  const unasked = (key, pref) => canShareBadges() && levelOf(profile.sharing, key) === "me" && !readPreference(pref, false);
  const offer = canShareBadges() && count && levelOf(profile.sharing, "badges") === "me" && !readPreference(OFFERED, false);
  const body = {
    profile: () => profileOverview(v, s, { ...opts, tags: { favourites: locked("favourites"), activity: locked("activity"), reviews: locked("activity") || locked("reviews"), watchlist: locked("watchlist") },
      change: '<button type="button" class="part-link" data-profile="favourites" aria-label="' + (v.favourites.length ? "Change top picks" : "Choose top picks") + '">' + (v.favourites.length ? "Change" : "Choose") + "</button>",
      hint: v.favourites.length || missing ? (missing ? '<p class="note">' + plural(missing, "pick isn’t", "picks aren’t") + " shown, because the title is private or no longer in your library.</p>" : "") : '<p class="hint">Pick up to four films and four shows.</p>',
      badges: section("badges", "Badges", badgePart(own, profile.badge_picks) + (offer ? shareOffer("badges") : v.watched && unasked("stats", STATS_OFFERED) ? shareOffer("stats") : v.watched && canShareLevel() && !hideLevels() && unasked("level", LEVEL_OFFERED) ? shareOffer("level") : ""), (canShareBadges() ? locked("badges") : LOCK) + '<button type="button" class="part-link" data-tab="badges" aria-label="All badges">All' + (count ? " " + count : "") + "</button>"),
      people: friends?.length ? facesHtml() : "", peopleSide: friends?.length ? '<button type="button" class="part-link" data-profile="friends" aria-label="All your friends">' + friends.length + "</button>" : "" }),
    stats: ownStatsTab,
    badges: () => badgesPage(ownPage().badges, canShareBadges() && count ? button("badges-pick", "Choose the six on your profile") : ""),
    reviews: () => reviewsTab(written.slice(0, shown), { ...opts, more: written.length > shown }),
    watchlist: () => watchlistTab({ watchlist: v.watchlist.slice(0, shown), saved: v.saved }, { open: "own", more: true }),
    lists: () => listLinks(v.lists, opts.listHref),
  };
  const face = avatar(v, "huge");
  return personHead({ name: profile.display_name, ...(hideLevels() ? { face } : levelHead(levelFor(libraryXp().total), face)), sub: "@" + esc(profile.username) + (friends?.length ? '<span class="pro-since"> · ' + plural(friends.length, "friend", "friends") + "</span>" : ""), bio: esc(profile.bio), stats: statStrip(v, s),
    acts: button("edit", "Edit profile", " sm pri") + button("sharing", "Who can see what", " sm") + moreMenu("More for your profile", button("link", "Copy link", " sm") + button("view", "Preview as a friend", " sm")) }).replace("<header ", '<header data-tab="' + tab + '" ') +
    personTabBar(tabs, tab, "Your profile") + '<div id="profile-body">' + (body[tab]?.() || "") + "</div>";
}
// Whichever of your own viewings or titles the choices on the page ask for.
async function readOwn(part, filter, skip) {
  const { logs, titles } = ownPage(), found = pickTitles(part === "diary" ? logs : titles, filter);
  return { total: found.length, rows: found.slice(skip, skip + 60) };
}
function paint() {
  if (ui.view !== "profile") return;
  if (viewState.profilePage !== "preview") preview = previewed = "";
  const el = $("#profile"), next = html(), tab = viewState.profilePage || "profile", held = el.contains(document.activeElement);
  showHero(next.startsWith("<header "));
  const same = next === painted && el.firstChild, focus = held ? document.activeElement.id : "", open = $("#share-lists")?.open;
  if (!same) {
    el.innerHTML = painted = next;
    browse = null;
    showTab(el);
    if (open && $("#share-lists")) $("#share-lists").open = true;
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
    // What was pressed can be gone, so reading carries on from the heading.
    if (held && document.activeElement === document.body) el.querySelector("h1")?.focus({ preventScroll: true });
    void showMarks(el);
  }
  if (tab === "preview" && profile && !preview) return void look("friend");
  const box = $("#profile-body");
  if (box && tab === "stats" && statsShared() && !told.has(year)) void readStats();
  if (!box || (tab !== "diary" && tab !== "titles")) return;
  if (!browse) { const part = tab; browse = mountTitles(box, { part, choices: choices[part], stats: () => ownPage().s, read: (f, skip) => readOwn(part, f, skip), opts: () => ({ open: "own", person: "", talk: cloudState().live }) }); }
  else if (browsed !== libraryRows()) void browse.again();
  browsed = libraryRows();
}
async function load() {
  if (reading) return;
  if (!waysIn()) return paint();
  // Not connected yet: profileAccountChanged tries again once it is.
  if (!cloudState().live) return paint();
  reading = true;
  problem = "";
  const id = cloudState().accountId, before = saves;
  paint();
  try {
    const found = await readProfile();
    if (id === cloudState().accountId && saves === before) { profile = found; owner = id; }
  } catch (e) { if (profile === undefined) problem = e.message; }
  finally { reading = false; }
  paint();
  // Only the faces come from here, so the page does without them if it has to.
  if (profile) readPeople().then((all) => { if (all && id === cloudState().accountId) { friends = all.friends; paint(); } }, () => {});
}
export function renderProfile(switching) {
  if (switching) { year = null; told = new Map(); preview = ""; shown = STEP; painted = ""; fresh(); }
  else if (drawn !== viewState.profilePage) {
    shown = STEP;
    // Opening the tab asks again, as something may have been logged since.
    if (viewState.profilePage === "stats") told = new Map();
  }
  drawn = viewState.profilePage;
  if (switching) void load(); else paint();
}
// The messages about a new badge and about XP lead here.
export const hasBadgePage = () => !!(waysIn() && profile !== null);
function openPage(page) {
  goProfile(page);
  $("#profile h1")?.focus({ preventScroll: true });
}
export const openBadges = () => openPage("badges"), openLevel = () => openPage("level");
// Signing in, signing out or reconnecting.
export function profileAccountChanged() {
  const { accountId, live } = cloudState();
  if (owner && accountId !== owner) { profile = undefined; friends = null; owner = ""; year = null; told = new Map(); }
  if (ui.view !== "profile") return;
  if (live && waysIn() && profile === undefined) void load(); else paint();
}

/* ---------- saving ---------- */
// One at a time, in order, so a slow earlier choice can't undo a later one.
let queue = Promise.resolve(), saves = 0, unsaved = 0;
function save(changes) {
  saves++;
  const work = queue.then(async () => { profile = await saveProfile(changes); owner = cloudState().accountId; });
  queue = work.catch(() => {});
  return work;
}
async function choose(changes) {
  unsaved++;
  try {
    await save(changes);
    toast("Saved.");
    if (changes.sharing?.badges) writePreference(OFFERED, true);
    if (changes.sharing?.stats) writePreference(STATS_OFFERED, true);
    if (changes.sharing?.level) writePreference(LEVEL_OFFERED, true);
    if (changes.sharing || "shared_from" in changes) told = new Map();
    if (changes.sharing || changes.lists || "shared_from" in changes) void shareBadges(true);
  }
  catch (e) { toast(e.message); }
  // Put the page back to what the account really has, once every choice is in.
  if (--unsaved) return;
  painted = "";
  paint();
}

/* ---------- windows ---------- */
const field = (id, label, control, note = "") => '<div class="f"><label for="' + id + '">' + label + "</label>" + control + (note ? '<p class="note" id="' + id + '-n">' + note + "</p>" : "") + "</div>";
function editPanel() {
  const creating = !profile, p = profile || { display_name: "", username: "", bio: "", photo: null };
  let photo = p.photo, touched = !creating;
  const { ratings, reviews } = shareable(all());
  popup(creating ? "Create your profile" : "Edit profile", '<form id="profile-form">' +
    '<div class="profile-photo"><span id="pf-face"></span><div><label class="btn" for="pf-photo">Choose photo</label><input type="file" id="pf-photo" class="sr" accept="image/*"> <button type="button" class="btn" id="pf-clear">Remove photo</button><p class="note">Made small on this device before it is saved.</p></div></div>' +
    field("pf-name", "Name", '<input type="text" id="pf-name" required maxlength="50" autocomplete="name" value="' + esc(p.display_name) + '">') +
    field("pf-user", "Username", '<input type="text" id="pf-user" required maxlength="21" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="pf-user-n" value="' + esc(p.username) + '">', "3 to 20 letters, numbers or underscores." + (creating ? "" : " Your old username becomes free for someone else.")) +
    field("pf-bio", "Bio", '<textarea id="pf-bio" rows="3" maxlength="' + BIO + '">' + esc(p.bio) + "</textarea>") +
    '<p class="note">Everyone on Stubs can see these.</p>' +
    (creating ? "<h3>Who can see the rest</h3>" + parts().map(([key, title, note]) => row(title, note, levels("pf-" + key, key === "stats" && !canShareLevel() ? "me" : STARTING[key], title))).join("") +
      '<fieldset class="profile-when"><legend>Which viewings</legend><label><input type="radio" name="pf-when" value="all" checked> <span>All of them, including ' + plural(ratings, "rating", "ratings") + " and " + plural(reviews, "review", "reviews") + ' you’ve already written</span></label><label><input type="radio" name="pf-when" value="from"> <span>Only viewings dated from today</span></label></fieldset>' +
      '<p class="note">Lists start as Only me. You can change all of this later, and mark any single viewing as private.</p>' : "") +
    '<p class="note err" id="pf-note" role="alert"></p><div class="act-row"><button type="button" class="btn" id="pf-cancel">Cancel</button><button type="submit" class="btn pri">' + (creating ? "Create profile" : "Save") + '</button></div></form>');
  const at = (id) => tool.querySelector("#" + id), form = at("profile-form"), note = at("pf-note");
  const face = () => { at("pf-face").innerHTML = avatar({ photo, name: at("pf-name").value || at("pf-user").value }, "big"); at("pf-clear").hidden = !photo; };
  face();
  at("pf-user").oninput = () => { touched = true; at("pf-user").setCustomValidity(""); };
  at("pf-name").oninput = () => { if (!touched) at("pf-user").value = suggestUsername(at("pf-name").value); if (!photo) face(); };
  at("pf-clear").onclick = () => { photo = null; face(); at("pf-photo").focus(); };
  at("pf-cancel").onclick = () => tool.close();
  at("pf-photo").onchange = async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    note.textContent = "";
    try { const made = await shrinkPhoto(file); if (form.isConnected) { photo = made; face(); } }
    catch (e) { if (form.isConnected) note.textContent = e.message; }
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const username = cleanUsername(at("pf-user").value);
    if (!okUsername(username)) {
      at("pf-user").setCustomValidity("Use 3 to 20 letters, numbers or underscores.");
      return at("pf-user").reportValidity();
    }
    // Anything left out is private, so this also works before the STAT-4 SQL is run.
    const changes = { username, name: at("pf-name").value.trim(), bio: at("pf-bio").value.trim(), photo };
    if (creating) {
      changes.sharing = Object.fromEntries(parts().map(([key]) => [key, at("pf-" + key).value]));
      if (!canShareLevel() && changes.sharing.stats === "me") delete changes.sharing.stats;
      changes.shared_from = form.querySelector('[name="pf-when"]:checked').value === "from" ? today() : null;
    }
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    note.textContent = "";
    try { await save(changes); }
    catch (e) {
      submit.disabled = false;
      note.textContent = e.message;
      return;
    }
    if (creating) {
      // They have just chosen, so the page doesn't ask again.
      if (canShareLevel()) for (const key of [OFFERED, STATS_OFFERED, LEVEL_OFFERED]) writePreference(key, true);
      void shareBadges(true);
    }
    if (form.isConnected) tool.close();
    toast(creating ? "Profile created." : "Profile saved.");
    paint();
  };
}
function favouritesPanel() {
  const titles = pickable(raw()), known = new Map(titles.map((t) => [t.key, t]));
  let chosen = profile.favourites.map(favouriteKey).filter((k) => known.has(k));
  popup("Choose top picks", '<div id="pick-now"></div><input type="search" id="pick-find" placeholder="Search your watched titles" aria-label="Search your watched titles"><div id="pick-list" class="profile-picks"></div>' +
    '<p class="note">Titles need a TMDB link to appear here. Viewings hidden from friends are left out.</p><p class="note err" id="pick-note" role="alert"></p><div class="act-row"><button type="button" class="btn" id="pick-cancel">Cancel</button><button type="button" class="btn pri" id="pick-save">Save top picks</button></div>');
  const at = (id) => tool.querySelector("#" + id), list = at("pick-list"), note = at("pick-note");
  const of = (kind) => chosen.filter((k) => known.get(k).kind === kind).length;
  const draw = () => {
    const words = at("pick-find").value.trim().toLowerCase();
    const found = [...chosen.map((k) => known.get(k)), ...titles.filter((t) => !chosen.includes(t.key))].filter((t) => t.title.toLowerCase().includes(words)).slice(0, 40);
    at("pick-now").innerHTML = '<p class="hint" role="status">' + of("film") + " of " + PER_KIND + " films · " + of("tv") + " of " + PER_KIND + " shows</p>";
    list.innerHTML = found.map((t) => '<button type="button" class="tool-row" data-pick="' + esc(t.key) + '" aria-pressed="' + chosen.includes(t.key) + '">' +
      (t.po ? '<img class="tiny" alt="" loading="lazy" src="' + IMG + "w92" + t.po + '">' : "") + "<span>" + esc(t.title) + "<small>" + (t.kind === "tv" ? "TV" : "Film") + (t.year ? " · " + t.year : "") + '</small></span><span class="pick-mark" aria-hidden="true">' + (chosen.includes(t.key) ? "✓" : "+") + "</span></button>").join("") ||
      statNote(titles.length ? "No watched titles match." : "Log a title first, then come back.");
  };
  draw();
  at("pick-find").oninput = draw;
  list.onclick = (ev) => {
    const key = ev.target.closest("[data-pick]")?.dataset.pick;
    if (!key) return;
    note.textContent = "";
    if (chosen.includes(key)) chosen = chosen.filter((k) => k !== key);
    else if (of(known.get(key).kind) >= PER_KIND) { note.textContent = "Remove one first. There’s room for " + PER_KIND + (known.get(key).kind === "tv" ? " shows." : " films."); return; }
    else chosen.push(key);
    const top = list.scrollTop;
    draw();
    list.scrollTop = top;
    list.querySelector('[data-pick="' + CSS.escape(key) + '"]')?.focus({ preventScroll: true });
  };
  at("pick-cancel").onclick = () => tool.close();
  at("pick-save").onclick = async (ev) => {
    ev.target.disabled = true;
    try { await save({ favourites: chosen.map((k) => ({ kind: known.get(k).kind, tmdb: known.get(k).tmdb })) }); }
    catch (e) { ev.target.disabled = false; note.textContent = e.message; return; }
    if (list.isConnected) tool.close();
    toast("Top picks saved.");
    paint();
  };
}
function badgesPanel() {
  const top = topBadges(earnedBadges(ownPage().badges));
  let chosen = (profile.badge_picks || []).filter((k) => top.some((b) => pickKey(b) === k));
  popup("Choose six badges", '<p class="hint" id="pick-now" role="status"></p><div id="pick-list">' + badgeChoices(top, chosen) + '</div><p class="note err" id="pick-note" role="alert"></p><div class="act-row"><button type="button" class="btn" id="pick-cancel">Cancel</button><button type="button" class="btn pri" id="pick-save">Save badges</button></div>');
  const at = (id) => tool.querySelector("#" + id), list = at("pick-list"), note = at("pick-note");
  const count = () => { at("pick-now").textContent = chosen.length ? chosen.length + " of " + PICKS + " chosen. They appear in the order you choose them." : "None chosen, so your newest six are shown."; };
  count();
  list.onclick = (ev) => {
    const b = ev.target.closest("[data-pick]"), key = b?.dataset.pick;
    if (!key) return;
    note.textContent = "";
    if (chosen.includes(key)) chosen = chosen.filter((k) => k !== key);
    else if (chosen.length >= PICKS) { note.textContent = "Remove one first. There’s room for six."; return; }
    else chosen.push(key);
    b.setAttribute("aria-pressed", chosen.includes(key));
    count();
  };
  at("pick-cancel").onclick = () => tool.close();
  at("pick-save").onclick = async (ev) => {
    ev.target.disabled = true;
    try { await save({ badge_picks: chosen }); }
    catch (e) { ev.target.disabled = false; note.textContent = e.message; return; }
    if (list.isConnected) tool.close();
    toast("Badges saved.");
    paint();
  };
}
async function look(as) {
  preview = as;
  previewed = statNote("Loading…");
  paint();
  // Changes made a moment ago should be in what is shown.
  await Promise.race([syncNow().catch(() => {}), new Promise((done) => setTimeout(done, 4000))]);
  await Promise.race([shareBadges(true), new Promise((done) => setTimeout(done, 4000))]);
  if (preview !== as) return;
  let next;
  try {
    // Without the PRO-1 SQL the charts are missing and the rest still shows.
    const [v, s, x] = await Promise.all([previewProfile(as === "friend"), personStats(profile.public_id, as !== "friend").catch(() => null), personInsights(profile.public_id, null, as !== "friend").catch(() => null)]);
    if (v?.badges) v.badges = plainBadges(v.badges);
    const draw = x && (await picturesPart().catch(() => null));
    if (preview !== as) return;
    next = v ? '<div class="pro-preview">' + personHead({ name: v.name, ...theirLevel(v, avatar(v, "huge")), sub: "@" + esc(v.username), bio: esc(v.bio || ""), stats: statStrip(v, s) }).replaceAll("header", "div").replace("<h1", "<h2").replace("</h1>", "</h2>") + "</div>" + profileOverview(v, s, { fixed: true }) + (draw ? '<h2 class="ps-title">Your stats</h2>' + draw.statsPage(x, { name: firstName(v), fixed: true }) : "") : statNote("You don’t have a profile.");
  }
  catch (e) { next = statNote(esc(e.message)); }
  if (preview !== as) return;
  previewed = next;
  paint();
}
function removePanel() {
  popup("Remove your profile?", statNote("This removes your name, username, photo, bio, top picks and every sharing choice, ends your friendships and requests, and deletes shared watchlists and challenges you own and your likes and comments. Your library stays exactly as it is. Someone else could then take @" + esc(profile.username) + ".") +
    '<p class="note err" id="remove-note" role="alert"></p><div class="act-row"><button type="button" class="btn" id="remove-no">Cancel</button><button type="button" class="btn dng" id="remove-yes">Remove profile</button></div>');
  tool.querySelector("#remove-no").onclick = () => tool.close();
  tool.querySelector("#remove-yes").onclick = async (ev) => {
    const note = tool.querySelector("#remove-note");
    ev.target.disabled = true;
    try { await queue; await deleteProfile(); }
    catch (e) { ev.target.disabled = false; note.textContent = e.message; return; }
    profile = null;
    if (note.isConnected) tool.close();
    toast("Profile removed.");
    paint();
  };
}
async function copyLink(list) {
  const url = location.href.split(/[?#]/)[0] + personHash(profile.public_id, list);
  const who = !list ? "Anyone signed in to Stubs can open it." : levelOf(profile.lists, list) === "friends" ? "Only your friends can open it." : "Anyone signed in to Stubs can open it.";
  try { await navigator.clipboard.writeText(url); toast("Link copied. " + who); }
  catch {
    popup("Copy this link", '<input type="text" id="link-text" readonly aria-label="Link" value="' + esc(url) + '">' + statNote(who));
    tool.querySelector("#link-text").select();
  }
}
export function initProfile() {
  const el = $("#profile");
  el.addEventListener("click", (ev) => {
    const on = (name) => ev.target.closest("[data-" + name + "]"), b = on("profile"), action = b?.dataset.profile, as = on("as"), to = ev.target.closest("button[data-tab]"), open = on("title"), thread = on("thread"), face = on("face");
    if (open) return suggestionInfo(JSON.parse(open.dataset.title), { feedback: false });
    if (thread) return void openThread(null, thread.dataset.thread);
    if (face) return openPerson(face.dataset.face);
    if (as) return void look(as.dataset.as);
    if (on("more")) { shown += STEP; return paint(); }
    if (to) {
      const tab = to.dataset.tab, top = pageScrollY(), strip = !!to.closest(".page-tabs");
      goProfile(tab === "profile" ? "" : tab);
      el.querySelector('.page-tabs [data-tab="' + tab + '"]')?.focus({ preventScroll: true });
      if (strip) scrollPage(top);
      return;
    }
    if (action === "link") return void copyLink(b.dataset.list || "");
    ({ create: editPanel, edit: editPanel, favourites: favouritesPanel, sharing: () => openPage("sharing"), level: openLevel, "badges-pick": badgesPanel, "badges-share": () => choose({ sharing: { badges: "friends" } }), "badges-keep": () => { writePreference(OFFERED, true); paint(); },
      "stats-share": () => choose({ sharing: { stats: "friends" } }), "level-share": () => choose({ sharing: { level: "friends" } }), "level-keep": () => { writePreference(LEVEL_OFFERED, true); paint(); }, "stats-again": () => { told = new Map(); paint(); }, "stats-keep": () => { writePreference(STATS_OFFERED, true); paint(); }, view: () => openPage("preview"), friends: () => goFriends({ kind: "tab", id: "people" }), remove: removePanel, retry: () => { profile = undefined; void load(); } })[action]?.();
  });
  el.addEventListener("change", (ev) => {
    const { id, value, dataset } = ev.target;
    if (id === "ps-year") { year = Number(value) || null; if (!told.has(year)) void readStats(true); paint(); return void $("#ps-year")?.focus({ preventScroll: true }); }
    if (dataset.list) return void choose({ lists: { [dataset.list]: value } });
    if (id === "share-find") return void choose({ findable: ev.target.checked });
    if (id === "share-when") return void choose({ shared_from: value === "from" ? today() : null });
    if (id === "share-from") return value ? void choose({ shared_from: value }) : (painted = "", paint());
    const part = PARTS.find(([key]) => id === "share-" + key)?.[0];
    if (part) void choose({ sharing: { [part]: value } });
  });
}
