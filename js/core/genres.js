import { toast } from "../components/toast.js";
import { $, RM } from "./dom.js";
import { render } from "./navigation.js";
import { manageFeedback, rememberChoice } from "../features/discovery-taste.js";
import { suggestionInfo } from "../features/suggestion-details.js";
import { addWl } from "../features/metadata.js";
import { invalidateSug, drawSug, nopeAdd, paintSug, saveSug, sug, sugDef, sugRun } from "../features/suggestions.js";

/* ---------- watchlist suggestions ---------- */
import { GM, GNAME, GT, NOPE, SUGK } from "./genre-ids.js";

function handleSuggestions(t, a) {
  if (a === "sug-jump") {
    const d = $("#sug-d");
    if (d) {
      d.open = true;
      d.querySelector("summary").focus({ preventScroll: true });
      d.scrollIntoView({ behavior: RM.matches ? "auto" : "smooth", block: "start" });
    }
    return;
  }
  if (t.dataset.sm) {
    sug.mode = t.dataset.sm;
    invalidateSug();
    saveSug();
    return paintSug();
  }
  if (t.dataset.sk) {
    sug.kind = t.dataset.sk;
    invalidateSug();
    saveSug();
    return paintSug();
  }
  if (t.dataset.sg) {
    const g = t.dataset.sg, excluded = t.hasAttribute("data-sg-exclude");
    const key = excluded ? "excludedGenres" : "genres", other = excluded ? "genres" : "excludedGenres";
    if (sug[key].includes(g)) sug[key] = sug[key].filter(x => x !== g);
    else { sug[key].push(g); sug[other] = sug[other].filter(x => x !== g); }
    invalidateSug();
    saveSug();
    return paintSug();
  }
  if (a === "sug-go") return sugRun(false);
  if (a === "sug-more") return sugRun(true);
  if (a === "sug-clear") {
    Object.assign(sug, sugDef(), {
      items: [],
      msg: "",
      err: false,
      more: false,
      busy: false,
      page: 1,
      seq: sug.seq + 1,
    });
    saveSug();
    return paintSug();
  }
  if (a === "sug-feedback") return manageFeedback(drawSug);
  if (["sug-info", "sug-wl", "sug-hide"].includes(a)) {
    const c = sug.visible?.[+t.dataset.i];
    if (!c) return;
    if (a === "sug-info") return suggestionInfo(c, { redraw: drawSug });
    if (a === "sug-hide") {
      if (rememberChoice(c, "hide")) drawSug();
      return;
    }
    if (addWl(c)) { render(); toast("Added to Watchlist."); }
    return;
  }
  return false;
}

export { GM, GNAME, GT, NOPE, SUGK, handleSuggestions };
