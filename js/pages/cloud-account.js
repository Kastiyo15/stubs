import { esc } from "../core/dom.js";
import { cloudState, initCloudAccount, configureCloud, authenticateCloud,
  checkCloud, signOutCloud, disconnectCloud, retryCloud, openAccountLibrary, closeAccountLibrary } from "../services/cloud-account.js";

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
function body() {
  const s = cloudState();
  const message = '<p class="note" role="status" aria-live="polite">' +
    esc(s.busy ? "Working…" : s.status) + '</p>';
  if (!s.supported) return '<p class="hint">Cloud accounts require the hosted HTTPS app (or localhost). Local diary features still work.</p>';
  if (s.blocked) return message + button("reload", "Reload page");
  const library = s.library ? row("Account library open", esc(s.library.email || "Cloud account") +
    ". Kept in this browser only until cloud sync arrives. This device’s own library is separate and unchanged.",
    button("close", "Use this device’s library")) : "";
  if (!s.config) return library + '<p class="hint">Accounts aren’t set up for this copy of Stubs yet. Your diary works without one.</p>' + message +
    advanced('<p class="hint">Connect your own Supabase project. Use the public project URL and publishable key only.</p>' + connectForm());
  const project = '<p class="note">Project: ' + esc(s.config.url) + '</p>';
  if (!s.ready) return library + message + button("retry","Retry connection") + (s.library || s.signedIn ? "" : advanced(project + button("disconnect","Remove connection")));
  if (s.signedIn) return row(s.live ? "Signed in" : "Signed in · offline", esc(s.email || "Cloud account"), button("signout","Sign out")) +
    (library || row("Account library", "A separate library for this account. It starts empty and stays in this browser until cloud sync arrives.", button("open","Open account library"))) +
    message + advanced(project + button("check","Check database"));
  return library + '<form data-cloud-form="auth">' +
    field("cloud-email", "Email", 'type="email" required autocomplete="email" autocapitalize="none"') +
    field("cloud-password", "Password", 'type="password" required autocomplete="current-password"') +
    '<div class="cloud-actions"><button type="submit" class="btn pri" value="signin">Sign in</button> ' +
    '<button type="submit" class="btn" value="signup">Create account</button></div></form>' + message +
    (s.library || s.config.preset ? "" : advanced(project + button("disconnect","Remove connection")));
}
export function cloudAccountHtml() {
  return '<section class="panel setsec" id="cloud-account" aria-labelledby="s-cloud"><h2 id="s-cloud">Cloud account · preview</h2>' +
    '<p class="hint">Account actions apply immediately. Cloud sync isn’t on yet: nothing is uploaded, and your library and GitHub sync stay as they are.</p>' +
    '<div id="cloud-account-body">' + body() + '</div></section>';
}
function refresh() {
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
export function initCloudPanel() {
  initCloudAccount(refresh);
  const settings = document.getElementById("settings");
  settings.addEventListener("submit", ev => {
    const type = ev.target.dataset.cloudForm;
    if (!type) return;
    ev.preventDefault();
    if (type === "connect") configureCloud(ev.target.querySelector("#cloud-url").value, ev.target.querySelector("#cloud-key").value);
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
    if (!action) return;
    if (action === "signout" && cloudState().library && !window.confirm(
      "Sign out and close this account’s library? It hasn’t synced to the cloud. It stays in this browser and opens again when you sign in to this account. Export a backup first if other people use this device.")) return;
    const fn = { check: checkCloud, signout: signOutCloud, open: openAccountLibrary, close: closeAccountLibrary, disconnect: disconnectCloud,
      retry: retryCloud, reload: () => location.reload() }[action];
    fn?.();
  });
}
