import { animate, RM } from "../core/motion.js";

let origin, flight, entrance, interrupted;
const sheet = () => document.getElementById("sheet");
const visible = (r) =>
  r &&
  r.width &&
  r.height &&
  r.bottom > 0 &&
  r.top < innerHeight &&
  r.right > 0 &&
  r.left < innerWidth;

export function interruptPanel() {
  entrance?.cancel();
  flight?.cancel();
}

export function preparePanel(detail) {
  interrupted = activeCrop();
  interruptPanel();
  const el = sheet();
  el.classList.toggle("detail-motion", detail);
  if (!detail) {
    origin = interrupted = null;
    el.style.removeProperty("transform-origin");
    el.style.removeProperty("--panel-out");
  }
  // Measure the final, untransformed destination before the first paint.
  if (detail && !el.classList.contains("on") && !RM.matches) el.classList.add("measuring-panel");
}

function sourceFor(id) {
  if (!origin || origin.id !== id) return;
  if (origin.button.isConnected) return origin.button;
  return [...document.querySelectorAll("#app .cmain")].find(
    (b) => (b.dataset.id || b.dataset.detail) === id && visible(b.getBoundingClientRect()),
  );
}

function activeCrop() {
  return flight?.playState === "running" ? flight.effect.target.getBoundingClientRect() : null;
}

function travel(button, reverse, from) {
  const art = button?.querySelector(".cimg,img");
  const poster = sheet().querySelector(".detail-poster");
  const target = poster || sheet().querySelector(".detail-cover");
  if (!art || !target || RM.matches) return;
  const a = art.getBoundingClientRect(),
    b = target.getBoundingClientRect();
  if (!visible(a) || !visible(b) || b.top < sheet().getBoundingClientRect().top - 5) return;
  const image =
    art.tagName === "IMG"
      ? "url(" + JSON.stringify(art.src) + ")"
      : art.style.getPropertyValue("--img");
  if (!image) return;
  const copy = document.createElement("div");
  copy.className = "shared-art";
  copy.setAttribute("aria-hidden", "true");
  copy.style.backgroundImage = image;
  copy.style.backgroundPosition = getComputedStyle(art).backgroundPosition.split(",")[0];
  // A separate crop dissolves from landscape artwork into the portrait.
  if (poster && !poster.classList.contains("broken")) {
    const face = document.createElement("div");
    face.style.backgroundImage = "url(" + JSON.stringify(poster.src) + ")";
    copy.append(face);
    const fade = [{ opacity: 0 }, { opacity: 1 }];
    animate(face, reverse ? fade.reverse() : fade, "--panel-time", "--ease");
  }
  document.body.append(copy);
  const frame = (r) => ({
    transform: "translate3d(" + r.left + "px," + r.top + "px,0)",
    width: r.width + "px",
    height: r.height + "px",
  });
  const [start, end] = reverse ? [b, a] : [a, b];
  flight = animate(
    copy,
    [
      { ...frame(from || start), opacity: 1 },
      { offset: 0.84, opacity: 1 },
      { ...frame(end), opacity: 0 },
    ],
    "--panel-time",
  );
  const remove = () => copy.remove();
  if (flight) flight.finished.then(remove, remove);
  else remove();
}

export function revealDetail(id, button, refresh) {
  const el = sheet();
  const first = el.classList.contains("measuring-panel");
  if (first || button) origin = button ? { id, button } : null;
  if (RM.matches || refresh) {
    el.classList.remove("measuring-panel");
    return;
  }
  const rect = el.getBoundingClientRect();
  const r = button?.getBoundingClientRect();
  const mobile = innerWidth < 900;
  const x = visible(r) ? r.left + r.width / 2 - rect.left : rect.width / 2;
  const y = visible(r) ? r.top + r.height / 2 - rect.top : rect.height / 2;
  el.style.transformOrigin =
    Math.min(rect.width, Math.max(0, x)) + "px " + Math.min(rect.height, Math.max(0, y)) + "px";
  const dx = mobile ? 0 : Math.max(-64, Math.min(64, (x - rect.width / 2) * 0.12));
  const dy = mobile ? 64 : Math.max(-34, Math.min(34, (y - rect.height / 2) * 0.12));
  const offset = "translate(" + dx + "px," + dy + "px) scale(.97)";
  el.style.setProperty("--panel-out", offset);
  if (first) travel(button, false, interrupted);
  interrupted = null;
  el.classList.remove("measuring-panel");
  if (first)
    entrance = animate(
      el,
      [
        { transform: offset, opacity: 0.12 },
        { transform: "none", opacity: 1 },
      ],
      "--panel-time",
    );
  for (const [selector, delay] of [
    [".detail-cover", 0],
    [".hero-t > div > b", 60],
    [".hero-info", 105],
    [".drate,.pills", 135],
  ]) {
    for (const node of el.querySelectorAll(selector)) {
      const a = animate(
        node,
        [
          { opacity: 0, translate: "0 9px" },
          { opacity: 1, translate: "0 0" },
        ],
        "--panel-time",
      );
      a?.effect.updateTiming({ delay, fill: "backwards" });
    }
  }
}

export function returnDetail(id) {
  const button = sourceFor(id);
  const from = activeCrop();
  interruptPanel();
  origin = null;
  if (button && !RM.matches) travel(button, true, from);
}
