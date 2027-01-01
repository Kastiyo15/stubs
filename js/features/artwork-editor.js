import { CANCEL, popup, tool } from "../components/dialog.js";
import { IMG } from "../core/constants.js";
import { $ } from "../core/dom.js";
import { entryById } from "../core/library.js";
import { render } from "../core/navigation.js";
import { safeImg } from "../core/validation.js";
import { openDetail } from "./title-details.js";
import { scorePath } from "../services/scores.js";
import { tmdb } from "../services/tmdb.js";
import { saveEntry } from "../services/writes.js";
import { statNote } from "../stats/charts.js";

async function artwork(e) {
  popup("Choose artwork", '<div id="art-editor">Loading artwork…</div>');
  const box = $("#art-editor"),
    path = scorePath(e),
    pick = { bd: e.bd, po: e.po, focus: e.focus };
  let d = {};
  try {
    d = await tmdb(path + "/images", {});
  } catch {}
  if (!box.isConnected) return;
  const strip = (key, label, images) => {
    const choices = [
      ...new Set([pick[key], ...(images || []).map((x) => safeImg(x.file_path))].filter(Boolean)),
    ].slice(0, 48);
    return (
      "<h3>" +
      label +
      '</h3><div class="artstrip">' +
      choices
        .map(
          (v) =>
            '<button data-art-key="' +
            key +
            '" data-choice="' +
            v +
            '" aria-label="Select ' +
            label +
            '" aria-pressed="' +
            (v === pick[key]) +
            '"><img alt="" loading="lazy" src="' +
            IMG +
            "w342" +
            v +
            '"></button>',
        )
        .join("") +
      "</div>"
    );
  };
  box.innerHTML =
    '<div id="art-preview"></div><label>Backdrop position <input type="range" id="focal" min="0" max="100" value="' +
    pick.focus +
    '"></label>' +
    strip("bd", "Backdrop", d.backdrops) +
    strip("po", "Poster", d.posters) +
    (!d.backdrops && !d.posters ? statNote("No alternatives available.") : "") +
    '<p class="hint">Applies to this entry. Existing rewatch entries keep their artwork.</p><div class="act-row">' + CANCEL + '<button class="btn pri" id="art-save">Save artwork</button></div>';
  const paint = () => {
    $("#art-preview").style.backgroundImage = pick.bd ? "url(" + IMG + "w780" + pick.bd + ")" : "none";
    $("#art-preview").style.backgroundPosition = "center " + pick.focus + "%";
  };
  paint();
  $("#focal").oninput = (ev) => {
    pick.focus = +ev.target.value;
    paint();
  };
  box.onclick = (ev) => {
    const b = ev.target.closest("[data-choice]");
    if (!b) return;
    pick[b.dataset.artKey] = b.dataset.choice;
    b.parentElement.querySelectorAll("button").forEach((n) => n.setAttribute("aria-pressed", n === b));
    paint();
  };
  $("#art-save").onclick = () => {
    const cur = entryById(e.id);
    if (!cur || cur.u !== e.u || scorePath(cur) !== path) {
      box.textContent = "Entry changed. Reopen it before saving.";
      return;
    }
    if (saveEntry({ ...cur, ...pick })) {
      tool.close();
      render();
      openDetail(e.id);
    }
  };
}

export { artwork };
