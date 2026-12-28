import { popup, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { esc } from "../core/dom.js";
import { pendingDrafts } from "../features/drafts.js";
import { doExport } from "../features/import-export.js";
import { footText, sync, syncNow } from "../services/sync.js";
import { statNote } from "../stats/charts.js";
import { exportAccount } from "../features/account-export.js";
import { openSettings, paintFoot } from "./settings.js";
import { copyRows, copyAction, watchCopy } from "../features/library-copy.js";
import { cloudState, initCloudAccount, configureCloud, authenticateCloud,
  checkCloud, signOutCloud, disconnectCloud, retryCloud, openAccountLibrary, closeAccountLibrary, cancelRecovery, changeCloudPassword,
  requestPasswordReset, resendConfirmation, resetCloudPassword, verifyRecovery } from "../services/cloud-account.js";

const button = (action, label, primary = false) =>
  '<button type="button" class="btn' + (primary ? ' pri' : '') + '" data-cloud-action="' + action + '">' + label + '</button>';
const field = (id, label, attrs) => '<div class="f"><label for="' + id + '">' + label +
  '</label><input id="' + id + '" ' + attrs + '></div>';
const connectForm = () => '<form data-cloud-form="connect">' +
  field("cloud-url", "Project URL", 'type="url" required placeholder="https://project.supabase.co" autocomplete="off" spellcheck="false"') +
  field("cloud-key", "Publishable key", 'type="text" required placeholder="sb_publishable_…" autocomplete="off" spellcheck="false"') +
  '<button type="submit" class="btn pri">Connect project</button></form>';
const advanced = html => '<details class="cloud-advanced"><summary>Advanced</summary>' + html + '</details>';
const row = (title, note, control) => '<div class="setrow"><div><b>' + title + '</b><p class="note">' + note + '</p></div>' + control + '</div>';
const passwordForm = (kind, email, extra) => '<form data-cloud-form="' + kind + '"><input type="text" hidden autocomplete="username" value="' + esc(email) + '">' + extra +
  field("cloud-new", "New password", 'type="password" required minlength="8" autocomplete="new-password"') +
  field("cloud-again", "New password again", 'type="password" required autocomplete="new-password"') +
  '<div class="cloud-actions"><button type="submit" class="btn pri">Save password</button> ' + (kind === "recover" ? button("recover-cancel", "Cancel") : "") + "</div></form>";
// The typed password, or null after pointing out what is wrong with it.
function newPassword(form) {
  const again = form.querySelector("#cloud-again"), value = form.querySelector("#cloud-new").value;
  if (value === again.value) return value;
  again.setCustomValidity("The two passwords don’t match.");
  again.reportValidity();
  again.setCustomValidity("");
  return null;
}
function changePasswordPanel() {
  popup("Change password", passwordForm("change", cloudState().email, field("cloud-current", "Current password", 'type="password" required autocomplete="current-password"')) +
    '<p class="note" id="password-note" role="status"></p>');
  const form = tool.querySelector("form");
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const password = newPassword(form);
    if (password === null) return;
    const note = tool.querySelector("#password-note"), button = form.querySelector("[type=submit]");
    button.disabled = true;
    note.textContent = "Saving…";
    const done = await changeCloudPassword(form.querySelector("#cloud-current").value, password);
    if (!form.isConnected) return;
    if (done) { tool.close(); return toast(cloudState().status); }
    button.disabled = false;
    note.textContent = cloudState().status || "Another account action is running. Try again in a moment.";
  };
}
function forgotPassword() {
  const input = document.getElementById("cloud-email");
  if (input.reportValidity()) return requestPasswordReset(input.value.trim());
}
function body() {
  const s = cloudState();
  const message = '<p class="note" role="status" aria-live="polite">' +
    esc(s.busy ? "Working…" : s.status) + '</p>';
  if (!s.supported) return '<p class="hint">Cloud accounts require the hosted HTTPS app (or localhost). Local diary features still work.</p>';
  if (s.blocked) return message + button("reload", "Reload page");
  const library = s.library ? row("Account library open", esc(s.library.email || "Cloud account") +
    ". Changes sync with your account by themselves. This device’s own library is separate and unchanged.",
    button("close", "Use this device’s library")) + row("Sync", '<span id="account-sync-status">' + esc(footText()) + "</span>", button("sync", "Sync now")) : "";
  if (!s.config) return library + '<p class="hint">Accounts aren’t set up for this copy of Stubs yet. Your diary works without one.</p>' + message +
    advanced('<p class="hint">Connect your own Supabase project. Use the public project URL and publishable key only.</p>' + connectForm());
  const project = '<p class="note">Project: ' + esc(s.config.url) + '</p>';
  if (s.recovery) return library + row("Choose a new password", s.recovery.email ? "For " + esc(s.recovery.email) + ". Your other devices will need to sign in again. Nothing in any library changes." : "Checking your reset link…", "") +
    (s.recovery.email ? passwordForm("recover", s.recovery.email, "") : button("recover-retry", "Try again") + " " + button("recover-cancel", "Cancel")) + message;
  if (!s.ready) return library + message + button("retry","Retry connection") + (s.library || s.signedIn ? "" : advanced(project + button("disconnect","Remove connection")));
  if (s.signedIn) return row(s.live ? "Signed in" : "Signed in · offline", esc(s.email || "Cloud account"), button("signout","Sign out")) +
    row("Password", "Other devices need to sign in again after a change.", button("password", "Change password")) +
    (library || copyRows(row, button) + row("Account library", "Open the library stored in this account. This device’s own library stays separate.", button("open","Open account library"))) +
    row("Your account data", "Download everything stored in your account as one file. Import it in any Stubs library to restore it.", button("export", "Download")) +
    message + advanced(project + button("check","Check database"));
  return library + '<form data-cloud-form="auth">' +
    field("cloud-email", "Email", 'type="email" required autocomplete="email" autocapitalize="none" value="' + esc(s.lastEmail) + '"') +
    field("cloud-password", "Password", 'type="password" required autocomplete="current-password"') +
    '<div class="cloud-actions"><button type="submit" class="btn pri" value="signin">Sign in</button> ' +
    '<button type="submit" class="btn" value="signup">Create account</button> ' + button("forgot", "Forgot password?") + '</div></form>' +
    (s.config.preset ? '<p class="note">New accounts are by invitation. Use the email address you were invited with.</p>' : "") + message +
    (s.unconfirmed ? button("resend", "Resend confirmation email") : "") +
    (s.library || s.config.preset ? "" : advanced(project + button("disconnect","Remove connection")));
}
export function cloudAccountHtml() {
  return '<section class="panel setsec" id="cloud-account" aria-labelledby="s-cloud"><h2 id="s-cloud">Cloud account · preview</h2>' +
    '<p class="hint">Account actions apply immediately. An open account library syncs by itself on every device where you are signed in. This device’s own library is never uploaded unless you copy it.</p>' +
    '<div id="cloud-account-body">' + body() + '</div></section>';
}
// Sync status changes often; update only that line so a form keeps its focus.
export function paintAccountSync() {
  const node = document.getElementById("account-sync-status");
  if (node && node.textContent !== footText()) node.textContent = footText();
}
let wasLive = false;
function refresh() {
  const { live, library, signedIn, busy } = cloudState();
  if (live && !wasLive && library) void sync();
  wasLive = live;
  if (library) paintFoot();
  const alert = document.getElementById("signin-alert");
  if (alert) alert.hidden = !library || signedIn || busy;
  watchCopy(refresh);
  const node = document.getElementById("cloud-account-body");
  if (!node) return;
  // Keep form input values and keyboard focus during an in-flight operation.
  if (cloudState().busy && node.querySelector("[data-cloud-form]")) {
    for (const el of node.querySelectorAll("input,button")) el.disabled = true;
    const message = node.querySelector('[role="status"]');
    if (message) message.textContent = "Working…";
    return;
  }
  const url = node.querySelector("#cloud-url")?.value;
  const email = node.querySelector("#cloud-email")?.value;
  const expanded = node.querySelector("details")?.open;
  const wasFocused = node.contains(document.activeElement);
  node.innerHTML = body();
  if (expanded && node.querySelector("details")) node.querySelector("details").open = true;
  const urlInput = node.querySelector("#cloud-url");
  const emailInput = node.querySelector("#cloud-email");
  if (urlInput && url) urlInput.value = url;
  if (emailInput && email) emailInput.value = email;
  if (wasFocused && !cloudState().busy) {
    (node.querySelector("#cloud-password") || node.querySelector("#cloud-key") ||
      node.querySelector("button"))?.focus({preventScroll: true});
  }
  if (cloudState().busy) for (const el of node.querySelectorAll("input,button")) el.disabled = true;
}
async function openLibrary() {
  if (await openAccountLibrary() === "partial" && window.confirm(
    "A copy to this account hasn’t finished, so some titles may be missing. Open what has arrived so far?"))
    await openAccountLibrary(true);
}
async function leaveAccount() {
  if (!cloudState().library) return signOutCloud(true);
  // Sync waits while a window is open, so check first and ask afterwards.
  toast("Checking that everything has synced…");
  const synced = await syncNow(), drafts = pendingDrafts().length;
  if (!cloudState().library) return;
  const choices = '<p class="note" id="leave-note" role="status"></p><div class="cloud-actions">';
  if (synced && !drafts) popup("Sign out?", statNote("Everything in this library is in your account. Its copy, including any API keys entered in it, is removed from this browser and downloads again when you sign in. This device’s own library is not touched.") +
    choices + '<button type="button" class="btn pri" id="leave-go">Sign out</button> <button type="button" class="btn" id="leave-stay">Cancel</button></div>');
  else popup("Some changes haven’t synced", statNote(esc(drafts && synced ? "There are unfinished entries in this library." : footText())) +
    statNote("Stay signed in to let them sync. If you sign out now, this browser keeps its copy of the library so nothing is lost. Anyone using this browser profile could read it.") +
    choices + '<button type="button" class="btn pri" id="leave-stay">Stay signed in</button> <button type="button" class="btn" id="leave-export">Download backup</button> <button type="button" class="btn" id="leave-go">Sign out and keep this copy</button></div>');
  document.getElementById("leave-stay").onclick = () => tool.close();
  if (document.getElementById("leave-export")) document.getElementById("leave-export").onclick = doExport;
  document.getElementById("leave-go").onclick = () => { tool.close(); void signOutCloud(synced && !drafts); };
}
export function initCloudPanel() {
  initCloudAccount(refresh);
  const settings = document.getElementById("settings");
  // Someone arriving from a reset link should see the form, wherever they were.
  if (cloudState().recovery) setTimeout(() => openSettings("connections"));
  settings.addEventListener("submit", ev => {
    const type = ev.target.dataset.cloudForm;
    if (!type) return;
    ev.preventDefault();
    if (type === "recover") {
      const password = newPassword(ev.target);
      if (password !== null) resetCloudPassword(password);
    } else if (type === "connect") configureCloud(ev.target.querySelector("#cloud-url").value, ev.target.querySelector("#cloud-key").value);
    else {
      const email = ev.target.querySelector("#cloud-email").value.trim();
      const pass = ev.target.querySelector("#cloud-password");
      const action = ev.submitter?.value === "signup" ? "signup" : "signin";
      if (action === "signup" && pass.value.length < 8) {
        pass.setCustomValidity("Choose at least eight characters.");
        pass.reportValidity();
        pass.setCustomValidity("");
        return;
      }
      const password = pass.value;
      pass.value = "";
      authenticateCloud(action, email, password);
    }
  });
  settings.addEventListener("click", ev => {
    const action = ev.target.closest("[data-cloud-action]")?.dataset.cloudAction;
    if (!action || copyAction(action)) return;
    const fn = { check: checkCloud, signout: leaveAccount, sync, open: openLibrary, close: closeAccountLibrary, disconnect: disconnectCloud,
      password: changePasswordPanel, forgot: forgotPassword, resend: resendConfirmation, export: exportAccount,
      "recover-retry": verifyRecovery, "recover-cancel": cancelRecovery, retry: retryCloud, reload: () => location.reload() }[action];
    fn?.();
  });
}
