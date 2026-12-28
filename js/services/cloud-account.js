// CLD-1: opt-in authentication only. This service never imports the diary,
// credentials, backup, preference or GitHub sync modules.
import { CLOUD_CONFIG_KEY, readCloudConfig, saveCloudConfig, validateCloudConfig, cloudSessionKey } from "./cloud-config.js";

const tables = ["stubs_profiles", "stubs_titles", "stubs_records", "stubs_tv_progress",
  "stubs_lists", "stubs_list_items", "stubs_preferences", "stubs_tombstones"];
let config = null, client = null, subscription = null, session = null;
let status = "", busy = false, blocked = false, notify = () => {};
const supported = () => location.protocol === "https:" ||
  (location.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname));
const changed = () => notify();
export const cloudState = () => ({
  supported: supported(), config: config && { url: config.url }, email: session?.user?.email || "",
  signedIn: !!session?.user?.id, ready: !!client, busy, status, blocked,
});
const returnUrl = () => location.origin + location.pathname;
const errorMessage = (e) => {
  if (e?.name === "AuthRetryableFetchError" || e instanceof TypeError) return "Unable to reach Supabase. Check your connection and try again.";
  const code = e?.code;
  if (code === "invalid_credentials") return "Email or password incorrect.";
  if (code === "email_not_confirmed") return "Confirm your email first, then sign in.";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || e?.status === 429) return "Too many requests. Please wait and try again.";
  if (code === "weak_password") return "Choose a stronger password.";
  if (code === "signup_disabled") return "New accounts are disabled for this project.";
  if (e?.status === 401 || e?.status === 403) return "Access refused. Check your project configuration and account.";
  return "Request failed. Check your connection, Supabase setup and account details.";
};
async function run(action, fallback) {
  if (busy || blocked) return;
  busy = true;
  status = "";
  changed();
  try { await action(); }
  catch (e) { status = fallback || errorMessage(e); }
  finally { busy = false; changed(); }
}
async function connectClient() {
  if (!config || !supported() || client) return;
  const { createClient } = await import("../vendor/supabase.js");
  // Separate session storage from portable preferences and all diary data.
  client = createClient(config.url, config.key, { auth: {
    storageKey: cloudSessionKey(config), persistSession: true, autoRefreshToken: true,
    flowType: "pkce", detectSessionInUrl: false
  } });
  subscription = client.auth.onAuthStateChange((_event, next) => {
    const previous = session?.user?.id;
    session = next;
    if (!busy && previous !== next?.user?.id) changed();
  }).data.subscription;
  // Confirm-email links use PKCE; do not feed tokens through the app's hash router.
  const url = new URL(location.href);
  const code = url.searchParams.get("code");
  const callbackError = url.searchParams.has("error") || url.searchParams.has("error_code");
  if (code || callbackError) {
    for (const key of ["code", "error", "error_code", "error_description"]) url.searchParams.delete(key);
    history.replaceState(history.state, "", url);
    if (callbackError) status = "Email confirmation link failed or expired. Try signing in again.";
    else {
      const result = await client.auth.exchangeCodeForSession(code);
      if (result.error) status = "Could not finish confirmation on this device. If your email is confirmed, sign in with your password.";
      else { session = result.data.session; status = "Email confirmed. Account signed in."; }
    }
  }
  // A restored session is only a local session; the database check verifies it online.
  const restored = await client.auth.getSession();
  if (!restored.error) session = restored.data.session;
  else if (!status) status = "Could not restore the saved session. Check your connection and sign in again.";
}
export function initCloudAccount(onChange) {
  notify = onChange;
  if (!supported()) return;
  config = readCloudConfig();
  if (config) void run(connectClient);
  window.addEventListener("storage", ev => {
    if (ev.key === CLOUD_CONFIG_KEY || ev.key === null) {
      const next = readCloudConfig();
      if (JSON.stringify(next) === JSON.stringify(config)) return;
      blocked = true;
      subscription?.unsubscribe();
      client?.auth.stopAutoRefresh();
      session = null;
      status = "Cloud connection changed in another tab. Reload this tab before using the account.";
      changed();
    }
  });
}
export function configureCloud(url, key) {
  if (busy || blocked || config || !supported()) return;
  try {
    config = saveCloudConfig(validateCloudConfig(url, key));
  } catch (e) {
    status = e instanceof DOMException ? "Could not save the connection on this device." : e.message;
    changed();
    return;
  }
  return run(connectClient);
}
export function retryCloud() { return run(connectClient); }
export function authenticateCloud(action, email, password) {
  if (!client || session || !["signin", "signup"].includes(action)) return;
  return run(async () => {
    const result = action === "signup"
      ? await client.auth.signUp({ email, password, options: { emailRedirectTo: returnUrl() } })
      : await client.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    session = result.data.session;
    status = session ? "Signed in. Your local library has not been uploaded." :
      "Check your email for a confirmation link, then sign in.";
  });
}
export function checkCloud() {
  if (!client || !session) return;
  return run(async () => {
    const { data, error } = await client.auth.getUser();
    if (error || !data?.user || data.user.id !== session?.user?.id) throw Error("Account verification failed");
    const id = data.user.id;
    // Only read the account ID column, and never retrieve another user's rows.
    for (const table of tables) {
      const result = await client.from(table).select("user_id").eq("user_id", id).limit(1);
      if (result.error || session?.user?.id !== id || blocked) throw Error("Schema check failed");
    }
    status = "Account verified and database reachable. Diary sync is not enabled yet.";
  }, "Could not verify the database. Check your connection, sign in again if needed, and run the CLD-1 SQL setup.");
}
export function signOutCloud() {
  if (!client) return;
  return run(async () => {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) throw error;
    session = null;
    status = "Signed out on this device. Local diary and GitHub settings are unchanged.";
  });
}
export function disconnectCloud() {
  if (session || !config) return;
  return run(async () => {
    if (client) {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
    }
    subscription?.unsubscribe();
    await client?.auth.stopAutoRefresh();
    localStorage.removeItem(CLOUD_CONFIG_KEY);
    client = null;
    config = readCloudConfig();
    if (config) await connectClient();
    status = config ? "Restored the deployment's default project." : "Cloud connection removed from this device.";
  });
}
