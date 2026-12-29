// Likes and comments on reviews. The buttons start empty and appear once the account
// says the review can be liked, so older projects and lost connections show nothing.
import { popup, tool } from "../components/dialog.js";
import { waitCard } from "../components/page-hero.js";
import { avatar, reviewText, starsHtml, titleRow } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { raw } from "../core/library.js";
import { seenCheck } from "../core/title-identity.js";
import { safeImg } from "../core/validation.js";
import { openPerson } from "../pages/friends.js";
import { cloudState } from "../services/cloud-account.js";
import { actOnReview, deleteComment, readMarks, readThread, sendComment } from "../services/friends.js";
import { statNote } from "../stats/charts.js";
import { suggestionInfo } from "./suggestion-details.js";

// The last counts received, by review. Kept in memory only.
const marks = new Map();
export const forgetMarks = () => marks.clear();
// Tells the Friends page that something new has been seen.
let refresh = () => {};
export const onReviewSeen = (work) => { refresh = work; };
const slots = (root) => [...root.querySelectorAll("[data-review]")];
const whole = (n) => (n ? " · " + n : "");
const when = (at) => { const d = new Date(at); return Number.isNaN(+d) ? "" : d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
// person: "A", "A and B" or "A, B and 2 more".
const names = (all) => { const u = [...new Set(all)]; return u.length > 3 ? u.slice(0, 2).join(", ") + " and " + (u.length - 2) + " more" : u.length > 1 ? u.slice(0, -1).join(", ") + " and " + u.at(-1) : u[0] || ""; };

const HEART = '<svg class="i heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/></svg>';
const BUBBLE = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H11l-4.5 4v-4H4z"/></svg>';
function fill(slot) {
  const m = marks.get(slot.dataset.review);
  slot.hidden = !m;
  if (!m) return void (slot.innerHTML = slot.drawn = "");
  const html = (m.mine ? (m.likes ? '<small class="dmeta">' + m.likes + (m.likes === 1 ? " like" : " likes") + "</small>" : "")
    : '<button type="button" class="btn sm" data-talk="like" aria-pressed="' + m.liked + '">' + HEART + (m.liked ? "Liked" : "Like") + whole(m.likes) + "</button>") +
    (m.comments === null && !m.mine ? "" : '<button type="button" class="btn sm" data-talk="open">' + BUBBLE + (m.comments === null ? "Comments off" : "Comments" + whole(m.comments)) + "</button>");
  if (slot.drawn !== html) slot.innerHTML = slot.drawn = html;
}
const refill = (key) => slots(document).filter((s) => s.dataset.review === key).forEach(fill);
// Goes under a review. No person means the reader's own.
export const reviewActs = (person, id) => '<div class="person-acts review-acts" hidden data-review="' + esc(JSON.stringify([person || null, id])) + '"></div>';
// Call after drawing anything that holds reviewActs. Quiet when it can't load.
export async function showMarks(root) {
  const { live, accountId } = cloudState(), all = root ? slots(root) : [];
  all.forEach(fill);
  if (!live) return;
  const keys = [...new Set(all.map((s) => s.dataset.review))];
  for (let i = 0; i < keys.length; i += 60) {
    const part = keys.slice(i, i + 60);
    try {
      const found = await readMarks(part.map((k) => { const [person, id] = JSON.parse(k); return { person, id }; }));
      if (accountId !== cloudState().accountId) return;
      part.forEach((k) => marks.delete(k));
      found.forEach((m) => marks.set(JSON.stringify([m.person, m.id]), m));
      part.forEach(refill);
    } catch { return; }
  }
}
async function like(b, person, id, liked) {
  b.disabled = true;
  try { await actOnReview(person, id, liked ? "unlike" : "like"); return true; }
  catch (e) { toast(e.message); return false; }
  finally { if (b.isConnected) b.disabled = false; }
}

/* ---------- new on your reviews, on the Friends page ---------- */
export const newsCard = (n) => waitCard({ label: "On your review", face: safeImg(n.po) ? '<img alt="" loading="lazy" src="' + IMG + "w92" + safeImg(n.po) + '">' : '<span class="noposter" aria-hidden="true"></span>', title: "<b>" + esc(n.title) + "</b>",
  sub: esc([n.likes.length ? names(n.likes) + " liked it." : "", n.comments.length ? names(n.comments) + " commented." : ""].filter(Boolean).join(" ")),
  acts: '<button type="button" class="btn sm pri" data-news="open" data-id="' + esc(n.id) + '" aria-label="' + esc("View: " + n.title) + '">View</button><button type="button" class="btn sm" data-news="seen" data-id="' + esc(n.id) + '" data-at="' + esc(n.at) + '" aria-label="' + esc("Mark as read: " + n.title) + '">Mark as read</button>' });

/* ---------- one review and its comments ---------- */
export async function openThread(person, id) {
  popup("Review", '<div id="review-view">' + statNote("Loading…") + "</div>", "side");
  const box = tool.querySelector("#review-view"), key = JSON.stringify([person || null, id]);
  let t, draft = null;
  const read = async () => {
    t = await readThread(person, id);
    if (!t) throw new Error("This review isn’t shared with you any more.");
    marks.set(key, { mine: t.mine, liked: t.liked, likes: t.likes.length, comments: t.off ? null : t.comments.length });
    refill(key);
    if (t.mine) void actOnReview(null, id, "seen", t.now).then(refresh, () => {});
  };
  const failed = (e) => {
    if (!box.isConnected) return;
    box.innerHTML = statNote(esc(e.message)) + '<button type="button" class="btn sm profile-more" id="review-retry">Try again</button>';
    box.querySelector("#review-retry").onclick = () => openThread(person, id);
  };
  try { await read(); } catch (e) { return failed(e); }
  if (!box.isConnected) return;
  tool.querySelector("#tools-title").textContent = t.mine ? "Your review" : t.people.find((p) => p.id === t.person).name + "’s review";
  // Comments can give things away as much as the review does.
  const covered = !t.mine && !seenCheck(raw())(t);
  box.innerHTML = '<ul class="profile-logs">' + titleRow(t, '<p class="note">' + starsHtml(t.rating) + "</p>", true, "", "w185") + "</ul>" +
    (covered ? '<details class="review-cover"><summary>Show review and comments · not watched yet</summary>' : "<div>") + reviewText(t.review) + '<div id="review-likes"></div><div id="review-comments" aria-live="polite"></div>' +
    '<form id="review-form"><div class="f"><label for="review-body">Add a comment</label><textarea id="review-body" rows="3" maxlength="1000" required></textarea></div><p class="note">' +
    (t.mine ? "Friends who can see this review will see it." : "Other friends of theirs who can see this review will see your name, username, photo and comment.") + '</p><p class="note err" id="review-error" role="alert"></p><div class="cloud-actions"><button type="submit" class="btn pri">Post</button></div></form>' + (covered ? "</details>" : "</div>");
  const form = box.querySelector("#review-form"), body = box.querySelector("#review-body"), error = box.querySelector("#review-error");
  const paint = () => {
    const who = new Map(t.people.map((p) => [p.id, p])), name = (p) => '<button type="button" class="feed-who" data-act2="person" data-id="' + esc(p.id) + '">' + avatar(p, "small") + "<b>" + esc(p.name) + "</b></button>";
    box.querySelector("#review-likes").innerHTML = (t.likes.length ? '<p class="note">Liked by ' + esc(names(t.likes.map((x) => who.get(x).name))) + "</p>" : "") + '<div class="person-acts">' +
      (t.mine ? '<button type="button" class="btn sm" data-act2="' + (t.off ? "on" : "off") + '">' + (t.off ? "Turn comments on" : "Turn comments off") + "</button>"
        : '<button type="button" class="btn sm" data-act2="like" aria-pressed="' + t.liked + '">' + HEART + (t.liked ? "Liked" : "Like") + "</button>" + name(who.get(t.person))) + "</div>";
    box.querySelector("#review-comments").innerHTML = t.off ? '<p class="hint">' + (t.mine ? "Comments are off. Any that were already here are hidden, and come back if you turn them on." : "Comments are off for this review.") + "</p>"
      : !t.comments.length ? '<p class="hint">No comments yet.</p>'
      : '<ul class="review-comments">' + t.comments.map((c) => "<li>" + name(who.get(c.person)) + '<p class="review-said">' + esc(c.text) + '</p><p class="note">' + esc(when(c.at)) + (c.mine || t.mine ? ' <button type="button" class="linkish" data-act2="delete" data-id="' + esc(c.id) + '" aria-label="' + esc("Delete comment by " + who.get(c.person).name) + '">Delete</button>' : "") + "</p></li>").join("") + "</ul>";
    form.hidden = t.off;
  };
  paint();
  const again = async () => {
    try { await read(); } catch (e) { return failed(e); }
    if (box.isConnected) paint();
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const words = body.value.trim(), submit = form.querySelector("[type=submit]");
    if (!words) return body.focus();
    // The same comment keeps its ID, so trying again after a lost reply can't post twice.
    if (draft?.words !== words) draft = { words, id: crypto.randomUUID() };
    submit.disabled = true;
    error.textContent = "";
    try { await sendComment(person, id, words, draft.id); body.value = ""; draft = null; await again(); }
    catch (e) { error.textContent = e.message; }
    submit.disabled = false;
  };
  box.onclick = async (ev) => {
    const open = ev.target.closest("[data-title]"), b = ev.target.closest("[data-act2]"), action = b?.dataset.act2;
    if (open) return void suggestionInfo(JSON.parse(open.dataset.title), { feedback: false });
    if (!b) return;
    if (action === "person") return void openPerson(b.dataset.id);
    if (action === "like") { if (await like(b, person, id, t.liked)) await again(); return; }
    // Deleting can't be undone, so it takes a second press.
    if (action === "delete" && !b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Delete for good?"; b.setAttribute("aria-label", "Delete for good?"); return; }
    b.disabled = true;
    try { await (action === "delete" ? deleteComment(b.dataset.id) : actOnReview(null, id, action)); }
    catch (e) { b.disabled = false; return toast(e.message); }
    await again();
  };
}
export function initReviewTalk() {
  document.addEventListener("click", async (ev) => {
    const b = ev.target.closest?.("[data-talk]"), slot = b?.closest("[data-review]");
    if (!slot) return;
    const key = slot.dataset.review, [person, id] = JSON.parse(key), m = marks.get(key);
    if (b.dataset.talk === "open") return void openThread(person, id);
    if (!m || !(await like(b, person, id, m.liked))) return;
    marks.set(key, { ...m, liked: !m.liked, likes: Math.max(0, m.likes + (m.liked ? -1 : 1)) });
    refill(key);
  });
}
