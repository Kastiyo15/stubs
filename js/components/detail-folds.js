// The folding sections under a title's details. Each heading says what is inside,
// so a closed one still answers the usual question.
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { locationText } from "../core/title-location.js";
import { safeImg } from "../core/validation.js";

export const fold = (id, label, note, body, { open = false, hidden = false } = {}) =>
  '<details class="dfold" id="' + id + '"' + (open ? " open" : "") + (hidden ? " hidden" : "") + "><summary><span>" + label + "<small>" + esc(note) + '</small></span></summary><div class="dfold-body">' + body + "</div></details>";
export const foldBody = (box) => box.querySelector(".dfold-body");
export function setNote(box, note) {
  const small = box.querySelector("summary small");
  if (small.textContent !== note) small.textContent = note;
}

// Sections opened while the panel is up stay open when it is redrawn or returned to.
const opened = new Map();
export const forgetFolds = () => opened.clear();
export function keepFolds(root, key) {
  const set = opened.get(key) || new Set();
  opened.set(key, set);
  for (const box of root.querySelectorAll(".dfold")) {
    if (set.has(box.id)) box.open = true;
    box.addEventListener("toggle", () => set[box.open ? "add" : "delete"](box.id));
  }
}

export const shortList = (all) => (all.length > 2 ? all.slice(0, 2).join(", ") + " and " + (all.length - 2) + " more" : all.join(" and "));
export const friendsNote = (rows) => shortList(rows.map((x) => (x.person?.name || "") + (Number(x.rating) ? " " + Number(x.rating) + "★" : ""))) || "No friends have logged it yet";
export const watchNote = (d) =>
  d.flatrate.length ? shortList(d.flatrate)
    : d.free.length ? "Free on " + shortList(d.free)
      : d.rent.length && d.buy.length ? "Rent or buy"
        : d.rent.length ? "Rent" : d.buy.length ? "Buy" : "Nothing listed for " + d.rg;
export const aboutNote = (e) => [e.genres.slice(0, 3).join(", "), e.directors.slice(0, 2).join(", ")].filter(Boolean).join(" · ") || "Cast and details";

const person = (field, name, inside, kind = "") => "<button type=\"button\"" + kind + ' data-fx="p:' + field + '" data-fv="' + esc(name) + '">' + inside + "</button>";
const names = (label, field, all) => (all.length ? '<div class="dr"><span>' + label + '</span><p class="plinks">' + all.map((v) => person(field, v, esc(v), ' class="plink"')).join("") + "</p></div>" : "");
// photos: the cast as TMDB lists it. Names only in the diary join the end of it.
export function aboutMarkup(e, photos = []) {
  const place = locationText(e), own = e.cast.slice(0, 8), known = new Set(photos.map((x) => x.name));
  const strip = photos.length ? [...photos, ...own.filter((name) => !known.has(name)).map((name) => ({ name }))] : [];
  return (e.genres.length ? '<div class="tags">' + e.genres.map((g) => '<span class="tag">' + esc(g) + "</span>").join("") + "</div>" : "") +
    (place ? '<p class="dmeta" id="detail-location">' + esc(place) + "</p>" : "") +
    names(e.kind === "tv" ? "Created by" : "Directed by", "directors", e.directors) +
    (strip.length ? '<span class="lab">Cast</span><div class="caststrip">' + strip.map((x) => person("cast", x.name,
      (safeImg(x.profile_path) ? '<img alt="" loading="lazy" src="' + IMG + "w185" + x.profile_path + '">' : '<span class="face">' + esc(x.name.slice(0, 1)) + "</span>") +
      "<b>" + esc(x.name) + "</b><small>" + esc(x.character || "") + "</small>")).join("") + "</div>" : names("Cast", "cast", own));
}
