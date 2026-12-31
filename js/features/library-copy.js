// Preview, progress and recovery for copying this device's library to an account.
import { popup, tool } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { activeLibrary } from "../core/library-scope.js";
import { overLimit } from "../core/account-limits.js";
import { compareLibraries, chosenRecords } from "../core/library-copy.js";
import { fmtDate } from "../core/format.js";
import { preferenceProfile } from "../core/preference-store.js";
import { appState } from "../core/state.js";
import { backupError, backupQueue, snapshot } from "../services/backups.js";
import { accountAccess, cloudState, openAccountLibrary } from "../services/cloud-account.js";
import { clearJob, createJob, readAccount, readJob, runJob, saveJob, undoJob } from "../services/library-copy.js";
import { statNote } from "../stats/charts.js";
import { doExport } from "./import-export.js";

let account = "", job = null, running = false, paused = false, progress = null, message = "", notify = () => {};
const plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);
const hasLibrary = () => !!(appState.store.entries.length || appState.store.lists.length);
const progressText = () => progress?.stage === "checking" ? "Checking every item in your account…" :
  progress ? "Copied " + progress.done + " of " + progress.total : "Starting…";

// Look for an unfinished copy whenever a different account signs in.
export function watchCopy(refresh) {
  notify = refresh;
  const s = cloudState();
  if (activeLibrary || s.accountId === account) return;
  account = s.accountId;
  job = null;
  message = "";
  const access = s.live ? accountAccess() : null;
  if (!access) { account = ""; return; }
  readJob(access.library).then((found) => {
    if (account !== access.library.id || running) return;
    job = found;
    if (found) notify();
  }).catch(() => {});
}
export function copyRows(row, button) {
  if (running) return row("Copying your library", esc(progressText()), button("copy-view", "View"));
  if (job) return row("Copy not finished", esc(message || "Your device library is safe. Resume to send only what is still missing."),
    '<span class="act-row">' + button("copy-cancel", "Cancel copy") + button("copy-resume", "Resume", true) + "</span>");
  if (!hasLibrary()) return "";
  return row("Copy this device’s library to your account", esc(message || "Preview it first. Nothing is uploaded until you confirm, and this library stays as it is."),
    button("copy-preview", "Preview copy", true));
}
export function copyAction(action) {
  const run = { "copy-preview": preview, "copy-resume": () => start(job), "copy-view": showProgress, "copy-cancel": cancel }[action];
  if (!run) return false;
  void run();
  return true;
}
function problem(title, text, retry) {
  popup(title, statNote(esc(text)) + (retry ? '<div class="act-row"><button type="button" class="btn pri" id="copy-retry">' + retry[0] + "</button></div>" : ""));
  if (retry) $("#copy-retry").onclick = retry[1];
}
const OFFLINE = "Your account can’t be reached right now. Check your connection, then try again.";

async function preview() {
  if (running) return showProgress();
  const access = accountAccess();
  if (!access) return problem("Copy to your account", OFFLINE);
  popup("Copy to your account", '<p class="hint loading" id="copy-reading">Comparing this device with your account…</p>');
  let current;
  try { current = await readAccount(access.provider); }
  catch (e) { if ($("#copy-reading")) problem("Copy to your account", e.message, ["Try again", preview]); return; }
  if (!$("#copy-reading")) return;
  const device = structuredClone(appState.store), before = JSON.stringify(device);
  const items = compareLibraries(device, current.pulled.data);
  const of = (type) => items.map((item, i) => ({ item, i })).filter((x) => x.item.type === type);
  const name = ({ record }) => esc(record?.title || record?.name || "Untitled");
  const about = ({ collection, record }) => collection === "lists" ? "List" : record.wl ? "Watchlist" : record.watched ? esc(fmtDate(record.watched)) : "Undated";
  const section = (rows, title, note, line) => rows.length ? "<details" + (rows.length < 6 ? " open" : "") + '><summary>' + title + " (" + rows.length + ")</summary>" +
    statNote(note) + '<div class="preview-rows">' + rows.map(line).join("") + "</div></details>" : "";
  const tick = ({ item, i }, extra = "") => '<label class="preview-item"><input type="checkbox" data-copy="' + i + '"><span>' + name(item) + "<small>" + about(item) + extra + "</small></span></label>";
  const add = of("add"), same = of("same"), differ = of("differ"), duplicate = of("duplicate"), deleted = of("deleted"), blocked = of("blocked");
  const keys = ["tmdb", "omdb"].filter((k) => appState.config[k]?.trim());
  const theirs = current.pulled.data, empty = !theirs.entries.length && !theirs.lists.length;
  const line = (label, value) => '<div class="hl"><span>' + label + "</span><b>" + value + "</b></div>";
  popup("Copy to your account",
    statNote("Copying to " + esc(access.library.email || "your account") + ". This device’s library, its backups and any GitHub file stay exactly as they are.") +
    (current.library?.state === "importing" ? statNote("A copy to this account hasn’t finished. If it’s running on another device, let it finish there first. Otherwise, continue here.") : "") +
    line("On this device", plural(device.entries.length, "entry", "entries") + ", " + plural(device.lists.length, "list")) +
    line("In your account", empty ? "Empty" : plural(theirs.entries.length, "entry", "entries") + ", " + plural(theirs.lists.length, "list")) +
    line("New, will be copied", add.length) + (same.length ? line("Already in your account", same.length) : "") +
    section(differ, "Different in your account", "The account’s version is kept unless you tick an item to use this device’s version.", (x) => tick(x, " · " + ({ device: "this device’s copy is newer", account: "the account’s copy is newer" }[x.item.newer] || "saved at the same time"))) +
    section(duplicate, "Likely duplicates", "The same title and date are already in your account under another ID. Tick any that are separate viewings.", (x) => tick(x, x.item.differs ? " · rating, review or progress differs" : "")) +
    section(deleted, "Deleted from your account earlier", "Tick anything you want back.", (x) => tick(x)) +
    section(blocked, "Can’t be copied", "These have a missing or repeated ID, or are too large. They stay on this device.", ({ item }) => '<div class="preview-item"><span>' + name(item) + "</span></div>") +
    '<div class="copy-options"><label class="preview-item"><input type="checkbox" id="copy-prefs" checked><span>Include display and discovery preferences<small>Only fills in what the account hasn’t set.</small></span></label>' +
    (keys.length ? '<label class="preview-item"><input type="checkbox" id="copy-keys"><span>Use this device’s ' + keys.map((k) => k === "tmdb" ? "TMDB" : "OMDb").join(" and ") + " key in the account library<small>Copied within this browser only. Keys are never uploaded.</small></span></label>" : "") + "</div>" +
    statNote("A backup is saved in this browser first. You can also download one. Unfinished drafts are not copied.") +
    '<p class="note" id="copy-note" role="status"></p><div class="act-row"><button type="button" class="btn" id="copy-export">Download backup</button><button type="button" class="btn pri" id="copy-start"></button></div>');
  const picked = () => new Set([...tool.querySelectorAll("[data-copy]:checked")].map((n) => +n.dataset.copy));
  const button = $("#copy-start");
  const unfinished = current.library?.state === "importing";
  const count = () => {
    const n = add.length + picked().size;
    button.textContent = n ? "Copy " + plural(n, "item") : unfinished ? "Finish copy" : "Nothing new to copy";
    const full = n ? overLimit(chosenRecords(items, picked()), theirs) : "";
    $("#copy-note").textContent = full;
    button.disabled = !!full || (!n && !unfinished);
  };
  tool.querySelectorAll("[data-copy]").forEach((n) => (n.onchange = count));
  count();
  let exported = false;
  $("#copy-export").onclick = () => { doExport(); exported = true; };
  button.onclick = async () => {
    const note = $("#copy-note");
    if (JSON.stringify(appState.store) !== before) return problem("Library changed", "This device’s library changed after the preview.", ["Review again", preview]);
    if (accountAccess()?.library.id !== access.library.id) return problem("Copy to your account", OFFLINE);
    button.disabled = true;
    snapshot(device, "Before copying to account");
    await backupQueue;
    if (backupError && !exported) {
      note.textContent = "The automatic backup couldn’t be saved. Download a backup, then continue.";
      button.disabled = false;
      return;
    }
    const next = createJob({ records: chosenRecords(items, picked()), device, account: current,
      profile: $("#copy-prefs").checked ? preferenceProfile(appState.config) : null,
      keys: $("#copy-keys")?.checked ? Object.fromEntries(keys.map((k) => [k, appState.config[k].trim()])) : {} });
    try { await saveJob(access.library, next); }
    catch { note.textContent = "This browser couldn’t save the copy’s progress, so nothing was uploaded. Check browser storage."; button.disabled = false; return; }
    job = next;
    void start(job, unfinished);
  };
}

function showProgress() {
  popup("Copying your library", '<p class="note" id="copy-text" role="status" aria-live="polite"></p><progress class="copy-progress" id="copy-bar"></progress>' +
    statNote("You can close this window and keep using Stubs. If this page closes, sign in again and choose Resume.") + '<div class="act-row"><button type="button" class="btn" id="copy-pause">Pause</button></div>');
  $("#copy-pause").onclick = () => { paused = true; $("#copy-pause").disabled = true; };
  paintProgress();
}
function paintProgress() {
  notify();
  if (!$("#copy-bar")) return;
  $("#copy-text").textContent = progressText();
  if (progress && progress.stage !== "checking") { $("#copy-bar").max = progress.total || 1; $("#copy-bar").value = progress.done; }
  else $("#copy-bar").removeAttribute("value");
}
async function start(current, takeOver = false) {
  const access = accountAccess();
  if (!current || running) return;
  if (!access) return problem("Copy to your account", OFFLINE);
  running = true; paused = false; progress = null; message = "";
  showProgress();
  const watching = () => !!$("#copy-bar");
  let result, error;
  try {
    result = await runJob(access.provider, access.library, current, { takeOver,
      onProgress: (p) => { progress = p; paintProgress(); },
      keepGoing: () => !paused && accountAccess()?.library.id === access.library.id });
  } catch (e) { error = e; }
  running = false;
  if (result && !result.stopped) {
    job = null;
    message = "Copied and checked. You can run this again later to add anything new.";
    if (watching()) {
      popup("Your library is in your account", statNote(plural(result.copied, "item") + " copied and checked against your account. This device’s own library is unchanged.") +
        statNote("Open the account library and use it from now on. It syncs by itself on every device where you sign in. This device’s own library does not.") +
        '<div class="act-row"><button type="button" class="btn pri" id="copy-open">Open account library</button></div>');
      $("#copy-open").onclick = () => { tool.close(); void openAccountLibrary(); };
    }
  } else if (error?.code === "review") {
    // Whatever did arrive matches this device by ID, so a new preview finds it.
    await clearJob(access.library).catch(() => {});
    job = null;
    message = error.message;
    if (watching()) problem("Review the copy again", error.message, ["Review again", preview]);
  } else {
    message = error ? error.message : "Paused. " + progressText() + ".";
    if (watching()) {
      if (error?.code === "other") problem("A copy is already in progress", error.message + " If it’s running on another device, let it finish there. Otherwise, continue here.", ["Continue here", () => start(job, true)]);
      else problem(error ? "Copy interrupted" : "Copy paused", error ? message + " Nothing is lost: resume to send only what is missing." : "Everything sent so far is saved. Resume whenever you like.", ["Resume", () => start(job)]);
    }
  }
  notify();
}
function cancel() {
  const access = accountAccess(), current = job;
  if (!current || running) return;
  if (!access) return problem("Cancel copy", OFFLINE);
  popup("Cancel this copy?", statNote("Items this copy already added are removed from your account, and anything it replaced is put back. This device’s library is not touched.") +
    '<p class="note" id="copy-note" role="status"></p><div class="act-row"><button type="button" class="btn" id="copy-keep">Keep it</button><button type="button" class="btn dng" id="copy-undo">Cancel copy</button></div>');
  $("#copy-keep").onclick = () => tool.close();
  $("#copy-undo").onclick = async () => {
    $("#copy-undo").disabled = true;
    running = true;
    $("#copy-note").textContent = "Cancelling…";
    try {
      await undoJob(access.provider, access.library, current);
      job = null;
      message = "Copy cancelled. This device’s library is unchanged.";
      if ($("#copy-undo")) tool.close();
    } catch (e) {
      if ($("#copy-undo")) { $("#copy-note").textContent = e.message; $("#copy-undo").disabled = false; }
    }
    running = false;
    notify();
  };
}
