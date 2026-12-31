import { futureSeason, seasonRatingPatch, seasonRatingsHtml, wireSeasonRatings } from "../components/season-controls.js";
import { $ } from "../core/dom.js";
import { countedSeasons, seasonIds, seasonInfo } from "../core/season-data.js";
import { appState, editor } from "../core/state.js";
import { completedSeasonProgress, fmtSeasons, parseSeasons } from "./progress.js";
import { clearSeasonDates } from "../core/episode-dates.js";
import { episodesOf } from "../services/episodes.js";
import { omdb } from "../services/omdb.js";
import { detailsCache, tmdb } from "../services/tmdb.js";
import { canLookUp } from "../services/film-access.js";

function knownSeasons(t) {
  const ids = seasonIds(t.availableSeasons);
  if (ids.length) return ids;
  if (t.ns) return countedSeasons(t.ns);
  return seasonIds(episodesOf(t)?.seasons?.map((s) => s.n));
}

async function refreshSeasons(t, skipTMDB = false) {
  if (t.kind !== "tv" || editor.draft !== t) return;
  const id = t.tmdb,
    imdb = t.imdb;
  const active = () => editor.draft === t && t.kind === "tv" && id === t.tmdb && imdb === t.imdb;
  try {
    if (!skipTMDB && id && canLookUp()) {
      const path = "/tv/" + id,
        hit = detailsCache.get(path);
      const d = hit && Date.now() - hit.time < 600000 ? hit.data : await tmdb(path, {});
      if (!active()) return;
      if ((!d.id || d.id === id) && seasonInfo(t, d)) {
        paintSeasons();
        return;
      }
    }
  } catch {}
  if (!active() || knownSeasons(t).length || !imdb || !appState.config.omdb.trim()) return;
  try {
    const data = await omdb({ i: imdb });
    if (active() && seasonInfo(t, { number_of_seasons: data.totalSeasons })) paintSeasons();
  } catch {}
}

function completeDraftSeasons(t, data) {
  if (!t._completeSeasons || t.status !== "completed" || t.kind !== "tv" || t.wl) return;
  // Re-evaluate automatically added marks if more metadata arrives before
  // saving; keep marks the user had already selected themselves.
  const base = new Set(t.sel);
  for (const n of t._autoSeasons || []) base.delete(n);
  Object.assign(t, completedSeasonProgress({ ...t, sel: base }, data ?? episodesOf(t)));
  t.sel = parseSeasons(t.seasons);
  t._autoSeasons = [...t.sel].filter((n) => !base.has(n));
}

function paintSeasons() {
  const box = $("#s-chips");
  if (!box || !editor.draft) return;
  completeDraftSeasons(editor.draft);
  const known = knownSeasons(editor.draft),
    manual = !known.length;
  const ids = manual
    ? countedSeasons(
        Math.max(1, editor.draft.manualCount || 0, ...seasonIds([...editor.draft.sel])),
      )
    : known;
  const data = episodesOf(editor.draft);
  let h = ids
    .map(
      (i) =>
        '<button type="button" class="c" data-s="' +
        i +
        '" aria-pressed="' +
        editor.draft.sel.has(i) +
        '"' + (!editor.draft.wl && !editor.draft.sel.has(i) && futureSeason(data, i) ? ' disabled title="Not aired yet"' : "") + ' >S' +
        i +
        "</button>",
    )
    .join("");
  if (manual && ids.length < 60)
    h +=
      '<button type="button" class="c" data-s-more="1" aria-label="Add another season">+</button>';
  // Preserve focus, pressed feedback and check transitions on unchanged buttons.
  const chips = [...box.querySelectorAll("[data-s]")];
  if (
    chips.length === ids.length &&
    chips.every((b, i) => Number(b.dataset.s) === ids[i]) &&
    !!box.querySelector("[data-s-more]") === (manual && ids.length < 60)
  ) {
    chips.forEach((b) => {
      const selected = editor.draft.sel.has(+b.dataset.s);
      b.setAttribute("aria-pressed", String(selected));
      b.disabled = !editor.draft.wl && !selected && futureSeason(data, +b.dataset.s);
      b.title = b.disabled ? "Not aired yet" : "";
    });
  } else box.innerHTML = h;
  const ratings = $("#editor-season-ratings");
  if (ratings) {
    const open = !!ratings.querySelector(".season-rate-other")?.open;
    ratings.innerHTML = seasonRatingsHtml(editor.draft, ids, open, data);
    wireSeasonRatings(ratings, (n, value) => {
      const patch = seasonRatingPatch(editor.draft, n, value);
      if (!patch) return false;
      Object.assign(editor.draft, patch);
      return true;
    });
  }
  const note = $("#season-note"),
    extra = [...editor.draft.sel].filter((n) => !ids.includes(n));
  note.hidden = !extra.length;
  if (extra.length) {
    note.textContent =
      "Previously logged " +
      fmtSeasons(new Set(extra)) +
      " is outside this listing. Kept in your history. ";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "plink";
    remove.textContent = "Clear unmatched selections";
    remove.onclick = () => {
      for (const n of extra) {
        editor.draft.sel.delete(n);
        delete editor.draft.sn[String(n)];
        clearSeasonDates(editor.draft, n);
      }
      paintSeasons();
    };
    note.append(remove);
  }
}

export { completeDraftSeasons, paintSeasons, refreshSeasons };
