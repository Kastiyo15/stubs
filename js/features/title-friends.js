// What friends thought of the title that is open. Their reviews stay covered
// until you have seen it yourself.
import { avatar, reviewText } from "../components/profile-view.js";
import { stars } from "../components/ratings.js";
import { $, esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { seenCheck } from "../core/title-identity.js";
import { raw } from "../core/library.js";
import { editor } from "../core/state.js";
import { okDate, okRating } from "../core/validation.js";
import { openPerson } from "../pages/friends.js";
import { cloudState } from "../services/cloud-account.js";
import { friendsOnTitle } from "../services/friends.js";

let last = { key: "", rows: [] };
export const forgetTitleFriends = () => { last = { key: "", rows: [] }; };
function row(x, covered) {
  const p = x.person || {}, rating = okRating(x.rating), times = Number(x.times) || 1;
  return '<li class="title-friend"><button type="button" class="person-main" data-title-friend="' + esc(p.id) + '" aria-label="' + esc("Open " + p.name + "’s profile") + '">' + avatar(p) +
    "<span><b>" + esc(p.name) + "</b><small>" + esc(fmtDate(okDate(x.watched)) || "Undated") + (times > 1 ? " · " + times + " viewings" : "") + "</small></span></button>" +
    (rating ? '<span class="stars" role="img" aria-label="' + rating + ' out of 5">' + stars(rating) + "</span>" : '<small class="dmeta">Not rated</small>') + reviewText(x.review, covered) + "</li>";
}
function paint(box, e, rows) {
  const covered = !seenCheck(raw())(e);
  const next = rows.length ? '<span class="lab">Friends</span><ul class="title-friends">' + rows.map((x) => row(x, covered)).join("") + "</ul>" : "";
  if (box.innerHTML !== next) box.innerHTML = next;
  box.hidden = !next;
}
// Quiet when it can't load: the title itself doesn't depend on it.
export async function showTitleFriends(e) {
  const box = $("#detail-friends"), { live, accountId } = cloudState();
  if (!box || !e.tmdb || !live) return;
  const kind = e.kind === "tv" ? "tv" : "film", key = accountId + kind + e.tmdb;
  box.onclick = (ev) => {
    const b = ev.target.closest("[data-title-friend]");
    if (b) void openPerson(b.dataset.titleFriend, b.querySelector("b").textContent);
  };
  // The panel is redrawn after every small change, so keep what it already had.
  if (last.key === key) paint(box, e, last.rows);
  try {
    const rows = await friendsOnTitle(kind, e.tmdb);
    if (accountId !== cloudState().accountId) return;
    last = { key, rows };
    if (box.isConnected && editor.detail === e) paint(box, e, rows);
  } catch {}
}
