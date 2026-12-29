// What stays covered until it has been watched. Read each time, because the
// choice follows the person and can change while the app is open.
import { esc } from "./dom.js";
import { readPreferenceRaw } from "./preference-store.js";

export const hideEpisodes = () => readPreferenceRaw("spoil") === "1";
export const hideStories = () => readPreferenceRaw("spoilstory") === "1";
// A title's description, behind a button when it should stay covered.
export function synopsis(text, covered) {
  if (!text) return "";
  const p = '<p class="synopsis">' + esc(text) + "</p>";
  return covered ? '<details class="synopsis-cover"><summary>Show description</summary>' + p + "</details>" : p;
}
