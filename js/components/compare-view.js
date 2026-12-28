// What two people have in common. `c` holds only what the other person shares,
// and their words are escaped here like everywhere else.
import { esc } from "../core/dom.js";
import { okRating } from "../core/validation.js";
import { posterRow, titleRow } from "./profile-view.js";
import { stars } from "./ratings.js";

const PAGE = 60;
const count = (n, one, many) => (Number(n) || 0).toLocaleString() + " " + (n === 1 ? one : many);
const section = (title, body) => '<section class="profile-part"><h3>' + title + "</h3>" + body + "</section>";
const score = (who, value) => {
  const rating = okRating(value);
  return "<span>" + who + ' <span class="stars" role="img" aria-label="' + rating + ' out of 5">' + stars(rating) + "</span></span>";
};
// "About half a star", "about 1½ stars": precise enough for an average.
export function gapText(gap) {
  const half = Math.round(gap * 2) / 2;
  if (!half) return "Your ratings are almost identical on average.";
  const whole = Math.floor(half), text = half === 0.5 ? "half a star" : whole + (half % 1 ? "½" : "") + (half === 1 ? " star" : " stars");
  return "Your ratings are about " + text + " apart on average.";
}
export function compareView(c) {
  const name = esc(c.name), rated = (rows) => '<ul class="profile-logs">' + rows.map((t) => titleRow(t, '<p class="note compare-scores">' + score("You", t.mine) + score(name, t.theirs) + "</p>")).join("") + "</ul>";
  let out = "";
  if (Number.isFinite(c.seen)) {
    out += c.seen ? '<p class="compare-sum"><b>' + count(c.seen, "title", "titles") + "</b> you’ve both seen" + (c.rated ? ", <b>" + count(c.rated, "", "").trim() + "</b> rated by both. " + gapText(c.gap) : ".") + "</p>"
      : '<p class="hint">You haven’t logged any of the same titles yet.</p>';
  }
  if (c.favourites?.length) out += section("Favourites you share", posterRow(c.favourites, true));
  if (c.agree?.length) out += section("Where you agree", rated(c.agree));
  if (c.differ?.length) out += section("Where you differ most", rated(c.differ));
  if (c.watchlist?.length) out += section("On both watchlists", '<p class="note">' + count(c.saved, "title", "titles") + (c.saved > c.watchlist.length ? ", first " + c.watchlist.length + " shown" : "") + "</p>" + posterRow(c.watchlist, true));
  if (c.titles?.length) out += section("You’ve both seen", posterRow(c.titles, true) + (c.seen > PAGE ? '<button type="button" class="btn sm profile-more" data-more="seen">Show more</button>' : ""));
  const kept = [["seen", "activity"], ["favourites", "favourites"], ["watchlist", "watchlist"]].filter(([k]) => !(k in c)).map(([, label]) => label);
  if (c.watchlist && !c.watchlist.length) out += '<p class="note profile-part">Nothing is on both watchlists.</p>';
  if (kept.length) out += '<p class="note profile-part">' + name + " doesn’t share their " + kept.join(kept.length > 2 ? ", " : " or ").replace(/, ([^,]*)$/, " or $1") + " with you, so " + (kept.length > 1 ? "those aren’t" : "that isn’t") + " compared.</p>";
  return '<div class="profile-view">' + out + "</div>";
}
