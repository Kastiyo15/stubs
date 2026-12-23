import { tween } from "../core/feedback.js";
import { $ } from "../core/dom.js";
import { viewState } from "../core/state.js";

function toast(t) {
  if (
    Date.now() - viewState.undoTime < 200 &&
    /^(Saved|Removed|Deleted|List deleted|Imported|Added to your watchlist)/i.test(t)
  )
    return;
  const el = $("#toast");
  if (el.classList.contains("on") && el.textContent !== t)
    tween(
      el,
      [
        { translate: "0 5px", opacity: 0.6 },
        { translate: "0 0", opacity: 1 },
      ],
      "--release-time",
    );
  el.textContent = t;
  el.classList.add("on");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("on"), 3600);
}

export { toast };
