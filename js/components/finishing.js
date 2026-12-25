import { tween, visible } from "../core/feedback.js";
import { RM } from "../core/motion.js";

export function addClearButton(input) {
  if (input.nextElementSibling?.classList.contains("clear-query")) return;
  {
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "clear-query";
    clear.setAttribute("aria-label", "Clear search");
    clear.textContent = "×";
    input.after(clear);
    clear.onclick = (event) => {
      event.preventDefault();
      input.value = "";
      input.focus({ preventScroll: true });
      input.dispatchEvent(new Event("input", { bubbles: true }));
      tween(
        input,
        [
          { opacity: 0.5, translate: "3px 0" },
          { opacity: 1, translate: "0 0" },
        ],
        "--release-time",
      );
    };
  }
}

export function initFinishing() {
  for (const input of document.querySelectorAll(".search input[type=search]")) addClearButton(input);
  // Replacing an identical empty state should not replay its entrance.
  const states = new WeakMap();
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      const parent = record.target;
      const empty = parent.querySelector(":scope > .empty");
      if (!empty) {
        states.delete(parent);
        continue;
      }
      if (!RM.matches && states.get(parent) !== empty.textContent && visible(empty))
        tween(empty, [
          { opacity: 0.55, translate: "0 5px" },
          { opacity: 1, translate: "0 0" },
        ]);
      states.set(parent, empty.textContent);
    }
  });
  for (const host of document.querySelectorAll("#list,#wlist,#llist,#smart-titles,#stats,#home"))
    observer.observe(host, { childList: true });
}

export function countdown(box, ms) {
  box.querySelector(".undo-clock")?.remove();
  const bar = document.createElement("i");
  bar.className = "undo-clock";
  bar.setAttribute("aria-hidden", "true");
  bar.style.setProperty("--remaining", ms + "ms");
  box.append(bar);
}

export function pageIndicator(nav, previous) {
  const selected = nav.querySelector("[aria-current=page]");
  if (!selected || !previous || RM.matches || !visible(selected)) return;
  const dx = previous.left - selected.getBoundingClientRect().left;
  if (Math.abs(dx) < 1) return;
  const pill = document.createElement("i");
  pill.className = "page-glide";
  pill.setAttribute("aria-hidden", "true");
  selected.append(pill);
  const a = tween(pill, [{ translate: dx + "px 0" }, { translate: "0 0" }], "--pill-time");
  const clear = () => pill.remove();
  if (a) a.finished.then(clear, clear);
  else clear();
}

export function reviewActions(node, label) {
  if (!node) return;
  const controls = document.createElement("div");
  controls.className = "review-controls";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "plink";
  copy.textContent = "Copy " + label;
  const result = document.createElement("span");
  result.setAttribute("role", "status");
  controls.append(copy, result);
  node.after(controls);
  let timer;
  copy.onclick = async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(node.textContent);
      result.textContent = "Copied ✓";
    } catch {
      result.textContent = "Couldn’t copy. Select the text to copy it manually.";
    }
    tween(result, [
      { opacity: 0.35, translate: "0 3px" },
      { opacity: 1, translate: "0 0" },
    ]);
    timer = setTimeout(() => (result.textContent = ""), 3000);
  };
  if (node.scrollHeight <= 172) return;
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "plink";
  toggle.textContent = "Read more";
  node.classList.add("short-review");
  toggle.setAttribute("aria-controls", node.id);
  toggle.setAttribute("aria-expanded", "false");
  controls.prepend(toggle);
  let move;
  toggle.onclick = () => {
    const start = node.getBoundingClientRect().height;
    move?.cancel();
    const collapsed = node.classList.toggle("short-review");
    toggle.textContent = collapsed ? "Read more" : "Show less";
    toggle.setAttribute("aria-expanded", String(!collapsed));
    move = tween(
      node,
      [{ height: start + "px" }, { height: node.offsetHeight + "px" }],
      "--fold-time",
    );
    if (collapsed && node.getBoundingClientRect().top < 0)
      node.scrollIntoView({ block: "nearest" });
  };
}
