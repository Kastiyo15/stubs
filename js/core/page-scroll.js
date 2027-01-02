// Installed mobile apps scroll within their content frame. Ordinary browser
// tabs and desktop keep native document scrolling. All navigation/restoration
// uses the same API so it works in either layout.
export function pageScroller() {
  return document.documentElement.classList.contains("mobile-app-shell")
    ? document.querySelector("#app > .main") || document.scrollingElement
    : document.scrollingElement;
}

export function pageScrollY() {
  return pageScroller()?.scrollTop || 0;
}

export function scrollPage(top = 0, smooth = false) {
  const scroller = pageScroller();
  if (scroller) scroller.scrollTo({ top, left: 0, behavior: smooth ? "smooth" : "auto" });
}
