// What two people have in common. `c` holds only what the other person shares,
// and their words are escaped here like everywhere else.
import { esc } from "../core/dom.js";
import { section } from "./page-hero.js";
import { posterRow, starsHtml, titleRow } from "./profile-view.js";

const PAGE = 60, ENOUGH = 5;
const number = (n) => (Number(n) || 0).toLocaleString();
// Out of 100, from how far apart two people's ratings are: the same every time
// is 100, two stars apart is 0. Null until there are a few to go on.
export const matchOf = (c) => (c?.rated >= ENOUGH && Number.isFinite(c.gap) ? Math.round(100 * Math.max(0, 1 - c.gap / 2)) : null);
export const matchNote = (c) => (matchOf(c) === null ? "A taste match needs " + ENOUGH + " titles you’ve both rated" : "taste match, from " + number(c.rated) + " titles you both rated");
// The figures beside the taste match.
export const compareCounts = (c) => (Number.isFinite(c.seen) ? '<ul class="pro-stats">' + [[number(c.seen), "both watched"], c.rated > 0 && Number.isFinite(c.gap) && [c.gap.toFixed(1) + '<span class="stars" aria-hidden="true"> ★</span>', "average gap"], Number.isFinite(c.saved) && [number(c.saved), "on both watchlists"]].filter(Boolean).map(([n, label]) => "<li><b>" + n + "</b> <span>" + label + "</span></li>").join("") + "</ul>" : "");
export function compareView(c) {
  const name = esc(c.name), first = esc(String(c.name).trim().split(/\s+/)[0]), both = (t) => '<p class="poster-note two-scores"><span>You ' + starsHtml(t.mine) + "</span><span>" + first + " " + starsHtml(t.theirs) + "</span></p>";
  let out = "";
  if (c.seen === 0) out += '<p class="hint">You haven’t logged any of the same titles yet.</p>';
  if (c.favourites?.length) out += section("shared", "Favourites you share", posterRow(c.favourites, true, null, " dense"));
  if (c.agree?.length) out += section("agree", "Where you agree", posterRow(c.agree, true, both, " dense"));
  if (c.differ?.length) out += section("differ", "Where you disagree", '<ul class="profile-logs small-cards">' + c.differ.map((t) => titleRow(t, both(t))).join("") + "</ul>");
  if (c.watchlist?.length) out += section("both", "On both watchlists", (c.saved > c.watchlist.length ? '<p class="note">First ' + c.watchlist.length + " shown.</p>" : "") + posterRow(c.watchlist, true, null, " dense"));
  if (c.titles?.length) out += section("seen", "You’ve both watched", posterRow(c.titles, true, null, " dense") + (c.seen > PAGE ? '<button type="button" class="btn sm profile-more" data-more="seen">Show more</button>' : ""));
  const kept = [["seen", "activity"], ["favourites", "favourites"], ["watchlist", "watchlist"]].filter(([k]) => !(k in c)).map(([, label]) => label);
  if (kept.length) out += '<p class="note">' + name + " doesn’t share their " + kept.join(kept.length > 2 ? ", " : " or ").replace(/, ([^,]*)$/, " or $1") + " with you, so " + (kept.length > 1 ? "those aren’t" : "that isn’t") + " compared.</p>";
  return '<div class="profile-view pro-compare">' + out + "</div>";
}
