import { feedback, excluded, savedDismissals, NOPE } from "../core/discovery-feedback.js";
export { feedback, excluded };
import { writePref } from "../core/preferences.js";
import { all, uniq } from "../core/library.js";
import { $, esc } from "../core/dom.js";
import { popup, tool } from "../components/dialog.js";

export const keyFor = (c) => c.kind + c.id;
export function rememberChoice(c, action, extra = {}) {
  const key = keyFor(c);
  const rows = feedback().filter((r) => r.key !== key);
  rows.unshift({ key, action, title: c.title, kind: c.kind, tmdb: c.id, genres: c.genres, ...extra });
  return writePref("discoveryFeedback", rows.slice(0, 300));
}
export function manageFeedback(redraw) {
  const rows = feedback();
  const legacy = [...savedDismissals()];
  const labels = {
    more: "More like this",
    watched: "Already watched",
    later: "Snoozed",
    series: "Hidden collection",
    hide: "Not interested",
  };
  popup(
    "Recommendation feedback",
    '<p class="hint">Saved on this device. Remove a choice to undo it. These choices leave your diary unchanged.</p>' +
      (rows
        .map(
          (r, i) =>
            `<button class="tool-row" data-undo-choice="${i}"><span>${esc(r.title)}<small>${labels[r.action] || ""}${r.until ? " until " + new Date(r.until).toLocaleDateString("en-GB") : ""}</small></span>Remove</button>`,
        )
        .join("") || (!legacy.length ? "<p>No saved choices yet.</p>" : "")) +
      (legacy.length ? '<h3>Earlier dismissals</h3><p class="hint">These old Watchlist dismissals have no saved title names.</p><button class="btn" id="clear-legacy">Clear earlier dismissals (' + legacy.length + ')</button>' : ""),
  );
  $("#clear-legacy")?.addEventListener("click", () => {
    try { localStorage.setItem(NOPE, "[]"); tool.close(); redraw(); } catch {}
  });
  tool.querySelectorAll("[data-undo-choice]").forEach(
    (b) =>
      (b.onclick = () => {
        rows.splice(Number(b.dataset.undoChoice), 1);
        if (writePref("discoveryFeedback", rows)) {
          tool.close();
          redraw();
        }
      }),
  );
}

export function profile() {
  const choices = feedback();
  const favourites = uniq(all())
    .filter((e) => e.rating >= 4)
    .sort((a, b) => b.rating - a.rating || b.last.localeCompare(a.last));
  const positives = choices.filter((r) => r.action === "more");
  const tally = new Map();
  for (const r of [...favourites, ...choices]) {
    const weight = r.action === "more" ? 4 : r.action === "hide" ? -1 : r.rating ? r.rating - 3 : 0;
    for (const name of r.genres || []) tally.set(name, (tally.get(name) || 0) + weight);
  }
  return {
    genres: tally,
    max: Math.max(1, ...tally.values()),
    seeds: [...positives, ...favourites].filter((e) => e.tmdb).slice(0, 3),
    actors: new Set(favourites.flatMap((e) => e.cast.slice(0, 10))),
    directors: new Set(favourites.flatMap((e) => e.directors)),
    active: !!(favourites.length || positives.length),
  };
}
const keywords = (d) =>
  (d.keywords?.keywords || d.keywords?.results || []).map((x) => x.name).filter(Boolean);

// Missing metadata is omitted from the denominator. Never manufacture a personal score from votes alone.
export function match(c, p, reason = "", details = null, examples = []) {
  if (!p.active) return null;
  // A neutral starting weight limits extreme estimates from one weak signal.
  let total = 15,
    points = 7.5;
  const reasons = [];
  function factor(weight, value, text) {
    total += weight;
    points += weight * Math.max(0, Math.min(1, value));
    if (text && value > 0) reasons.push(text);
  }
  const genres = c.genres.map((name) => [name, p.genres.get(name) || 0]).sort((a, b) => b[1] - a[1]);
  if (genres.length && p.genres.size) {
    const [name, n] = genres[0];
    factor(25, Math.sqrt(Math.max(0, n) / p.max), name + " matches your viewing history");
  }
  if (/^(Because you loved|More like) /.test(reason)) factor(10, 1, reason);
  if (c.va) factor(10, c.va / 10);
  const actor = details?.credits?.cast?.find((x) => p.actors.has(x.name))?.name;
  const director = [
    ...(details?.created_by || []),
    ...(details?.credits?.crew || []).filter((x) => x.job === "Director"),
  ].find((x) => p.directors.has(x.name))?.name;
  if (actor || reason.startsWith("Featuring ")) factor(15, 1, actor ? "Featuring " + actor : reason);
  if (director || reason.startsWith("More from ")) factor(15, 1, director ? "From " + director : reason);
  if (details) {
    const themes = new Set(examples.flatMap(keywords));
    const shared = keywords(details).filter((k) => themes.has(k));
    if (themes.size && keywords(details).length)
      factor(
        25,
        Math.min(1, shared.length * 0.75),
        shared.length ? "Shared themes include " + shared.slice(0, 2).join(" and ") : "",
      );
  }
  return reasons.length ? { score: Math.round((100 * points) / total), reasons } : null;
}
export function badge(m) {
  return m
    ? `<span class="match-badge" title="${esc(m.reasons.join(" · "))}">${m.score}% match</span>`
    : "";
}
