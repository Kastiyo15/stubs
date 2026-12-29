// Your profile and who can see each part of it. "View as" asks the
// database for the same answer another person would get.
import { popup, tool } from "../components/dialog.js";
import { avatar, posterRow, profileHead, profileView } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { today } from "../core/format.js";
import { all, raw } from "../core/library.js";
import { activeLibrary } from "../core/library-scope.js";
import { handpickedLists } from "../core/lists.js";
import { shrinkPhoto } from "../core/photo.js";
import { BIO, LEVELS, PARTS, PER_KIND, STARTING, cleanUsername, favouriteKey, levelOf, okUsername, pickable, shareable, suggestUsername } from "../core/profile.js";
import { personHash } from "../core/routes.js";
import { ui } from "../core/state.js";
import { cloudState } from "../services/cloud-account.js";
import { deleteProfile, previewProfile, readProfile, saveProfile } from "../services/profile.js";
import { syncNow } from "../services/sync.js";
import { statNote } from "../stats/charts.js";

// profile: undefined until read, null when there isn't one.
let profile, owner = "", problem = "", reading = false, painted = "";
const button = (action, label, more = "") => '<button type="button" class="btn' + more + '" data-profile="' + action + '">' + label + "</button>";
const levels = (id, value, label) => '<select id="' + id + '" aria-label="' + esc(label) + '">' +
  LEVELS.map(([k, name]) => '<option value="' + k + '"' + (k === value ? " selected" : "") + ">" + name + "</option>").join("") + "</select>";
const row = (title, note, control) => '<div class="setrow"><div><b>' + title + "</b>" + (note ? '<p class="note">' + note + "</p>" : "") + "</div>" + control + "</div>";
const empty = (title, note, control) => '<div class="empty"><h2>' + title + "</h2><p>" + note + "</p>" + control + "</div>";
const n = (count, one, many) => count.toLocaleString() + " " + (count === 1 ? one : many);
const waysIn = () => cloudState().signedIn && activeLibrary;

function favouritesHtml() {
  const known = new Map(pickable(raw()).map((t) => [t.key, t]));
  const chosen = profile.favourites.map((f) => known.get(favouriteKey(f))).filter(Boolean);
  const missing = profile.favourites.length - chosen.length;
  return '<section class="panel setsec" aria-labelledby="p-fav"><h2 id="p-fav">Favourites on your profile</h2>' +
    (chosen.length ? ["film", "tv"].map((kind) => posterRow(chosen.filter((t) => t.kind === kind))).join("") : '<p class="hint">Pick up to four films and four shows.</p>') +
    (missing ? '<p class="note">' + n(missing, "favourite isn’t", "favourites aren’t") + " shown, because the title is private or no longer in your library.</p>" : "") +
    button("favourites", chosen.length ? "Change favourites" : "Choose favourites") + "</section>";
}
function sharingHtml() {
  const lists = handpickedLists(), shared = lists.filter((l) => levelOf(profile.lists, l.id) !== "me").length;
  return '<section class="panel setsec" aria-labelledby="p-share"><h2 id="p-share">Who can see what</h2><p class="hint">Changes apply at once. Your name, username, photo and bio can be seen by everyone on Stubs.</p>' +
    PARTS.map(([key, title, note]) => row(title, note, levels("share-" + key, levelOf(profile.sharing, key), title))).join("") +
    row("Which viewings", profile.shared_from ? "Viewings dated earlier, or with no date, stay private." : "Applies to activity, ratings and reviews.",
      '<div class="profile-dates"><select id="share-when" aria-label="Which viewings"><option value="all">All dates</option><option value="from"' + (profile.shared_from ? " selected" : "") + ">From a date</option></select>" +
      (profile.shared_from ? '<input type="date" id="share-from" aria-label="Share viewings from" value="' + esc(profile.shared_from) + '">' : "") + "</div>") +
    '<label class="switch"><span>Let people find me by searching</span><input type="checkbox" id="share-find"' + (profile.findable ? " checked" : "") + "></label>" +
    (lists.length ? '<details class="cloud-advanced" id="share-lists"><summary>Lists · ' + (shared ? shared + " shared" : "none shared") + '</summary><p class="hint">Sharing a list includes its name, description and titles. Smart Lists can’t be shared yet.</p>' +
      lists.map((l, i) => row(esc(l.name), n(l.items.length, "title", "titles"), (levelOf(profile.lists, l.id) === "me" ? "" : '<button type="button" class="btn sm" data-profile="link" data-list="' + esc(l.id) + '" aria-label="' + esc("Copy link: " + l.name) + '">Copy link</button>') +
        levels("share-list-" + i, levelOf(profile.lists, l.id), l.name).replace("<select ", '<select data-list="' + esc(l.id) + '" '))).join("") + "</details>" : "") +
    '<p class="hint profile-never">Never shared: your email address, notes, guided reflections, tags, detailed scores and any viewing marked private.</p></section>';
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
  return '<div class="setpage"><section class="panel setsec">' + profileHead({ ...profile, name: profile.display_name }) +
    '<p class="note">Find people and answer requests on the Friends page.</p>' +
    '<div class="cloud-actions">' + button("view", "View as a friend", " pri") + button("edit", "Edit profile") + button("link", "Copy link") + "</div></section>" +
    favouritesHtml() + sharingHtml() +
    '<section class="panel setsec">' + row("Remove profile", "Removes your profile, friends and every choice on this page. Your library isn’t touched.", button("remove", "Remove", " danger")) + "</section></div>";
}
function paint() {
  const el = $("#profile"), next = html();
  if (ui.view !== "profile" || next === painted && el.firstChild) return;
  const focus = el.contains(document.activeElement) ? document.activeElement.id : "", open = $("#share-lists")?.open;
  el.innerHTML = painted = next;
  if (open && $("#share-lists")) $("#share-lists").open = true;
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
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
}
export function renderProfile(switching) {
  if (switching) void load(); else paint();
}
// Signing in, signing out or reconnecting.
export function profileAccountChanged() {
  const { accountId, live } = cloudState();
  if (owner && accountId !== owner) { profile = undefined; owner = ""; }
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
  try { await save(changes); toast("Saved."); }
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
    (creating ? "<h3>Who can see the rest</h3>" + PARTS.map(([key, title, note]) => row(title, note, levels("pf-" + key, STARTING[key], title))).join("") +
      '<fieldset class="profile-when"><legend>Which viewings</legend><label><input type="radio" name="pf-when" value="all" checked> <span>All of them, including ' + n(ratings, "rating", "ratings") + " and " + n(reviews, "review", "reviews") + ' you’ve already written</span></label><label><input type="radio" name="pf-when" value="from"> <span>Only viewings dated from today</span></label></fieldset>' +
      '<p class="note">Lists start as Only me. You can change all of this later, and mark any single viewing as private.</p>' : "") +
    '<p class="note err" id="pf-note" role="alert"></p><div class="cloud-actions"><button type="submit" class="btn pri">' + (creating ? "Create profile" : "Save") + '</button> <button type="button" class="btn" id="pf-cancel">Cancel</button></div></form>');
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
    const changes = { username, name: at("pf-name").value.trim(), bio: at("pf-bio").value.trim(), photo };
    if (creating) {
      changes.sharing = Object.fromEntries(PARTS.map(([key]) => [key, at("pf-" + key).value]));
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
    if (form.isConnected) tool.close();
    toast(creating ? "Profile created." : "Profile saved.");
    paint();
  };
}
function favouritesPanel() {
  const titles = pickable(raw()), known = new Map(titles.map((t) => [t.key, t]));
  let chosen = profile.favourites.map(favouriteKey).filter((k) => known.has(k));
  popup("Choose favourites", '<div id="pick-now"></div><input type="search" id="pick-find" placeholder="Search your watched titles" aria-label="Search your watched titles"><div id="pick-list" class="profile-picks"></div>' +
    '<p class="note">Titles need a TMDB link to appear here. Private viewings are left out.</p><p class="note err" id="pick-note" role="alert"></p><div class="cloud-actions"><button type="button" class="btn pri" id="pick-save">Save favourites</button> <button type="button" class="btn" id="pick-cancel">Cancel</button></div>');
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
    toast("Favourites saved.");
    paint();
  };
}
async function viewPanel() {
  // Changes made a moment ago should be in what is shown.
  await Promise.race([syncNow().catch(() => {}), new Promise((done) => setTimeout(done, 4000))]);
  if (ui.view !== "profile" || tool.open) return;
  popup("How others see you", '<div class="frow" role="group" aria-label="View as"><button type="button" class="chip" data-as="friend">A friend</button><button type="button" class="chip" data-as="member">Anyone else on Stubs</button></div><div id="view-as" aria-live="polite"></div>');
  const box = tool.querySelector("#view-as");
  let latest = 0;
  const show = async (as) => {
    const turn = ++latest;
    for (const b of tool.querySelectorAll("[data-as]")) b.setAttribute("aria-pressed", String(b.dataset.as === as));
    box.innerHTML = statNote("Loading…");
    let next;
    try { const v = await previewProfile(as === "friend"); next = v ? profileView(v) : statNote("You don’t have a profile."); }
    catch (e) { next = statNote(esc(e.message)); }
    if (turn === latest && box.isConnected) box.innerHTML = next;
  };
  for (const b of tool.querySelectorAll("[data-as]")) b.onclick = () => show(b.dataset.as);
  return show("friend");
}
function removePanel() {
  popup("Remove your profile?", statNote("This removes your name, username, photo, bio, favourites and every sharing choice, ends your friendships and requests, and deletes shared watchlists and challenges you own and your likes and comments. Your library stays exactly as it is. Someone else could then take @" + esc(profile.username) + ".") +
    '<p class="note err" id="remove-note" role="alert"></p><div class="cloud-actions"><button type="button" class="btn danger" id="remove-yes">Remove profile</button> <button type="button" class="btn" id="remove-no">Cancel</button></div>');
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
    const b = ev.target.closest("[data-profile]"), action = b?.dataset.profile;
    if (action === "link") return void copyLink(b.dataset.list || "");
    ({ create: editPanel, edit: editPanel, favourites: favouritesPanel, view: viewPanel, remove: removePanel, retry: () => { profile = undefined; void load(); } })[action]?.();
  });
  el.addEventListener("change", (ev) => {
    const { id, value, dataset } = ev.target;
    if (dataset.list) return void choose({ lists: { [dataset.list]: value } });
    if (id === "share-find") return void choose({ findable: ev.target.checked });
    if (id === "share-when") return void choose({ shared_from: value === "from" ? today() : null });
    if (id === "share-from") return value ? void choose({ shared_from: value }) : (painted = "", paint());
    const part = PARTS.find(([key]) => id === "share-" + key)?.[0];
    if (part) void choose({ sharing: { [part]: value } });
  });
}
