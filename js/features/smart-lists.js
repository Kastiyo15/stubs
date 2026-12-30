import { opts, popup, tool } from "../components/dialog.js";
import { smartQaBtn } from "../components/quick-actions.js";
import { IMG } from "../core/constants.js";
import { smartIndex, smartTitles, ruleSummary, ruleIcon, listArtwork } from "../core/smart-list-model.js";
import { smartTemplates, ruleFields, activeRules, availableFields, completeRule, buildRule } from "../core/smart-rule-builder.js";
import { animate } from "../core/motion.js";
import { revealListType } from "../pages/lists.js";
import { $, esc } from "../core/dom.js";
import { cleanName, uid } from "../core/format.js";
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
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  film: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="m3 7 16-4 1 4M3 11h18M8 6l4 5M15 4l4 5"/>',
  tv: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M8 22h8M8 2l4 4 4-4"/>',
  tag: '<path d="M3 4h8l10 10-7 7L3 11z"/><circle cx="7.5" cy="8.5" r="1"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  filter: '<path d="M4 5h16l-6.5 7.5v6l-3 1.5v-7.5z"/>',
  pin: '<path d="m9 3 9 9-3 1-2 5-3-3-6 6 6-6-3-3 5-2z"/>',
  list: '<path d="M7 6h13M7 12h13M7 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
const icon = (name, cls = "") => '<svg class="i ' + cls + '" viewBox="0 0 24 24" aria-hidden="true">' + icons[name] + '</svg>';

function collectionCard(l, rows) {
  const custom = !l.rule, covers = listArtwork(rows);
  const summary = custom ? l.desc || (l.ranked ? "Ranked list" : "Handpicked titles") : ruleSummary(l.rule);
  const kind = custom ? "list" : ruleIcon(l.rule);
  const artwork = covers.map((a) =>
    '<span class="smart-cover' + (a.backdrop ? " backdrop" : "") + '"><img alt="" loading="lazy" decoding="async" src="' +
    IMG + (a.backdrop ? "w780" : "w342") + esc(a.path) + '"></span>'
  ).join("");
  return '<article class="card smart-card"><button type="button" class="cmain" data-' + (custom ? "lid" : "smart") + '="' + esc(l.id) + '">' +
    '<span class="cimg smart-art' + (covers.length === 1 && !covers[0].backdrop ? " single-poster" : "") + '">' +
    '<span class="smart-art-fallback" aria-hidden="true">' + icon(kind) + '</span>' + artwork +
    (l.pinned ? '<span class="smart-pin" title="Pinned" aria-label="Pinned">' + icon("pin") + '</span>' : "") + '</span>' +
    '<span class="smart-body"><span class="smart-title">' + icon(kind, "smart-icon " + kind) + '<span class="title">' +
    esc(l.name) + '</span></span><span class="smart-rules" title="' + esc(summary) + '">' + esc(summary) +
    '</span><span class="smart-count">' + rows.length + (rows.length === 1 ? " title" : " titles") +
    '</span></span></button>' + smartQaBtn(l) + '</article>';
}

function smartShelf(rows, createTile = false) {
  const grid = $("#smart-grid");
  if (!rows.length) {
    grid.innerHTML = '<div class="smart-empty">' + icon("filter") +
      '<div><strong>No Smart Lists yet</strong><p>Save a set of rules to create a list that updates as you watch.</p></div>' +
      '<button type="button" class="btn" data-act="smart-add">Create Smart List</button></div>';
    return;
  }
  grid.innerHTML = rows.map(({ l, matches }) => collectionCard(l, matches)).join("") +
    (createTile ? '<button type="button" class="smart-create" data-act="smart-add">' +
      icon("plus") + '<strong>Create Smart List</strong></button>' : "");
}

function customShelf(rows, createTile = false) {
  const grid = $("#llist");
  if (!rows.length) {
    grid.innerHTML = '<div class="smart-empty">' + icon("list") +
      '<div><strong>No custom lists yet</strong><p>Handpick titles and track how many you’ve logged.</p></div>' +
      '<button type="button" class="btn" data-act="new-list">Create a list</button></div>';
    return;
  }
  grid.innerHTML = rows.map(({ l, matches }) => collectionCard(l, matches)).join("") +
    (createTile ? '<button type="button" class="smart-create" data-act="new-list">' +
      icon("plus") + '<strong>Create Custom List</strong></button>' : "");
}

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
    '<div class="smart-builder-actions">' +
    (l ? '<button type="button" class="btn dng" id="smart-delete">Delete list</button>' : "") +
    '<button type="submit" id="smart-save" class="btn pri">' + (l ? "Save changes" : "Create Smart List") + '</button></div></form>',
  );
  const editor = $(".smart-builder"), box = $("#smart-rule-rows"), add = $("#smart-add-rule"),
    save = $("#smart-save"), preview = $("#smart-preview-art");
  let previewKey, previewAnimation, outgoing;
  const rule = () => buildRule(fields, rows, saved);
  function refreshPreview() {
    const matches = smartRows(rule(), index);
    $("#matches").textContent = matches.length + (matches.length === 1 ? " title matches" : " titles match");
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
    select.onchange = () => {
      const template = templates.find((t) => t.id === select.value);
      select.value = "";
      if (!template) return;
      if (rows.length && !confirm("Replace the current rules with this template?")) return;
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
    $("#smart-delete").onclick = () => {
      if (!safe()) return toolFailure();
      if (confirm("Delete this Smart List? Your titles will stay in the library.") && removeList(l.id)) {
        tool.close();
        render();
      }
    };
}

export { smartEdit, smartLists, smartRows, smartShelf, customShelf };
