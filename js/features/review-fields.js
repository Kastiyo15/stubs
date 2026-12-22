import { opts, popup } from "../components/dialog.js";
import { ratingOpts, stars } from "../components/ratings.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { addUnique, cleanName, fmtDate, union } from "../core/format.js";
import { raw } from "../core/library.js";
import { dimensions, palette } from "../core/review-data.js";
import { editor } from "../core/state.js";

function tagPills(e, edit = false) {
  return e.tags
    .map(
      (t, i) =>
        '<button type="button" class="user-tag" style="--tc:' +
        e.tagColors[t] +
        '" ' +
        (edit
          ? 'data-untag="' + i + '" aria-label="Remove ' + esc(t) + '"'
          : 'data-tag-search="' + esc(t) + '"') +
        ">" +
        esc(t) +
        (edit ? " ×" : "") +
        "</button>",
    )
    .join("");
}

function reviewFields(wl) {
  const tagNames = union(
    [],
    raw().flatMap((e) => e.tags),
  );
  return (
    '<div class="f"><label for="tag-entry">Tags</label><div class="frow" id="my-tags">' +
    tagPills(editor.draft, true) +
    '</div><div class="frow tag-edit"><input id="tag-entry" type="text" maxlength="36" placeholder="Add a tag" list="my-tag-names"><datalist id="my-tag-names">' +
    opts(tagNames) +
    '</datalist><select id="tag-color" aria-label="Tag colour">' +
    opts(palette.map((x, i) => [x, ["Lilac", "Mint", "Pink", "Gold", "Blue", "Lime"][i]])) +
    '</select><button type="button" id="tag-add" class="btn sm">Add</button></div></div>' +
    (wl
      ? ""
      : '<details class="more"><summary>Detailed ratings</summary><p class="hint">Optional. Your overall rating stays independent.</p><div class="two">' +
        dimensions
          .map(
            (k, i) =>
              "<label>" +
              k +
              '<select data-dim="' +
              i +
              '">' +
              ratingOpts(editor.draft.scores[k]) +
              "</select></label>",
          )
          .join("") +
        "</div></details>")
  );
}

function wireTags() {
  const input = $("#tag-entry"),
    colour = $("#tag-color"),
    box = $("#my-tags");
  input.oninput = () => {
    const key = input.value.trim().toLowerCase();
    for (const e of raw()) {
      const t = e.tags.find((x) => x.toLowerCase() === key);
      if (t) {
        input.value = t;
        colour.value = e.tagColors[t];
        break;
      }
    }
  };
  $("#tag-add").onclick = () => {
    const t = cleanName(input.value).slice(0, 36);
    if (!t) return;
    const tag = editor.draft.tags.find((x) => x.toLowerCase() === t.toLowerCase()) || t;
    if (!editor.draft.tags.includes(tag) && editor.draft.tags.length >= 40)
      return toast("Up to 40 tags per entry.");
    addUnique(editor.draft.tags, tag);
    editor.draft.tagColors = { ...editor.draft.tagColors, [tag]: colour.value };
    input.value = "";
    box.innerHTML = tagPills(editor.draft, true);
  };
  input.onkeydown = (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      ev.stopPropagation();
      $("#tag-add").click();
    }
  };
  box.onclick = (ev) => {
    const b = ev.target.closest("[data-untag]");
    if (b) {
      editor.draft.tags.splice(+b.dataset.untag, 1);
      box.innerHTML = tagPills(editor.draft, true);
    }
  };
  document
    .querySelectorAll("[data-dim]")
    .forEach(
      (el) => (el.onchange = () => (editor.draft.scores[dimensions[+el.dataset.dim]] = +el.value)),
    );
}

function scoreBreakdown(e) {
  return dimensions
    .filter((k) => e.scores[k])
    .map((k) => '<div class="hl"><span>' + k + '</span><b class="stars">' + e.scores[k] + " ★</b></div>")
    .join("");
}

function compareViews(hist) {
  const panel = (x) =>
    "<article><b>" +
    esc(fmtDate(x.watched)) +
    '</b><p class="stars">' +
    (x.rating ? stars(x.rating) : "Unrated") +
    '</p><p class="drev">' +
    esc(x.review || "No review") +
    "</p>" +
    scoreBreakdown(x) +
    "</article>";
  popup(
    "Compare viewings",
    '<div class="two">' +
      ["Earlier", "Later"]
        .map(
          (k, i) =>
            "<label>" +
            k +
            '<select id="compare-' +
            i +
            '">' +
            opts(hist.map((x, j) => [String(j), fmtDate(x.watched)])) +
            "</select></label>",
        )
        .join("") +
      '</div><p id="delta"></p><div class="two" id="comparison"></div>',
  );
  const a = $("#compare-0"),
    b = $("#compare-1");
  a.value = String(hist.length - 1);
  function draw() {
    const x = hist[a.value],
      y = hist[b.value],
      d = y.rating - x.rating;
    $("#delta").textContent =
      x === y
        ? "Choose two different viewings"
        : x.rating && y.rating
          ? (d > 0 ? "+" : "") + d + " ★ change"
          : "";
    $("#comparison").innerHTML = panel(x) + panel(y);
  }
  a.onchange = b.onchange = draw;
  draw();
}

export { compareViews, reviewFields, scoreBreakdown, tagPills, wireTags };
