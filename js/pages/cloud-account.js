import { esc } from "../core/dom.js";
import { cloudState, initCloudAccount, configureCloud, authenticateCloud,
  checkCloud, signOutCloud, disconnectCloud, retryCloud } from "../services/cloud-account.js";

const button = (action, label, primary = false) =>
  '<button type="button" class="btn' + (primary ? ' pri' : '') + '" data-cloud-action="' + action + '">' + label + '</button>';
const field = (id, label, attrs) => '<div class="f"><label for="' + id + '">' + label +
  '</label><input id="' + id + '" ' + attrs + '></div>';
function body() {
  const s = cloudState();
  const message = '<p class="note" role="status" aria-live="polite">' +
    esc(s.busy ? "Working…" : s.status) + '</p>';
  if (!s.supported) return '<p class="hint">Cloud accounts require the hosted HTTPS app (or localhost). Local diary features still work.</p>';
  if (s.blocked) return message + button("reload", "Reload page");
  if (!s.config) return '<p class="hint">Connect a Supabase project to enable account creation and sign-in. Use the public project URL and publishable key only.</p>' +
    '<form data-cloud-form="connect">' +
    field("cloud-url", "Project URL", 'type="url" required placeholder="https://project.supabase.co" autocomplete="off" spellcheck="false"') +
    field("cloud-key", "Publishable key", 'type="text" required placeholder="sb_publishable_…" autocomplete="off" spellcheck="false"') +
    '<button type="submit" class="btn pri">Connect project</button></form>' + message;
  const project = '<p class="note">Project: ' + esc(s.config.url) + '</p>';
  if (!s.ready) return project + button("retry","Retry connection") + " " + button("disconnect","Remove connection") + message;
  if (s.signedIn) return project + '<div class="setrow"><div><b>Signed in</b><p class="note">' + esc(s.email || "Cloud account") + '</p></div>' +
    button("signout","Sign out") + '</div>' + button("check","Check database") + message;
  return project + '<form data-cloud-form="auth">' +
    field("cloud-email", "Email", 'type="email" required autocomplete="email" autocapitalize="none"') +
    field("cloud-password", "Password", 'type="password" required autocomplete="current-password"') +
    '<div class="cloud-actions"><button type="submit" class="btn pri" value="signin">Sign in</button> ' +
    '<button type="submit" class="btn" value="signup">Create account</button></div></form>' +
    message + '<div class="setrow"><p class="note">Remove this project from the device.</p>' + button("disconnect","Remove connection") + '</div>';
}
export function cloudAccountHtml() {
  return '<section class="panel setsec" id="cloud-account" aria-labelledby="s-cloud"><h2 id="s-cloud">Cloud account · preview</h2>' +
    '<p class="hint">Sign in without GitHub. Account actions apply immediately. Diary sync is not enabled yet: your library and existing GitHub sync stay unchanged. Use separate browser profiles for separate local diaries.</p>' +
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
  const wasFocused = node.contains(document.activeElement);
  node.innerHTML = body();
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
    const fn = { check: checkCloud, signout: signOutCloud, disconnect: disconnectCloud,
      retry: retryCloud, reload: () => location.reload() }[action];
    fn?.();
  });
}
