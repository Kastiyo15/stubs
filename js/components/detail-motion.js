// The detail panel uses its own CSS transition. Artwork stays in its original container.
export function preparePanel(detail) {
  const el = document.getElementById("sheet");
  el.classList.toggle("detail-motion", detail);
  if (detail && !el.classList.contains("on")) {
    // Apply the panel's closed geometry before transitioning to its open state.
    void el.offsetWidth;
  }
}
