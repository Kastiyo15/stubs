import { ask } from "../components/confirm-panel.js";
import { CANCEL, opts, popup, tool } from "../components/dialog.js";
import { IMG } from "../core/constants.js";
import { smartIndex, smartTitles } from "../core/smart-list-model.js";
import { smartTemplates, ruleFields, activeRules, availableFields, completeRule, buildRule } from "../core/smart-rule-builder.js";
import { animate } from "../core/motion.js";
import { revealListType } from "../pages/lists.js";
import { $, esc } from "../core/dom.js";
import { cleanName, plural, uid } from "../core/format.js";
import { libraryRows, raw } from "../core/library.js";
import { normList } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState } from "../core/state.js";
import { toolFailure } from "./library-manager.js";
import { removeList, saveList } from "../services/writes.js";

function smartLists() {
  return appState.store.lists.filter((l) => l.rule).map(normList);
}

function smartRows(rule, index = smartIndex(libraryRows())) {
  return smartTitles(rule, index);
}

const icons = {
  film: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="m3 7 16-4 1 4M3 11h18M8 6l4 5M15 4l4 5"/>',
  tv: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M8 22h8M8 2l4 4 4-4"/>',
  filter: '<path d="M4 5h16l-6.5 7.5v6l-3 1.5v-7.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
const icon = (name, cls = "") => '<svg class="i ' + cls + '" viewBox="0 0 24 24" aria-hidden="true">' + icons[name] + '</svg>';

function smartEdit(l) {
  const data = raw(), saved = l?.rule || {}, fields = ruleFields(data, saved);
  // A snapshot makes repeated preview calculations inexpensive and consistent.
  const index = smartIndex(data), rows = [], templates = smartTemplates();
  popup(
    l ? "Edit Smart List" : "New Smart List",
    '<form class="smart-builder"><div class="f"><label for="smart-name">Name</label><input type="text" id="smart-name" ' +
    'required maxlength="80" placeholder="e.g. Favourite films" value="' + esc(l?.name || "") + '"></div>' +
    (!l ? '<div class="f smart-template-field"><label for="smart-template">Start from a template</label><select id="smart-template">' +
      opts([["", "Choose a template (optional)"], ...templates.map((t) => [t.id, t.name])]) + '</select></div>' : "") +
    '<section class="smart-builder-rules" aria-labelledby="smart-rules-heading">' +
    '<div class="smart-builder-heading"><h3 id="smart-rules-heading">Rules</h3><span>Match all rules</span></div>' +
    '<div id="smart-rule-rows"></div><p id="smart-no-rules">No rules — includes all diary and watchlist titles.</p>' +
    '<button type="button" id="smart-add-rule" class="btn">' + icon("plus") + ' Add rule</button>' +
    '<p id="smart-rule-note" hidden role="status">Complete or remove the unfinished rule to save.</p>' +
    '<p class="hint" id="smart-collection-note" hidden>Uses known TMDB film collections. Check collections in Lists to load missing metadata.</p><p class="hint" id="smart-franchise-note" hidden>Matches diary and Watchlist titles in catalogue and custom franchises. Add unlogged titles to your Watchlist to include them.</p></section>' +
    '<section class="smart-builder-preview" aria-labelledby="smart-preview-heading">' +
    '<div class="smart-builder-heading"><h3 id="smart-preview-heading">Live preview</h3>' +
    '<span id="matches" role="status" aria-live="polite"></span></div>' +
    '<div id="smart-preview-art"></div></section>' +
    '<div class="act-row">' +
    (l ? '<button type="button" class="btn dng away" id="smart-delete">Delete list</button>' : "") +
    '' + CANCEL + '<button type="submit" id="smart-save" class="btn pri">' + (l ? "Save changes" : "Create Smart List") + '</button></div></form>',
  );
  const editor = $(".smart-builder"), box = $("#smart-rule-rows"), add = $("#smart-add-rule"),
    save = $("#smart-save"), preview = $("#smart-preview-art");
  let previewKey, previewAnimation, outgoing;
  const rule = () => buildRule(fields, rows, saved);
  function refreshPreview() {
    const matches = smartRows(rule(), index);
    $("#matches").textContent = plural(matches.length, "title matches", "titles match");
    const sample = matches.slice(0, 4);
    const key = JSON.stringify(sample.map((e) => [e.key, e.title, e.po, e.bd]));
    if (key === previewKey) return;
    const previous = preview.firstElementChild;
    const height = preview.getBoundingClientRect().height;
    const hadPreview = previewKey !== undefined;
    previewKey = key;
    previewAnimation?.cancel();
    outgoing?.remove();
    outgoing = null;
    preview.innerHTML = sample.length
      ? '<div class="smart-preview-grid">' + sample.map((e) =>
        '<div class="smart-preview-title" title="' + esc(e.title) + '"><span class="smart-preview-poster">' +
        icon(e.kind === "tv" ? "tv" : "film") +
        (e.po || e.bd ? '<img alt="" decoding="async" src="' + IMG + (e.po ? "w185" : "w300") + esc(e.po || e.bd) + '">' : "") +
        '</span><span class="smart-preview-label">' + esc(e.title) + '</span></div>').join("") + '</div>'
      : '<div class="smart-preview-empty">' + icon("filter") + '<span>No matching titles. Try changing your rules.</span></div>';
    if (!hadPreview) return;
    const next = preview.firstElementChild;
    const nextHeight = preview.getBoundingClientRect().height;
    if (previous) {
      previous.classList.add("smart-preview-outgoing");
      previous.inert = true;
      previous.setAttribute("aria-hidden", "true");
      preview.append(previous);
      outgoing = previous;
      const fade = animate(previous, [{ opacity: 1 }, { opacity: 0 }]);
      if (fade) fade.finished.then(() => previous.remove(), () => previous.remove());
      else previous.remove();
    }
    animate(next, [{ opacity: 0.65 }, { opacity: 1 }]);
    if (Math.abs(height - nextHeight) > 1)
      previewAnimation = animate(preview, [{ height: height + "px" }, { height: nextHeight + "px" }], "--fold-time");
  }
  function typeOptions(row) {
    const available = availableFields(fields, rows, row);
    row.type.innerHTML = opts([["", "Choose rule"]]) +
      Object.entries(fields).map(([key, field]) =>
        '<option value="' + key + '"' + (available.includes(key) ? "" : " disabled") + '>' + esc(field.label) + '</option>').join("");
    row.type.value = row.field;
  }
  function valueOptions(row) {
    const field = fields[row.field];
    row.select.innerHTML = opts([["", field ? "Choose value" : "Select a rule first"], ...(field?.choices || [])]);
    row.select.disabled = !field;
    row.select.value = row.value;
    row.select.setAttribute("aria-label", field ? field.label + " value" : "Rule value");
    row.remove.setAttribute("aria-label", field ? "Remove " + field.label + " rule" : "Remove unfinished rule");
  }
  function refresh() {
    for (const row of rows) typeOptions(row);
    const incomplete = rows.some((row) => !completeRule(fields, row));
    const remaining = availableFields(fields, rows).length;
    $("#smart-no-rules").hidden = !!rows.length;
    $("#smart-rule-note").hidden = !incomplete;
    $("#smart-collection-note").hidden = !rows.some(row => row.field === "collectionStatus");
    $("#smart-franchise-note").hidden = !rows.some(row=>row.field.startsWith("franchise"));
    add.disabled = incomplete || !remaining;
    add.title = !remaining ? "All available rule types are in use" : "";
    save.disabled = incomplete;
    refreshPreview();
  }
  function appendRow(initial = { field: "", value: "" }, motion = false) {
    const slot = document.createElement("div");
    slot.className = "smart-rule-slot";
    slot.innerHTML = '<div class="smart-rule-row"><select class="smart-rule-type" aria-label="Rule type"></select>' +
      '<select class="smart-rule-value" aria-label="Rule value"></select>' +
      '<button type="button" class="iconbtn smart-remove-rule" aria-label="Remove rule">' +
      '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button></div>';
    const row = { ...initial, slot, type: slot.querySelector(".smart-rule-type"),
      select: slot.querySelector(".smart-rule-value"), remove: slot.querySelector("button") };
    rows.push(row);
    box.append(slot);
    typeOptions(row);
    valueOptions(row);
    row.type.onchange = () => {
      row.field = row.type.value;
      const choices = fields[row.field]?.choices || [];
      row.value = choices.length === 1 ? choices[0][0] : "";
      valueOptions(row);
      refresh();
      if (row.field && !row.value) row.select.focus();
    };
    row.select.onchange = () => { row.value = row.select.value; refresh(); };
    row.remove.onclick = () => {
      const wasFocused = slot.contains(document.activeElement);
      const position = rows.indexOf(row);
      const height = slot.getBoundingClientRect().height;
      slot.getAnimations().forEach((a) => a.cancel());
      rows.splice(position, 1);
      slot.inert = true;
      slot.setAttribute("aria-hidden", "true");
      const removing = animate(slot, [{ height: height + "px", opacity: 1 }, { height: "0px", opacity: 0 }], "--fold-time");
      if (removing) removing.finished.then(() => slot.remove(), () => slot.remove());
      else slot.remove();
      refresh();
      if (wasFocused) (rows[position]?.type || rows[position - 1]?.type || add).focus();
    };
    if (motion) {
      const opening = animate(slot, [{ height: "0px", opacity: 0 }, { height: slot.getBoundingClientRect().height + "px", opacity: 1 }], "--fold-time");
      refresh();
      row.type.focus();
      // Ensure the newly added control is visible when the dialog scrolls.
      slot.scrollIntoView({ block: "nearest" });
      opening?.finished.then(() => {
        if (slot.contains(document.activeElement)) slot.scrollIntoView({ block: "nearest" });
      }, () => {});
    }
  }
  for (const row of activeRules(fields, saved)) appendRow(row);
  add.onclick = () => { if (!add.disabled) appendRow(undefined, true); };
  if (!l) {
    const select = $("#smart-template"), name = $("#smart-name");
    let templateName = "";
    select.onchange = async () => {
      const template = templates.find((t) => t.id === select.value);
      select.value = "";
      if (!template) return;
      if (rows.length && !(await ask("Replace the current rules?", "The rules from this template take their place.", "Replace", { tone: "pri" }))) return;
      const height = box.getBoundingClientRect().height;
      box.getAnimations().forEach((a) => a.cancel());
      box.replaceChildren();
      rows.length = 0;
      for (const row of activeRules(fields, template.rule)) appendRow(row);
      if (!cleanName(name.value) || name.value === templateName) name.value = template.name;
      templateName = template.name;
      refresh();
      animate(box, [{ height: height + "px", opacity: .65 }, { height: box.getBoundingClientRect().height + "px", opacity: 1 }], "--fold-time");
    };
  }
  refresh();
  const safe = () => !l || smartLists().some((x) => x.id === l.id && x.u === l.u);
  editor.onsubmit = (event) => {
    event.preventDefault();
    if (rows.some((row) => !completeRule(fields, row))) return;
    const name = cleanName($("#smart-name").value);
    if (!name) return $("#smart-name").focus();
    if (!safe()) return toolFailure();
    if (saveList({ ...l, id: l?.id || uid(), name, rule: rule(), items: [] })) {
      if (!l) revealListType("smart");
      tool.close();
      render();
    }
  };
  if (l)
    $("#smart-delete").onclick = async () => {
      if (!safe()) return toolFailure();
      if ((await ask("Delete " + l.name + "?", "Your titles will stay in your library.", "Delete list")) && removeList(l.id)) {
        tool.close();
        render();
      }
    };
}

export { smartEdit, smartLists, smartRows };
