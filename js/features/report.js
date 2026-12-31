// A problem report someone can read, copy and send to whoever runs their Stubs.
// It must never hold titles, reviews, email addresses, keys or account IDs.
import { popup } from "../components/dialog.js";
import { cleanError } from "../core/clean-error.js";
import { $, esc } from "../core/dom.js";
import { activeLibrary } from "../core/library-scope.js";
import { appState, syncState, ui } from "../core/state.js";
import { storeInfo, storeWriteStatus } from "../core/storage.js";
import { readConflicts, waiting } from "../services/account-sync.js";
import { accountStatus } from "../services/storage-providers.js";
import { syncOn } from "../services/sync.js";

const recent = [];
function note(error, fallback) {
  recent.push(new Date().toISOString().slice(11, 19) + " " + cleanError(error?.message || fallback, error?.stack));
  if (recent.length > 5) recent.shift();
}
export function initReport(target = window) {
  target.addEventListener("error", (e) => { if (e.message) note(e.error, e.message); });
  target.addEventListener("unhandledrejection", (e) => note(e.reason, "Unhandled rejection"));
}
async function installedVersion() {
  try {
    const { scope } = await navigator.serviceWorker.getRegistration(), prefix = "stubs-shell-" + scope + "-";
    return (await caches.keys()).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)).join(", ") || "none";
  } catch { return "none"; }
}
function storageUsed() {
  try {
    let n = 0;
    for (let i = 0; i < localStorage.length; i++) n += localStorage.key(i).length + localStorage.getItem(localStorage.key(i)).length;
    return Math.round(n / 1024) + " thousand characters";
  } catch { return "unavailable"; }
}
export async function problemReport() {
  const { signedIn, live } = accountStatus(), left = waiting();
  return [
    ["Date", new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC"],
    ["Offline version", await installedVersion()],
    ["Page", ui.view],
    ["Library", activeLibrary ? "account" : "this device"],
    ["Signed in", signedIn ? (live ? "yes" : "yes, not connected") : "no"],
    ["GitHub sync", !activeLibrary && syncOn() ? "on" : "off"],
    ["Size", appState.store.entries.length + " entries, " + appState.store.lists.length + " lists"],
    ["Waiting to sync", activeLibrary ? left ?? "unknown" : null],
    ["Titles needing a choice", activeLibrary ? readConflicts().length : null],
    ["Sync", syncState.message ? cleanError(syncState.message) : "nothing yet"],
    ["Saving", storeWriteStatus() || "working"],
    ["Library storage", storeInfo().place + ", older copy " + storeInfo().old + (storeInfo().unmoved ? ", not moved: " + storeInfo().unmoved : "")],
    ["Browser storage", storageUsed()],
    ["Online", navigator.onLine === false ? "no" : "yes"],
    ["Screen", innerWidth + " × " + innerHeight],
    ["Browser", navigator.userAgent],
    ["Recent errors", recent.length ? "\n  " + recent.join("\n  ") : "none"],
  ].filter(([, v]) => v !== null).map(([k, v]) => k + ": " + v).join("\n");
}
export async function showReport() {
  const text = await problemReport();
  popup("Report a problem",
    '<p>Copy these details and send them to the person who invited you, with a line about what you were doing. ' +
    "They leave out your titles, reviews, email address and keys. Nothing is sent by itself.</p>" +
    '<textarea id="report-text" class="report" readonly rows="12" aria-label="Problem details">' + esc(text) + "</textarea>" +
    '<p class="note" id="report-note" role="status"></p><div class="act-row"><button type="button" class="btn pri" id="report-copy">Copy details</button></div>');
  $("#report-copy").onclick = async () => {
    const box = $("#report-text");
    let copied = false;
    try { await navigator.clipboard.writeText(text); copied = true; }
    catch { box.select(); try { copied = document.execCommand("copy"); } catch {} }
    if ($("#report-note")) $("#report-note").textContent = copied ? "Copied." : "Select the details above and copy them.";
  };
}
