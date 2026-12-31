import { showTab } from "../components/page-hero.js";
import { RM } from "../core/motion.js";
import { countTo, numericLabel, tween, visible } from "../core/feedback.js";

const history = new Map();
const GROUPS = ".stat-kpi,.panel,.ov-lead";
const ranked = ".rank-line,.person-line";
const bars = ".bar > i,.split > i,.col > i,.era > i";
let observer, tip, anchor, activeSection, nativeTitle;

function rowKey(row) {
  return row.dataset.fx + "|" + row.dataset.fv;
}

function describe(group, index) {
  const heading =
    group.querySelector("h3")?.textContent || group.querySelector("span")?.textContent;
  return group.classList.contains("stat-kpi") ? "kpi:" + heading : heading || String(index);
}

// Capture only visible rankings before a same-section change. A tab switch
// must never fly rows in from an unrelated chart.
export function beforeStats(root, section, entering = false) {
  observer?.disconnect();
  observer = null;
  if (entering || activeSection !== section) history.delete(section);
  hideTip();
  const positions = new Map();
  if (!entering && activeSection === section && !RM.matches) {
    for (const row of root.querySelectorAll(ranked)) {
      if (visible(row))
        positions.set(
          describe(row.closest(".panel")) + rowKey(row),
          row.getBoundingClientRect().top,
        );
    }
  }
  activeSection = section;
  return positions;
}

const play = (node, frames, delay = 0) =>
  tween(node, frames, "--stats-time", delay, "--stats-ease");

export function afterStats(root, section, positions) {
  showTab(root);
  const cache = history.get(section) || new Map();
  history.set(section, cache);
  const tasks = new Map();
  const groups = [...root.querySelectorAll(GROUPS)];
  const current = new IntersectionObserver(
    (entries) => {
      if (observer !== current) return;
      for (const entry of entries) {
        if (!entry.isIntersecting || !entry.target.isConnected) continue;
        current.unobserve(entry.target);
        const callbacks = tasks.get(entry.target);
        tasks.delete(entry.target);
        callbacks?.forEach((fn) => fn());
      }
    },
    { threshold: 0.05 },
  );
  observer = current;
  // Observe the actual chart or bar, so an early glimpse of its heading
  // cannot consume a reveal for content further down the page.
  function watch(node, fn) {
    if (!node) return;
    if (!tasks.has(node)) {
      tasks.set(node, []);
      current.observe(node);
    }
    tasks.get(node).push(fn);
  }
  for (const [index, group] of groups.entries()) {
    const key = describe(group, index);
    const values = cache.get(key) || new Map();
    cache.set(key, values);
    const owned = (selector) =>
      [...group.querySelectorAll(selector)].filter(
        (node) => node.closest(GROUPS) === group,
      );
    function change(node, id, value, fn) {
      if (values.has(id) && values.get(id) === value) return;
      watch(node, () => {
        const previous = values.get(id);
        values.set(id, value);
        if (!RM.matches) fn(previous);
      });
    }
    function counter(node, id, target = node) {
      if (!node) return;
      const n = numericLabel(node.textContent);
      if (Number.isFinite(n))
        change(target, id, n, (from) => countTo(node, from ?? 0, "--stats-time", "--stats-ease"));
    }

    counter(group.querySelector(":scope > b,.ov-num"), "count", group);
    const ring = owned(".stat-ring")[0];
    if (ring) {
      counter(ring.querySelector("b"), "ring-count", ring);
      const share = ring.style.getPropertyValue("--share");
      change(ring, "ring", share, (last) => {
        if (last == null) play(ring, [{ "--sweep": "0deg" }, { "--sweep": "360deg" }]);
        else play(ring, [{ "--share": last }, { "--share": share }]);
      });
    }

    for (const row of owned(ranked)) {
      const y = positions.get(key + rowKey(row));
      if (y == null || !visible(row)) continue;
      const dy = y - row.getBoundingClientRect().top;
      if (Math.abs(dy) > 1 && Math.abs(dy) < innerHeight)
        tween(row, [{ translate: "0 " + dy + "px" }, { translate: "0 0" }], "--card-time");
    }
    owned(bars).forEach((bar, i) => {
      const rank = bar.closest(".rank-line");
      const id = rank ? "rank:" + rowKey(rank) : "bar:" + i;
      const axis = bar.style.height ? "height" : "width";
      const size = bar.style[axis];
      if (!size) return;
      const host = bar.closest(".col,.era,.bar,.split");
      const chart = host.closest(".cols,.eras") || host;
      const delay = chart.matches(".cols,.eras")
        ? Math.min([...chart.children].indexOf(host) * 28, 210)
        : 0;
      change(chart, id, size, (start) => {
        if (bar.classList.contains("z")) return;
        play(
          bar,
          [{ [axis]: start || "0" + (size.endsWith("%") ? "%" : "px") }, { [axis]: size }],
          delay,
        );
      });
      if (host.matches(".col,.era")) counter(host.querySelector("em,b"), "label:" + i, chart);
      if (rank) counter(rank.querySelector("b"), "rank-count:" + rowKey(rank), host);
    });

    for (const line of owned(".stat-line")) {
      const points = line.querySelector("polyline")?.getAttribute("points");
      if (!points) continue;
      change(line, "path", points, () => {
        play(line.querySelector("svg"), [
          { clipPath: "inset(0 100% 0 0)" },
          { clipPath: "inset(0 0 0 0)" },
        ]);
        const buttons = [...line.querySelectorAll("button")];
        for (const [i, dot] of buttons.entries())
          play(dot, [{ opacity: 0 }, { opacity: 1 }], Math.min(i * 70, 350));
      });
    }

    for (const [i, map] of owned(".stat-heat,.world-map,.stat-plot").entries()) {
      const signature = [...map.querySelectorAll("[data-country],button:not(:disabled)")]
        .map(
          (n) =>
            (n.getAttribute("title") || n.querySelector("title")?.textContent || n.textContent) +
            "|" +
            n.getAttribute("class") +
            "|" +
            n.getAttribute("style"),
        )
        .join("|");
      change(map, "map:" + i, signature, () => {
        if (map.matches(".world-map")) play(map, [{ opacity: 0.45 }, { opacity: 1 }]);
        else
          play(map, [
            {
              clipPath: map.matches(".stat-heat") ? "inset(0 100% 0 0)" : "inset(100% 0 0 0)",
            },
            { clipPath: "inset(0 0 0 0)" },
          ]);
      });
    }
  }
  bindTips(root);
}

function hideTip() {
  tip?.remove();
  if (anchor && nativeTitle) anchor.setAttribute("title", nativeTitle);
  nativeTitle = null;
  anchor?.classList.remove("chart-active");
  anchor = null;
}

function bindTips(root) {
  if (tip) return;
  tip = document.createElement("div");
  tip.className = "chart-tip";
  tip.setAttribute("aria-hidden", "true");
  const selectors =
    ".col,.rank-line,.row,.era,.stat-line button,.stat-heat button,.stat-plot button,.world-map [data-country]";
  function show(event) {
    const item = event.target.closest?.(selectors);
    if (!item || item === anchor || !root.contains(item) || event.pointerType === "touch") return;
    hideTip();
    let text = item.getAttribute("title") || item.querySelector("title")?.textContent;
    if (item.matches(".col"))
      text =
        item.querySelector("small").textContent +
        " · " +
        (item.querySelector("em")?.textContent || "0");
    if (item.closest(".stat-line")) text += " · " + item.textContent + " ★";
    if (!text)
      text = [...item.children]
        .map((n) => n.textContent.trim())
        .filter(Boolean)
        .join(" · ");
    if (!text) return;
    nativeTitle = item.getAttribute("title");
    if (nativeTitle) item.removeAttribute("title");
    anchor = item;
    item.classList.add("chart-active");
    tip.textContent = text;
    document.body.append(tip);
    const r = item.getBoundingClientRect(),
      w = tip.offsetWidth,
      h = tip.offsetHeight;
    tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + (r.width - w) / 2)) + "px";
    tip.style.top = (r.top > h + 10 ? r.top - h - 7 : r.bottom + 7) + "px";
    tween(
      tip,
      [
        { opacity: 0, translate: "0 3px" },
        { opacity: 1, translate: "0 0" },
      ],
      "--tip-time",
    );
  }
  for (const event of ["pointerover", "focusin"]) root.addEventListener(event, show);
  for (const event of ["pointerout", "focusout"])
    root.addEventListener(event, (e) => {
      if (anchor && !anchor.contains(e.relatedTarget)) hideTip();
    });
  root.addEventListener(
    "toggle",
    (event) => {
      const box = event.target;
      if (!box.matches("details.stat-more") || !box.open || RM.matches) return;
      for (const [i, node] of [...box.querySelectorAll(ranked)].slice(0, 8).entries())
        tween(
          node,
          [
            { opacity: 0.6, translate: "0 4px" },
            { opacity: 1, translate: "0 0" },
          ],
          "--menu-time",
          i * 15,
        );
    },
    true,
  );
  window.addEventListener("scroll", hideTip, true);
  window.addEventListener("resize", hideTip);
  document.addEventListener("click", hideTip, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hideTip();
  });
}
