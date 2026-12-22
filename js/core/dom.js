const $ = (s) => document.querySelector(s);

const RM = matchMedia("(prefers-reduced-motion:reduce)");

function bump(el) {
  if (!el || RM.matches) return;
  el.classList.remove("bump");
  void el.offsetWidth;
  el.classList.add("bump");
}

const esc = (s) =>
  String(s == null ? "" : s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

export { $, RM, bump, esc };
