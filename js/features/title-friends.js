// What friends thought of the title that is open. Their reviews stay covered
// until you have seen it yourself.
import { foldBody, friendsNote, setNote } from "../components/detail-folds.js";
import { avatar, reviewText } from "../components/profile-view.js";
import { stars } from "../components/ratings.js";
import { $, esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { seenCheck } from "../core/title-identity.js";
import { raw } from "../core/library.js";
import { editor } from "../core/state.js";
import { okDate, okRating } from "../core/validation.js";
import { isPrivate } from "../core/profile.js";
import { reviewActs, showMarks } from "./review-talk.js";
import { openRecommend } from "./recommend.js";
import { openAddToGroup } from "../pages/shared-lists.js";
import { openPerson } from "../pages/friends.js";
import { cloudState } from "../services/cloud-account.js";
import { friendsOnTitle, sentTo } from "../services/friends.js";

// sent: who this title was already sent to, or null without any friends.
const nothing = () => ({ key: "", rows: [], sent: null });
let last = nothing();
export const forgetTitleFriends = () => { last = nothing(); };
function row(x, covered) {
  const p = x.person || {}, rating = okRating(x.rating), times = Number(x.times) || 1;
  return '<li class="title-friend"><button type="button" class="person-main" data-title-friend="' + esc(p.id) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '">' + avatar(p) +
    "<span><b>" + esc(p.name) + "</b><small>" + esc(fmtDate(okDate(x.watched)) || "Undated") + (times > 1 ? " · " + times + " viewings" : "") + "</small></span></button>" +
    (rating ? '<span class="stars" role="img" aria-label="' + rating + ' out of 5">' + stars(rating) + "</span>" : '<small class="dmeta">Not rated</small>') + reviewText(x.review, covered) + (x.review ? reviewActs(p.id, x.id) : "") + "</li>";
}
function paint(box, e, { rows, sent }) {
  const covered = !seenCheck(raw())(e), kind = (t) => (t.kind === "tv" ? "tv" : "film");
  // Shown once the account says friends can see the review.
  // The review on show has its likes and comments right under it.
  const own = !sent ? "" : raw().filter((x) => x.id !== e.id && !x.wl && x.tmdb === e.tmdb && kind(x) === kind(e) && x.review?.trim() && !isPrivate(x)).slice(0, 20)
    .map((x) => '<div class="own-review"><small class="dmeta">On your review' + (x.watched ? " · " + esc(fmtDate(x.watched)) : "") + "</small>" + reviewActs(null, x.id) + "</div>").join("");
  const next = rows.length || sent ? (rows.length ? '<ul class="title-friends">' + rows.map((x) => row(x, covered)).join("") + "</ul>" : "") + own +
    (sent ? '<div class="person-acts"><button type="button" class="btn sm" id="title-recommend">Recommend to a friend</button><button type="button" class="btn sm" id="title-group">Add to a shared watchlist</button></div>' : "") : "";
  // Compared with what was drawn, so an opened review stays open.
  if (box.drawn !== next) foldBody(box).innerHTML = box.drawn = next;
  setNote(box, friendsNote(rows));
  box.hidden = !next;
  void showMarks(sent ? box.closest(".sbody") : box);
}
// Quiet when it can't load: the title itself doesn't depend on it.
export async function showTitleFriends(e) {
  const box = $("#detail-friends"), { live, accountId } = cloudState();
  if (!box || !e.tmdb || !live) return;
  const kind = e.kind === "tv" ? "tv" : "film", key = accountId + kind + e.tmdb;
  box.onclick = (ev) => {
    if (ev.target.closest("#title-recommend")) return void openRecommend(e, last.sent, (sent) => { if (last.key === key) last.sent = sent; });
    if (ev.target.closest("#title-group")) return void openAddToGroup(e);
    const b = ev.target.closest("[data-title-friend]");
    if (b) openPerson(b.dataset.titleFriend);
  };
  // The panel is redrawn after every small change, so keep what it already had.
  if (last.key === key) paint(box, e, last);
  try {
    const [rows, sent] = await Promise.all([friendsOnTitle(kind, e.tmdb), sentTo(kind, e.tmdb).catch(() => null)]);
    if (accountId !== cloudState().accountId) return;
    last = { key, rows, sent };
    if (box.isConnected && editor.detail === e) paint(box, e, last);
  } catch {}
}
