import { animate, RM } from "../core/motion.js";

const folds = new WeakMap();
// Keep form values intact and hide closing controls from keyboard navigation
// immediately. Measure pixels for browsers without intrinsic size transitions.
export function fieldVisible(field, show) {
  const previous = folds.get(field);
  if (previous && field.inert === !show) return;
  if (!previous && field.hidden === !show) return;
  const live =
    !RM.matches &&
    field.closest(".sbody") &&
    field.parentElement.offsetWidth &&
    !field.closest("details:not([open])");
  const height = live ? field.getBoundingClientRect().height : 0;
  const style = getComputedStyle(field);
  const start = {
    height: height + "px",
    marginBottom: height ? style.marginBottom : "0px",
    opacity: height ? style.opacity : 0,
  };
  previous?.cancel();
  folds.delete(field);
  field.hidden = !show;
  field.inert = !show;
  field.classList.remove("changing-field");
  if (!live) return;
  field.hidden = false;
  const end = {
    height: show ? field.offsetHeight + "px" : "0px",
    marginBottom: show ? style.marginBottom : "0px",
    opacity: show ? 1 : 0,
  };
  field.classList.add("changing-field");
  const a = animate(field, [start, end], "--fold-time", "--ease");
  const finish = () => {
    if (folds.get(field) !== a) return;
    folds.delete(field);
    field.hidden = !show;
    field.classList.remove("changing-field");
  };
  if (a) {
    folds.set(field, a);
    a.finished.then(finish, finish);
  } else finish();
}

export function accent(node, on = true) {
  if (!node || RM.matches) return;
  const icon = node.querySelector(".fi,.heart-icon") || node;
  icon
    .getAnimations()
    .filter((a) => a.id === "mark")
    .forEach((a) => a.cancel());
  const lift = icon === node ? "1.055" : "1.16";
  const a = animate(
    icon,
    [
      { scale: ".97", rotate: "0deg" },
      { scale: on ? lift : "1.03", rotate: on ? "-6deg" : "3deg", offset: 0.38 },
      { scale: "1", rotate: "0deg" },
    ],
    "--pill-time",
    "--ease",
  );
  if (a) a.id = "mark";
}

export function markCard(id, flag, on) {
  if (RM.matches) return;
  const buttons = document.querySelectorAll("#app .cmain");
  for (const button of buttons) {
    if ((button.dataset.id || button.dataset.detail) !== id) continue;
    const card = button.closest(".card");
    const r = card?.getBoundingClientRect();
    if (!r?.width || r.top >= innerHeight || r.bottom <= 0 || r.right <= 0 || r.left >= innerWidth)
      continue;
    if (flag)
      accent(
        card.querySelector(flag === "fav" ? ".favi" : ".heart") || card.querySelector(".qa"),
        on,
      );
    const rim = document.createElement("span");
    rim.className = "saved-rim";
    rim.setAttribute("aria-hidden", "true");
    card.append(rim);
    const a = animate(
      rim,
      [{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 0 }],
      "--confirm-time",
      "--ease",
    );
    const clear = () => rim.remove();
    if (a) a.finished.then(clear, clear);
    else clear();
  }
}

// Local writes finish synchronously. The non-interactive copy carries the
// confirmation through dismissal without keeping the form or a timer open.
let confirmation;
export function saving(button) {
  confirmation?.cancel();
  if (!button) return () => {};
  const label = button.textContent;
  const rect = button.getBoundingClientRect();
  // The actions row must not wrap when the confirmation label gets longer.
  if (rect.width) button.style.inlineSize = button.offsetWidth + "px";
  button.disabled = true;
  button.textContent = "Saving…";
  button.setAttribute("aria-busy", "true");
  return (success) => {
    button.removeAttribute("aria-busy");
    button.disabled = success;
    if (!success) button.style.removeProperty("inline-size");
    button.textContent = success ? "Saved ✓" : label;
    if (!success || RM.matches || !rect.width) return;
    button.style.visibility = "hidden";
    const copy = document.createElement("div");
    copy.className = "save-confirm btn pri";
    copy.inert = true;
    const width = Math.max(106, rect.width);
    copy.style.cssText =
      "width:" +
      width +
      "px;height:" +
      rect.height +
      "px;top:" +
      rect.top +
      "px;left:" +
      Math.max(6, Math.min(innerWidth - width - 6, rect.right - width)) +
      "px";
    copy.innerHTML = "<span>Saving…</span><span>Saved ✓</span>";
    document.body.append(copy);
    confirmation = animate(
      copy,
      [
        { scale: ".97", opacity: 1 },
        { scale: "1", opacity: 1, offset: 0.75 },
        { scale: "1", opacity: 0, translate: "0 -6px" },
      ],
      "--confirm-time",
      "--ease",
    );
    const clear = () => copy.remove();
    if (confirmation) confirmation.finished.then(clear, clear);
    else clear();
  };
}
export function clearConfirmation() {
  confirmation?.cancel();
}
