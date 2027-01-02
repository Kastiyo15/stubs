// Five stars that take half marks, by tap, click or arrow keys.
import { ratingAt, ratingKey } from "./season-controls.js";

export const starInput = (id, label) => '<div id="' + id + '" class="season-rate star-input" role="slider" tabindex="0" aria-label="' + label + '" aria-valuemin="0" aria-valuemax="5">' + '<span class="season-star" aria-hidden="true"></span>'.repeat(5) + "</div>";

// Returns paint(value), which shows a rating without calling change.
export function wireStars(el, value, change) {
  let now = 0;
  const paint = (v) => {
    now = Number(v) || 0;
    el.setAttribute("aria-valuenow", now);
    el.setAttribute("aria-valuetext", now ? now + " out of 5 stars" : "Not rated");
    el.querySelectorAll(".season-star").forEach((star, i) => star.style.setProperty("--fill", Math.max(0, Math.min(1, now - i)) * 100 + "%"));
  };
  const set = (v) => { paint(v); change(v); };
  // Pressing the rating it already has takes it off again.
  el.onclick = (ev) => { const v = ratingAt(ev.clientX, el.getBoundingClientRect()); set(v === now ? 0 : v); };
  el.onkeydown = (ev) => {
    const v = ratingKey(ev.key, now);
    if (v == null) return;
    ev.preventDefault();
    ev.stopPropagation();
    set(v);
  };
  paint(value);
  return paint;
}
