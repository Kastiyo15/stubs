// Phones group the pages behind four buttons: each has a title and the pages that
// are its tabs. Pages in `also` belong to the section without having a tab.
export const SECTIONS = [
  { id: "home", title: "Stubs", tabs: [["home", "Home"], ["discover", "Discover"], ["calendar", "Calendar"]] },
  { id: "library", title: "Library", tabs: [["diary", "Diary"], ["watched", "Watched"], ["watch", "Watchlist"], ["lists", "Lists"]] },
  { id: "friends", title: "Friends", tabs: [["friends", "Friends"]] },
  { id: "profile", title: "Profile", tabs: [["profile", "Profile"], ["stats", "Stats"]], also: ["settings", "tags"] },
];
const hasTab = (section, view) => section.tabs.some(([v]) => v === view);
export const sectionOf = (view) => SECTIONS.find((s) => hasTab(s, view) || s.also?.includes(view)) || SECTIONS[0];
// The tabs to show above a page: none for a section with one page, or a page without a tab.
export const tabsFor = (view) => { const s = sectionOf(view); return s.tabs.length > 1 && hasTab(s, view) ? s.tabs : []; };

// The tab each section was last left on, until the app closes.
const last = {};
export function rememberTab(view) { const s = sectionOf(view); if (hasTab(s, view)) last[s.id] = view; }
export const reopen = (id) => last[id] || SECTIONS.find((s) => s.id === id).tabs[0][0];
// What a section's button does: where to go, or "top" to scroll up first.
// inside: a list, person or other page is open within the current one.
export function pressSection(id, view, { inside = false, scrolled = false } = {}) {
  const s = sectionOf(view);
  if (s.id !== id) return reopen(id);
  if (scrolled) return "top";
  if (inside) return view;
  return hasTab(s, view) ? s.tabs[0][0] : reopen(id);
}
