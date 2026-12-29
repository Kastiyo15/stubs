// Finds a title by name: first in this library, then on TMDB.
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { raw } from "../core/library.js";
import { normItem } from "../core/lists.js";
import { canLookUp } from "../services/film-access.js";
import { tmdb } from "../services/tmdb.js";

export const pickKey = (t) => t.kind + "#" + t.tmdb;
export const pickerHtml = (id, label) => '<input type="text" inputmode="search" enterkeyhint="search" id="' + id + '-q" placeholder="Search for a title" aria-label="' + esc(label) + '" autocomplete="off" maxlength="100"><div id="' + id + '-found" class="picker-found" aria-live="polite"></div>';
// taken(title) is true for titles that can't be picked again. Returns a function
// that draws the results again, for when that changes.
export function initPicker(box, id, { action, done = "", taken = () => false, pick }) {
  const q = box.querySelector("#" + id + "-q"), found = box.querySelector("#" + id + "-found");
  let matches = [], timer = 0, turn = 0;
  const draw = (note = "") => {
    found.innerHTML = matches.map((t, i) => '<button type="button" class="tool-row custom-pick" data-pick-title="' + i + '"' + (taken(t) ? " disabled" : "") + ">" + (t.po ? '<img class="tiny" alt="" loading="lazy" src="' + IMG + "w92" + t.po + '">' : "") +
      "<span>" + esc(t.title) + "<small>" + (t.kind === "tv" ? "TV" : "Film") + (t.year ? " · " + t.year : "") + '</small></span><span class="custom-pick-action">' + (taken(t) ? done : action) + "</span></button>").join("") + (note ? '<p class="hint">' + esc(note) + "</p>" : "");
  };
  const search = async () => {
    const words = q.value.trim(), now = ++turn, keys = new Set();
    matches = [];
    if (words.length < 2) return draw();
    const add = (t) => { if (t.title && t.tmdb && !keys.has(pickKey(t)) && matches.length < 10) { keys.add(pickKey(t)); matches.push(t); } };
    raw().filter((e) => e.tmdb && e.title.toLowerCase().includes(words.toLowerCase())).slice(0, 40).map(normItem).forEach((t) => { if (matches.length < 5) add(t); });
    if (!canLookUp()) return draw(matches.length ? "" : "No matching titles in your library.");
    draw("Searching…");
    let note = "";
    try {
      const { results = [] } = await tmdb("/search/multi", { query: words, include_adult: "false" });
      if (now !== turn) return;
      results.filter((r) => !r.adult && ["movie", "tv"].includes(r.media_type)).forEach((r) => add(normItem({ title: r.title || r.name, kind: r.media_type === "tv" ? "tv" : "film", tmdb: r.id, po: r.poster_path, releaseDate: r.release_date || r.first_air_date })));
      if (!matches.length) note = "No matching titles.";
    } catch { if (now !== turn) return; note = "Couldn’t reach TMDB. Try again."; }
    if (found.isConnected) draw(note);
  };
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(search, 350); };
  q.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); clearTimeout(timer); void search(); } };
  found.onclick = (ev) => {
    const b = ev.target.closest("[data-pick-title]");
    if (b) void pick(matches[+b.dataset.pickTitle], b);
  };
  return () => draw();
}
