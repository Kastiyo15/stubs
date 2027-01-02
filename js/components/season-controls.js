import { esc } from "../core/dom.js";
import { clearSeasonDates } from "../core/episode-dates.js";
import { countedSeasons, seasonIds } from "../core/season-data.js";
import { STATUS, okRating } from "../core/validation.js";
import { airedEp, completedSeasonProgress, fmtSeasons, parseSeasons } from "../features/progress.js";

// Metadata gives the known regular seasons; older progress is kept even where
// a provider's listing has changed.
export function seasonNumbers(e, data) {
  const listed = seasonIds(e.availableSeasons), sel = e.sel instanceof Set ? e.sel : parseSeasons(e.seasons);
  return seasonIds([...(listed.length ? listed : countedSeasons(e.ns)), ...(data?.seasons || []).map(s => s.n), ...sel, ...Object.keys(e.eps || {}), ...Object.keys(e.sr || {}), ...Object.keys(e.srev || {})]);
}
export function futureSeason(data, n) {
  const eps = data?.seasons?.find(s => s.n === n)?.eps;
  return !!eps?.length && !eps.some(airedEp);
}
export function tvStatusPatch(e, status, data) {
  if (e.kind !== "tv" || e.wl || !Object.hasOwn(STATUS, status)) return null;
  const patch = { status, ongoing: status === "watching" };
  const known = e.availableSeasons?.length || e.ns || data?.seasons?.length ? e.availableSeasons : seasonNumbers(e, data);
  return { ...patch, ...completedSeasonProgress({ ...e, availableSeasons: known, ...patch }, data) };
}
export function seasonTogglePatch(e, n, data) {
  if (e.kind !== "tv" || e.wl || !Number.isInteger(n) || n < 1 || n > 60) return null;
  const set = new Set(e.sel instanceof Set ? e.sel : parseSeasons(e.seasons));
  const patch = { status: e.status, ongoing: e.ongoing, sn: { ...e.sn }, eps: { ...e.eps }, epd: { ...e.epd } };
  if (set.has(n)) {
    set.delete(n);
    delete patch.sn[n];
    delete patch.eps[n];
    clearSeasonDates(patch, n);
    if (["completed", "caught"].includes(patch.status)) { patch.status = "watching"; patch.ongoing = true; }
  } else {
    if (futureSeason(data, n)) return null;
    set.add(n);
    const eps = data?.seasons?.find(s => s.n === n)?.eps?.filter(airedEp);
    if (eps?.length) {
      patch.sn[n] = Math.max(...eps.map(x => x.e));
      const remaining = (patch.eps[n] || []).filter(x => x > patch.sn[n]);
      if (remaining.length) patch.eps[n] = remaining; else delete patch.eps[n];
    } else delete patch.sn[n];
  }
  patch.seasons = fmtSeasons(set);
  return patch;
}

export function seasonRatingPatch(e, n, value) {
  if (e.kind !== "tv" || e.wl || !Number.isInteger(n) || n < 1 || n > 60) return null;
  const sr = { ...e.sr }, r = okRating(value);
  if (r) sr[n] = r; else delete sr[n];
  return { sr };
}
const fill = (r, i) => Math.max(0, Math.min(1, r - i)) * 100 + "%";
const valueText = r => r ? r + " out of 5 stars" : "Not rated";
const row = (e, n) => {
  const r = okRating(e.sr?.[n]);
  return '<div class="season-rate-row" data-season-row="' + n + '"><span class="season-rate-label">Season ' + n + '</span><div class="season-rate" data-season-rate="' + n +
    '" role="slider" tabindex="0" aria-label="Season ' + n + ' rating" aria-valuemin="0" aria-valuemax="5" aria-valuenow="' + r + '" aria-valuetext="' + valueText(r) + '">' +
    Array.from({ length: 5 }, (_, i) => '<span class="season-star" style="--fill:' + fill(r, i) + '" aria-hidden="true"></span>').join("") +
    '</div><span class="season-rate-value" aria-hidden="true">' + (r || "–") + '</span><button class="season-rate-clear" type="button" data-season-clear="' + n + '" aria-label="Clear season ' + n + ' rating"' + (r ? "" : " disabled") + '>×</button>' +
    (e.srev?.[n] ? '<p class="season-review">' + esc(e.srev[n]) + '</p>' : "") + '</div>';
};
export function seasonRatingsHtml(e, ids, otherOpen = false, data = null) {
  if (e.wl || e.kind !== "tv") return "";
  const sel = e.sel instanceof Set ? e.sel : parseSeasons(e.seasons);
  const all = seasonIds([...ids, ...Object.keys(e.sr || {}), ...Object.keys(e.srev || {})]);
  const primary = all.filter(n => sel.has(n) || e.sr?.[n] || e.srev?.[n] || e.eps?.[n]?.length);
  const other = all.filter(n => !primary.includes(n) && !futureSeason(data, n));
  if (!primary.length && !other.length) return "";
  // Watched and rated seasons are always accessible without an extra click.
  return '<span class="lab">Season ratings</span>' + primary.map(n => row(e, n)).join("") +
    (other.length ? '<details class="season-rate-other"' + (otherOpen || !primary.length ? " open" : "") + '><summary>' + (primary.length ? "Rate other seasons" : "Rate a season") + '</summary>' + other.map(n => row(e, n)).join("") + '</details>' : "");
}
export function ratingAt(clientX, bounds) {
  if (!bounds.width) return 0;
  return Math.max(.5, Math.min(5, Math.ceil((clientX - bounds.left) / bounds.width * 10) / 2));
}
export function ratingKey(key, value) {
  if (key === "Home" || key === "Delete" || key === "Backspace") return 0;
  if (key === "End") return 5;
  if (key === "ArrowRight" || key === "ArrowUp") return Math.min(5, value + .5);
  if (key === "ArrowLeft" || key === "ArrowDown") return Math.max(0, value - .5);
  return null;
}
export function wireSeasonRatings(root, change) {
  if (!root) return;
  for (const slider of root.querySelectorAll("[data-season-rate]")) {
    const n = +slider.dataset.seasonRate, parent = slider.closest(".season-rate-row"), clear = parent.querySelector("[data-season-clear]");
    const set = (r) => {
      if (r === +slider.getAttribute("aria-valuenow")) return;
      if (change(n, r) === false) return;
      slider.setAttribute("aria-valuenow", r);
      slider.setAttribute("aria-valuetext", valueText(r));
      slider.querySelectorAll(".season-star").forEach((s, i) => s.style.setProperty("--fill", fill(r, i)));
      parent.querySelector(".season-rate-value").textContent = r || "–";
      clear.disabled = !r;
    };
    slider.onclick = ev => set(ratingAt(ev.clientX, slider.getBoundingClientRect()));
    slider.onkeydown = ev => {
      const r = ratingKey(ev.key, +slider.getAttribute("aria-valuenow"));
      if (r == null) return;
      ev.preventDefault();
      ev.stopPropagation();
      set(r);
    };
    clear.onclick = () => { set(0); slider.focus({ preventScroll: true }); };
  }
}
