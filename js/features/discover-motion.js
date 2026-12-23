import { RM } from "../core/motion.js";
import { countTo, retire, tween, visible } from "../core/feedback.js";

export function featureChange(box, old, direction) {
  const next = box.firstElementChild;
  if (!old || !next || RM.matches || !visible(next)) return;
  const score = parseFloat(old.querySelector(".match-badge")?.textContent);
  const offset = direction * 18;
  old.inert = true;
  old.removeAttribute("data-key");
  old.setAttribute("aria-hidden", "true");
  old.classList.add("old-feature");
  box.append(old);
  retire(old, [{ opacity: 1 }, { opacity: 0 }], "--panel-time");
  const image = next.querySelector("img");
  tween(
    image,
    [
      { translate: offset + "px 0", scale: "1.04" },
      { translate: "0 0", scale: "1" },
    ],
    "--chart-time",
  );
  for (const [selector, delay] of [
    ["h2", 0],
    [".feature-meta", 45],
    ["p", 80],
  ]) {
    const node = next.querySelector(selector);
    if (node)
      tween(
        node,
        [
          { opacity: 0, translate: direction * 9 + "px 0" },
          { opacity: 1, translate: "0 0" },
        ],
        "--panel-time",
        delay,
      );
  }
  countTo(next.querySelector(".match-badge"), score, "--panel-time");
}

export function dismiss(strip, removed, added) {
  if (RM.matches || !strip) return;
  const before = new Map();
  for (const node of strip.children) {
    if (visible(node)) before.set(node.dataset.key, node.getBoundingClientRect().left);
  }
  const rect = removed?.getBoundingClientRect();
  const focused = removed?.contains(document.activeElement);
  const index = [...strip.children].indexOf(removed);
  const parent = strip.parentElement;
  return (next) => {
    if (focused)
      (
        next?.children[Math.min(index, next.children.length - 1)]?.querySelector(
          ".poster-choice",
        ) || parent.querySelector('[data-do="refresh"]')
      )?.focus({ preventScroll: true });
    if (next)
      for (const node of next.children) {
        const x = before.get(node.dataset.key);
        if (x === undefined || !visible(node)) continue;
        const dx = x - node.getBoundingClientRect().left;
        if (Math.abs(dx) > 1)
          tween(
            node,
            [{ translate: dx + "px 0" }, { translate: "0 0" }],
            "--card-time",
            added ? 110 : 20,
          );
      }
    if (!rect || !before.has(removed.dataset.key)) return;
    const base = parent.getBoundingClientRect();
    removed.inert = true;
    removed.removeAttribute("data-key");
    removed.classList.add("departing-pick");
    Object.assign(removed.style, {
      top: rect.top - base.top + "px",
      left: rect.left - base.left + "px",
      width: rect.width + "px",
    });
    parent.append(removed);
    retire(
      removed,
      [
        { opacity: 1, scale: "1" },
        { opacity: 0, scale: ".97" },
      ],
      "--menu-time",
      added ? 110 : 0,
    );
  };
}

export function confirmAdd(button) {
  if (!button || RM.matches || !visible(button)) return;
  const r = button.getBoundingClientRect();
  const tick = document.createElement("span");
  tick.className = "watch-confirm";
  tick.setAttribute("aria-hidden", "true");
  Object.assign(tick.style, {
    left: r.left + "px",
    top: r.top + "px",
    width: r.width + "px",
    height: r.height + "px",
  });
  tick.innerHTML =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M5 12L19 12"/><path d="M12 5L12 19"/></svg>' +
    (r.width > 84 ? " Added" : "");
  document.body.append(tick);
  // Rotate the two strokes around the new joint of the check.
  tick.querySelectorAll("path").forEach((path, i) => {
    tween(
      path,
      [
        { transform: "none" },
        {
          transform: i
            ? "translate(-2px,4px) rotate(42deg) translateY(-7px)"
            : "translate(-2px,4px) rotate(45deg) translateX(-4px) scaleX(.57)",
        },
      ],
      "--menu-time",
    )?.effect.updateTiming({ fill: "forwards" });
  });
  retire(
    tick,
    [
      { opacity: 1, scale: ".97" },
      { opacity: 1, scale: "1", offset: 0.62 },
      { opacity: 0, scale: "1" },
    ],
    "--chart-time",
  );
}
