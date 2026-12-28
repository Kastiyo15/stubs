// What an empty library shows first: joining, or starting to log.
import { $ } from "../core/dom.js";
import { activeLibrary } from "../core/library-scope.js";
import { render } from "../core/navigation.js";
import { cloudState } from "../services/cloud-account.js";
import { canLookUp } from "../services/film-access.js";

const SKIP = "stubs:welcome";
let skipped = false, painted = "";
try { skipped = localStorage.getItem(SKIP) === "local"; } catch {}

function stage() {
  if (activeLibrary) return "account";
  const { supported, config, signedIn } = cloudState();
  if (!supported || !config) return "local";
  return signedIn ? "signed-in" : skipped ? "skipped" : "join";
}
const btn = (act, label, primary) => '<button type="button" class="btn' + (primary ? " pri" : "") + '" data-act="' + act + '">' + label + "</button>";
const hero = (title, text, actions, after = "") => '<div class="empty home-empty" data-welcome><h2>' + title + "</h2><p>" + text + '</p><div class="home-empty-actions">' + actions + "</div>" + after + "</div>";
const option = (title, text, act, label) => '<section class="panel onboarding-options"><div><h2>' + title + "</h2><p>" + text + "</p></div>" + btn(act, label) + "</section>";
export function welcomeHtml() {
  const now = painted = stage(), start = btn("new", "Log something", true) + btn("onboard-import", "Import watch history");
  if (now === "join") return hero("Welcome to Stubs", "Your private film and TV diary. Create an account to keep it in step on every device, or keep it on this one.",
    btn("welcome-signup", "Create account", true) + btn("welcome-signin", "Sign in") + btn("welcome-skip", "Use without an account"),
    '<p class="welcome-note">' + (cloudState().config.preset ? "New accounts are by invitation. " : "") + '<button type="button" class="textbtn" data-act="privacy">Privacy</button></p>');
  return (now === "account" ? hero("Your account library is ready", "Whatever you add here syncs to every device where you sign in.", start)
    : hero("Welcome to Stubs", "Your private film and TV diary. Start logging or bring your existing watch history with you.", start)) +
    (now === "signed-in" ? option("You’re signed in", "This is this device’s own library, which doesn’t sync with your account.", "welcome-open", "Open account library") : "") +
    (now === "skipped" ? option("Use Stubs on another device?", "An account keeps your diary in step everywhere. You can copy this device’s diary to it whenever you like.", "welcome-signup", "Create account") : "") +
    (canLookUp() ? "" : option("Search titles as you log", cloudState().config && !cloudState().signedIn ? "An account includes title search, artwork and cast. So does a free TMDB key of your own. You can log titles by hand without either." :
      "A free TMDB key adds title search, artwork and cast. You can log titles by hand without one.", "onboard-connect", "Add a key"));
}
// Signing in or out changes what the welcome should offer.
export function paintWelcome() {
  if ($("#home [data-welcome]") && stage() !== painted) render();
}
export function skipWelcome() {
  skipped = true;
  try { localStorage.setItem(SKIP, "local"); } catch {}
  render();
}
