import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { suggestionList } from "../core/discover-search-ranking.js";
import { safeImg } from "../core/validation.js";

const types = { movie: "Film", tv: "TV", person: "Person", company: "Studio" };

function optionMarkup(row, i) {
  const title = row.title || row.name;
  const year = String(row.release_date || row.first_air_date || "").slice(0, 4);
  const meta = [
    types[row.media_type],
    row.media_type === "person" ? row.known_for_department : row.media_type === "company" ? row.origin_country : /^\d{4}$/.test(year) ? year : "",
  ].filter(Boolean).join(" · ");
  const path = safeImg(row.poster_path || row.profile_path || row.logo_path);
  return '<div class="disc-suggest-option" role="option" aria-selected="false" id="disc-suggest-' + i + '" data-option="' + i + '">' +
    '<span class="disc-suggest-art ' + (row.media_type === "company" ? "studio" : "") + '">' +
    (path ? '<img alt="" src="' + IMG + 'w92' + path + '">' : '<span aria-hidden="true">' + esc(String(title).trim().slice(0, 2)) + '</span>') + '</span>' +
    '<span class="disc-suggest-copy"><b>' + esc(title) + '</b><small>' + esc(meta) + '</small></span>' +
    '<span class="disc-suggest-arrow" aria-hidden="true">›</span></div>';
}

// One controller for the life of the toolbar. The input remains mounted when
// the feed switches between browsing and searching (important on mobile).
export function bindDiscoverAutocomplete(input, list, { search, select, kind, invalidate, enabled }) {
  const wrap = list.parentElement;
  let timer, seq = 0, rows = [], index = -1, composing = false, last = null, dismissed = false, initialDirection = 0;

  function highlight(next) {
    index = next;
    for (const [i, option] of [...list.querySelectorAll("[role=option]")].entries())
      option.setAttribute("aria-selected", String(i === index));
    const active = list.querySelector('[data-option="' + index + '"]');
    if (active) {
      input.setAttribute("aria-activedescendant", active.id);
      // Scroll just the list, not the page underneath the search field.
      const r = active.getBoundingClientRect(), box = list.getBoundingClientRect();
      if (r.top < box.top) list.scrollTop += r.top - box.top;
      else if (r.bottom > box.bottom) list.scrollTop += r.bottom - box.bottom;
    } else input.removeAttribute("aria-activedescendant");
  }
  function hide() {
    list.hidden = true;
    list.replaceChildren();
    rows = [];
    index = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function close() {
    clearTimeout(timer);
    timer = null;
    dismissed = true;
    initialDirection = 0;
    seq++;
    hide();
  }
  function dismiss() { dismissed = true; initialDirection = 0; hide(); }
  function layout() {
    if (list.hidden) return;
    const visual = window.visualViewport, r = input.closest(".search").getBoundingClientRect();
    let top = visual?.offsetTop || 0, bottom = top + (visual?.height || window.innerHeight);
    if (document.documentElement.classList.contains("mobile-app-shell")) {
      const frame = input.closest(".main")?.getBoundingClientRect();
      if (frame) {
        if (!document.documentElement.classList.contains("mobile-keyboard-open")) {
          top = frame.top; bottom = frame.bottom;
        } else {
          top = Math.max(top, frame.top); bottom = Math.min(bottom, frame.bottom);
        }
      }
    }
    const below = bottom - r.bottom - 12, above = r.top - top - 12;
    const up = below < 150 && above > below;
    list.classList.toggle("above", up);
    list.style.maxHeight = Math.max(88, Math.min(410, up ? above : below)) + "px";
  }
  function paint(query, data) {
    if (!enabled() || document.activeElement !== input || input.value.trim() !== query) return;
    rows = suggestionList(query, data.rows || [], kind());
    if (!rows.length) return hide();
    list.innerHTML = rows.map(optionMarkup).join("") +
      '<div class="disc-suggest-option disc-suggest-all" role="option" aria-selected="false" id="disc-suggest-' + rows.length + '" data-option="' + rows.length + '"><span class="disc-suggest-copy"><b>See all results for “' + esc(query) + '”</b></span><span class="disc-suggest-arrow" aria-hidden="true">↵</span></div>';
    list.hidden = false;
    list.scrollTop = 0;
    input.setAttribute("aria-expanded", "true");
    layout();
    highlight(initialDirection === 1 ? 0 : initialDirection === -1 ? rows.length : -1);
    initialDirection = 0;
  }
  async function run(show = true) {
    clearTimeout(timer);
    timer = null;
    const query = input.value.trim(), my = ++seq;
    hide();
    try {
      const data = await search(query);
      if (my !== seq || input.value.trim() !== query || !enabled()) return;
      last = {query, data, kind: kind()};
      if (show && !dismissed && query.length >= 2 && data) paint(query, data);
    } catch {
      // Search results own the network error message, not the dropdown.
    }
  }
  function type() {
    if (composing) return;
    close();
    invalidate();
    dismissed = false;
    if (!input.value.trim()) return void run(false);
    timer = setTimeout(() => run(), 300);
  }
  function reopen(direction = 0) {
    const query = input.value.trim();
    if (!enabled() || query.length < 2 || !list.hidden) return;
    dismissed = false;
    initialDirection = direction;
    if (last?.query === query && last.kind === kind() && last.data) paint(query, last.data);
    else run();
  }
  function choose(i) {
    const row = rows[i];
    close();
    if (row) { if (row.media_type === "company") input.blur(); select(row); }
    else { input.blur(); run(false); }
  }
  input.addEventListener("compositionstart", () => { composing = true; close(); invalidate(); });
  input.addEventListener("compositionend", () => { composing = false; type(); });
  input.addEventListener("input", ev => { if (!ev.isComposing) type(); });
  input.addEventListener("click", () => reopen());
  input.addEventListener("blur", dismiss);
  input.addEventListener("keydown", ev => {
    if (composing || ev.isComposing || ev.keyCode === 229) return;
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      if (list.hidden) { if (input.value.trim().length < 2) return; ev.preventDefault(); reopen(ev.key === "ArrowDown" ? 1 : -1); return; }
      ev.preventDefault();
      const total = rows.length + 1;
      highlight(index < 0 ? (ev.key === "ArrowDown" ? 0 : total - 1) :
        (index + (ev.key === "ArrowDown" ? 1 : -1) + total) % total);
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      if (!list.hidden && index >= 0) return choose(index);
      close();
      input.blur();
      run(false);
    } else if (ev.key === "Escape") {
      if (!list.hidden || timer) {
        ev.preventDefault(); ev.stopPropagation(); dismiss();
      } else if (input.value) {
        ev.preventDefault(); ev.stopPropagation(); input.value = ""; invalidate(); run(false);
      }
    }
  });
  // Options are non-focusable; mouse interaction must not blur the input
  // before click. Touch keeps its native vertical scrolling.
  list.addEventListener("mousedown", ev => ev.preventDefault());
  list.addEventListener("click", ev => {
    const option = ev.target.closest("[data-option]");
    if (option && list.contains(option)) choose(Number(option.dataset.option));
  });
  document.addEventListener("pointerdown", ev => { if (!wrap.contains(ev.target)) dismiss(); });
  window.addEventListener("resize", layout, {passive: true});
  window.addEventListener("scroll", layout, {passive: true, capture: true});
  window.visualViewport?.addEventListener("resize", layout, {passive: true});
  window.visualViewport?.addEventListener("scroll", layout, {passive: true});
  return { close, reset() { close(); last = null; } };
}
