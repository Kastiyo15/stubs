import { RM } from "../core/motion.js";
import { countTo, tween, visible } from "../core/feedback.js";

const history = new Map();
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
export function beforeStats(root, section) {
  observer?.disconnect();
  hideTip();
  const positions = new Map();
  if (activeSection === section && !RM.matches) {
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

function draw(group, last, positions, key) {
  const values = new Map();
  const num = group.querySelector(":scope > b,.stat-ring b");
  if (num) {
    const n = parseFloat(num.textContent);
    values.set("count", n);
    countTo(num, last?.get("count") ?? 0);
  }
  const rows = [...group.querySelectorAll(ranked)];
  for (const row of rows) {
    const y = positions.get(key + rowKey(row));
    if (y == null || !visible(row)) continue;
    const dy = y - row.getBoundingClientRect().top;
    if (Math.abs(dy) > 1 && Math.abs(dy) < innerHeight)
      tween(row, [{ translate: "0 " + dy + "px" }, { translate: "0 0" }], "--card-time");
  }
  group.querySelectorAll(bars).forEach((bar, i) => {
    const rank = bar.closest(".rank-line");
    const id = rank ? "rank:" + rowKey(rank) : "bar:" + i;
    const axis = bar.style.height ? "height" : "width";
    const size = bar.style[axis];
    values.set(id, size);
    if (!size || last?.get(id) === size || !visible(bar) || bar.classList.contains("z")) return;
    const delay = bar.closest(".stat-bins") ? Math.min(i * 17, 150) : 0;
    const start = last?.get(id);
    if (start) tween(bar, [{ [axis]: start }, { [axis]: size }], "--chart-time", delay);
    else
      tween(
        bar,
        [
          { clipPath: axis === "height" ? "inset(100% 0 0 0)" : "inset(0 100% 0 0)" },
          { clipPath: "inset(0 0 0 0)" },
        ],
        "--chart-time",
        delay,
      );
  });
  const ring = group.querySelector(".stat-ring");
  if (ring) {
    const share = ring.style.getPropertyValue("--share");
    values.set("ring", share);
    if (!last) tween(ring, [{ "--sweep": "0deg" }, { "--sweep": "360deg" }], "--chart-time");
    else if (last.get("ring") !== share)
      tween(ring, [{ "--share": last.get("ring") || "0%" }, { "--share": share }], "--chart-time");
  }
  const line = group.querySelector(".stat-line polyline");
  if (line) {
    const points = line.getAttribute("points");
    values.set("path", points);
    if (last?.get("path") !== points) {
      const matrix = line.getScreenCTM();
      let length = 0;
      if (matrix)
        for (let i = 1; i < line.points.numberOfItems; i++) {
          const a = line.points.getItem(i - 1).matrixTransform(matrix),
            b = line.points.getItem(i).matrixTransform(matrix);
          length += Math.hypot(a.x - b.x, a.y - b.y);
        }
      if (length)
        tween(
          line,
          [
            { strokeDasharray: String(length), strokeDashoffset: String(length) },
            { strokeDasharray: String(length), strokeDashoffset: "0" },
          ],
          "--chart-time",
        );
      tween(
        group.querySelector(".stat-line polygon"),
        [{ opacity: 0 }, { opacity: 1 }],
        "--chart-time",
        80,
      );
    }
  }
  for (const map of group.querySelectorAll(".stat-heat,.world-map")) {
    const signature = [...map.querySelectorAll("[data-country],button:not(:disabled)")]
      .map((n) => n.getAttribute("title") || n.textContent)
      .join("|");
    values.set("map", signature);
    if (last?.get("map") !== signature)
      tween(
        map,
        [
          { opacity: 0.35, translate: "0 4px" },
          { opacity: 1, translate: "0 0" },
        ],
        "--chart-time",
      );
  }
  return values;
}

export function afterStats(root, section, positions) {
  const cache = history.get(section) || new Map();
  history.set(section, cache);
  const groups = [...root.querySelectorAll(".stat-kpi,.stat-grid > .panel")];
  function reveal(group) {
    const key = describe(group, groups.indexOf(group));
    cache.set(key, draw(group, cache.get(key), positions, key));
  }
  if (typeof IntersectionObserver !== "undefined") {
    const current = new IntersectionObserver((entries) => {
      if (observer !== current) return;
      for (const e of entries)
        if (e.isIntersecting && e.target.isConnected) {
          current.unobserve(e.target);
          reveal(e.target);
        }
    });
    observer = current;
  }
  for (const group of groups) {
    if (visible(group) || !observer) reveal(group);
    else observer.observe(group);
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
