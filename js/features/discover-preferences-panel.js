import { discoverPreferences, saveDiscoverPreferences } from "../core/discover-preferences-store.js";
import { popup, opts, tool } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { COUNTRY_OPTIONS, EXCLUSION_OPTIONS, discoverDefaults } from "../core/discover-preferences.js";
import { manageFeedback } from "./discovery-taste.js";

export function showDiscoverPreferences(redraw) {
  const p = discoverPreferences();
  const checkbox = (name, value, label, checked) =>
    `<label class="discover-pref-option"><input type="checkbox" name="${name}" value="${esc(String(value))}" ${checked ? "checked" : ""}> <span>${esc(label)}</span></label>`;
  popup("Discover preferences",
    `<form id="discover-prefs-form" class="discover-prefs-form">
      <label class="discover-pref-field">Film release region
      <select name="region">${opts([["", "Worldwide"], ...COUNTRY_OPTIONS])}</select></label>
      <p class="hint">Prioritises releases in this region. Trending is global; streaming availability keeps its own region.</p>
      <label class="discover-pref-field">Original language
      <select name="language">${opts([["prefer", "Prioritise English"], ["english", "English only"], ["all", "All languages"]])}</select></label>
      <p class="hint">Prioritising English keeps a small selection of international titles.</p>
      <fieldset class="discover-pref-fieldset"><legend>Preferred countries of origin</legend>
      <p class="hint">Moves known matches up and adds country-focused shelves. These are preferences, not exclusions.</p>
      <div class="discover-pref-grid">${COUNTRY_OPTIONS.map(([code, name]) => checkbox("countries", code, name, p.countries.includes(code))).join("")}</div></fieldset>
      <fieldset class="discover-pref-fieldset"><legend>Hide content types</legend>
      <div class="discover-pref-grid">${EXCLUSION_OPTIONS.map(([id, name]) => checkbox("excluded", id, name, p.excluded.includes(id))).join("")}</div></fieldset>
      <p class="hint">Explicit country or language choices in Explore allow international titles. Selecting a hidden genre overrides that exclusion. Saved titles and search results are not restricted.</p>
      <button type="button" class="plink" id="discover-feedback">Manage recommendation feedback</button>
      <div class="act-row"><button type="button" class="btn" id="discover-defaults">Reset defaults</button><button type="submit" class="btn pri">Save preferences</button></div>
    </form>`);
  const form = $("#discover-prefs-form");
  function fill(value) {
    form.elements.region.value = value.region;
    form.elements.language.value = value.language;
    for (const el of form.querySelectorAll('input[type="checkbox"]')) {
      el.checked = el.name === "countries" ? value.countries.includes(el.value) : value.excluded.includes(Number(el.value));
    }
  }
  fill(p);
  $("#discover-defaults").onclick = () => fill(discoverDefaults());
  $("#discover-feedback").onclick = () => manageFeedback(redraw);
  form.onsubmit = event => {
    event.preventDefault();
    const data = new FormData(form);
    if (saveDiscoverPreferences({
      region: data.get("region"), language: data.get("language"), countries: data.getAll("countries"),
      excluded: data.getAll("excluded").map(Number),
    })) { tool.close(); redraw(); }
  };
}
