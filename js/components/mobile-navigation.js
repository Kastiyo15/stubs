// The phone's bottom buttons, and the tabs under the page title that go with them.
// The menu down the side of larger screens is separate and always lists every page.
import { $ } from "../core/dom.js";
import { rememberTab, sectionOf, tabsFor } from "../core/sections.js";

const phone = matchMedia("(max-width: 899px)");
const NAMES = {
  home: "Home", diary: "Your diary", watch: "Watchlist", watched: "Watched", discover: "Discover", calendar: "Calendar",
  lists: "Lists", stats: "Stats", friends: "Friends", profile: "Profile", tags: "Tags", settings: "Settings",
};
export const pageTitle = (view) => (phone.matches && tabsFor(view).length ? sectionOf(view).title : NAMES[view]);

export function updateSections(view) {
  rememberTab(view);
  const section = sectionOf(view), tabs = tabsFor(view), nav = $("#section-tabs");
  for (const b of document.querySelectorAll("[data-phone-section]")) {
    if (b.dataset.phoneSection === section.id) b.setAttribute("aria-current", "true");
    else b.removeAttribute("aria-current");
  }
  document.documentElement.dataset.section = section.id;
  nav.hidden = !tabs.length;
  nav.setAttribute("aria-label", section.title + " pages");
  // Drawn once for each section, so the button just pressed keeps the focus.
  const key = tabs.length ? section.id : "";
  if (nav.dataset.for !== key) {
    nav.dataset.for = key;
    nav.innerHTML = tabs.map(([v, label]) => '<button type="button" data-phone-page="' + v + '">' + label + "</button>").join("");
  }
  for (const b of nav.children) {
    if (b.dataset.phonePage === view) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
}

// Turning a tablet can cross the line between the two layouts. retitle() puts the
// right heading back, unless an open list has its own.
export const initMobileNavigation = (retitle) => phone.addEventListener("change", retitle);
