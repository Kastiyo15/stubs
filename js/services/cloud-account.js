// Authentication and choosing which library is open. Copying a library lives in
// library-copy.js and only runs when the person confirms it. The remembered account comes from the SDK's saved session,
// so losing the connection (or an expired token) never looks like signing out.
import { CLOUD_CONFIG_KEY, readCloudConfig, saveCloudConfig, validateCloudConfig, cloudSessionKey,
  cloudProjectRef, isDefaultProject, rememberedAccount, forgetSession } from "./cloud-config.js";
import { activeLibrary, switchLibrary, takeNotice } from "./library-switch.js";
import { parseLibrary } from "../core/library-scope.js";
import { createSupabaseProvider } from "./supabase-provider.js";
import { prepareLocalCopy, readLocalCopy, removeLocalCopy } from "./library-copy.js";

const tables = ["stubs_profiles", "stubs_titles", "stubs_records", "stubs_tv_progress",
  "stubs_lists", "stubs_list_items", "stubs_preferences", "stubs_tombstones", "stubs_sync_state"];
// Set just before the page reloads on sign-out, and acted on once it is closed.
const REMOVE = "stubs:cloud:remove";
const OFFLINE = "Can’t reach your account right now. Your library still works, and this device will reconnect by itself.";
const KEPT = "Signed out. This browser’s copy of the account library was kept because it has changes that haven’t synced.";
const ENDED = "Your sign-in has ended. Sign in again to reconnect.";
let config = null, client = null, subscription = null, account = null, live = false;
let status = "", busy = false, blocked = false, leaving = false, notify = () => {};
const supported = () => location.protocol === "https:" ||
  (location.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname));
const changed = () => notify();
export const cloudState = () => ({
  supported: supported(), config: config && { url: config.url, preset: isDefaultProject(config) },
  accountId: account?.id || "", email: account?.email || "", signedIn: !!account, live, ready: !!client, busy, status, blocked,
  library: activeLibrary && { email: activeLibrary.email },
});
const returnUrl = () => location.origin + location.pathname;
const errorMessage = (e) => {
  if (e?.name === "AuthRetryableFetchError" || e instanceof TypeError) return "Unable to reach Supabase. Check your connection and try again.";
  const code = e?.code;
  if (code === "invalid_credentials") return "Email or password incorrect.";
  if (code === "email_not_confirmed") return "Confirm your email first, then sign in.";
  if (code === "email_address_not_authorized") return "This project can’t send email to that address yet. Ask the project owner to set up an email provider.";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || e?.status === 429) return "Too many requests. Please wait and try again.";
  if (code === "weak_password") return "Choose a stronger password.";
  if (code === "signup_disabled") return "New accounts are disabled for this project.";
  if (e?.status === 401 || e?.status === 403) return "Access refused. Check your project configuration and account.";
  return "Request failed. Check your connection, Supabase setup and account details.";
};
async function run(action, fallback) {
  if (busy || blocked || leaving) return;
  busy = true;
  status = "";
  changed();
  try { await action(); }
  catch (e) { status = typeof fallback === "function" ? fallback(e) : fallback || errorMessage(e); }
  finally { busy = false; changed(); }
}
async function leave(library, notice) {
  if (leaving) return;
  leaving = true;
  try { await switchLibrary(library, notice); }
  catch (e) { leaving = false; throw e; }
}
// An open account library must never outlast a different person signing in.
function closeForeignLibrary() {
  if (!activeLibrary || !account || (account.id === activeLibrary.id && cloudProjectRef(config) === activeLibrary.project)) return;
  void leave(null, "Signed in to a different account, so the previous account’s library was closed.").catch(() => {
    blocked = true;
    status = "The previous account’s library could not be closed. Check browser storage, then reload.";
    changed();
  });
}
function applySession(event, session) {
  if (leaving) return;
  if (session?.user?.id) {
    account = { id: session.user.id, email: session.user.email || "" };
    live = true;
    if (status === OFFLINE || status === ENDED) status = "";
  } else {
    live = false;
    if (account && (event === "SIGNED_OUT" || !rememberedAccount(config))) {
      account = null;
      if (!busy) status = ENDED;
    }
  }
  closeForeignLibrary();
}
async function restore() {
  if (!client) return;
  const current = client;
  const { data, error } = await current.auth.getSession().catch((e) => ({ error: e }));
  if (client !== current || leaving) return;
  // SDK token refresh fails for good only once it has removed the saved session.
  applySession(error || !data?.session ? "RESTORE" : "RESTORED", data?.session);
  if (error && account && !live) status ||= OFFLINE;
  changed();
}
async function connectClient() {
  if (!config || !supported() || client) return;
  account = rememberedAccount(config);
  closeForeignLibrary();
  const { createClient } = await import("../vendor/supabase.js");
  // Separate session storage from portable preferences and all diary data.
  client = createClient(config.url, config.key, { auth: {
    storageKey: cloudSessionKey(config), persistSession: true, autoRefreshToken: true,
    flowType: "pkce", detectSessionInUrl: false
  } });
  subscription = client.auth.onAuthStateChange((event, session) => {
    applySession(event, session);
    if (!busy) changed();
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
      else { applySession("SIGNED_IN", result.data.session); status = "Email confirmed. Account signed in."; }
    }
  }
  // Not awaited: with an expired token and no connection the SDK retries for
  // around 25 seconds, and the remembered account is already usable.
  void restore();
}
async function finishRemoval() {
  const library = parseLibrary(localStorage.getItem(REMOVE));
  if (!library) return;
  if (activeLibrary?.id === library.id) return localStorage.removeItem(REMOVE);
  const gone = await removeLocalCopy(library);
  localStorage.removeItem(REMOVE);
  if (gone) return;
  status = KEPT;
  changed();
}
export function initCloudAccount(onChange) {
  notify = onChange;
  if (!supported()) return;
  config = readCloudConfig();
  const notice = takeNotice();
  void finishRemoval();
  if (config) void run(connectClient).then(() => { if (notice) { status ||= notice; changed(); } });
  else if (notice) status = notice;
  window.addEventListener("online", () => { if (account && !live) void restore(); });
  window.addEventListener("storage", ev => {
    if (ev.key === CLOUD_CONFIG_KEY || ev.key === null) {
      const next = readCloudConfig();
      if (JSON.stringify(next) === JSON.stringify(config)) return;
      blocked = true;
      subscription?.unsubscribe();
      client?.auth.stopAutoRefresh();
      account = null;
      live = false;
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
  if (!client || account || !["signin", "signup"].includes(action)) return;
  return run(async () => {
    const result = action === "signup"
      ? await client.auth.signUp({ email, password, options: { emailRedirectTo: returnUrl() } })
      : await client.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    applySession("SIGNED_IN", result.data.session);
    status = account ? (activeLibrary ? "Signed in. Syncing your account library." : "Signed in. Nothing has been uploaded.") :
      "Check your email for a confirmation link, then sign in.";
  });
}
export function checkCloud() {
  if (!client || !account) return;
  return run(async () => {
    const { data, error } = await client.auth.getUser();
    if (error || !data?.user || data.user.id !== account?.id) throw Error("Account verification failed");
    const id = data.user.id;
    // Only read the account ID column, and never retrieve another user's rows.
    for (const table of tables) {
      const result = await client.from(table).select("user_id").eq("user_id", id).limit(1);
      if (result.error || account?.id !== id || blocked) throw Error("Schema check failed");
    }
    status = "Account verified and database ready.";
  }, "Could not verify the database. Check your connection, sign in again if needed, and make sure both SQL files (CLD-1, then CLD-2A) have been run.");
}
const accountLibrary = () => ({ project: cloudProjectRef(config), id: account.id, email: account.email });
// The signed-in account's storage, or null while signed out or not yet online.
export function accountAccess() {
  if (!client || !account || !live || leaving || blocked) return null;
  return { provider: createSupabaseProvider(client, account.id), library: accountLibrary() };
}
// Downloads the latest account library, then opens it. Resolves "partial" when a
// copy from another device is unfinished and the person should decide first.
export async function openAccountLibrary(allowPartial = false) {
  if (!account || activeLibrary) return;
  let partial = false;
  await run(async () => {
    const access = accountAccess(), library = accountLibrary();
    // Already in this browser: open it at once and let automatic sync catch up.
    if (readLocalCopy(library)) return leave(library, "Account library open. This device’s own library is unchanged.");
    if (!access) throw new Error("Connect to the internet to open this account’s library here for the first time.");
    try { await prepareLocalCopy(access.provider, library, { allowPartial }); }
    catch (e) { partial = e.code === "partial"; throw e; }
    return leave(library, "Account library open. This device’s own library is unchanged.");
  }, (e) => e.message);
  return partial ? "partial" : undefined;
}
export function closeAccountLibrary() {
  if (!activeLibrary) return;
  return run(() => leave(null, "Back to this device’s own library. The account library is kept in this browser and syncs again when you open it."),
    "Could not close the account library. Check browser storage.");
}
// `remove` also takes the account library’s copy out of this browser, but only
// if the account has everything in it.
export function signOutCloud(remove = false) {
  if (!client || !account) return;
  const library = accountLibrary();
  return run(async () => {
    // Offline, the SDK can wait on retries or keep the session. Signing out of
    // this device must always work, so remove the saved session directly.
    const result = await Promise.race([
      client.auth.signOut({ scope: "local" }).catch((error) => ({ error })),
      new Promise((done) => setTimeout(done, 4000, { error: true })),
    ]);
    let done = "Signed out on this device." + (remove ? "" : " Nothing was deleted.");
    if (result.error || activeLibrary) {
      subscription?.unsubscribe();
      await Promise.race([client.auth.stopAutoRefresh(), new Promise((r) => setTimeout(r, 1000))]);
      forgetSession(config);
      account = null;
      live = false;
      if (remove) localStorage.setItem(REMOVE, JSON.stringify(library));
      return leave(null, done);
    }
    account = null;
    live = false;
    if (remove && !(await removeLocalCopy(library))) done = KEPT;
    status = done;
  }, "Could not sign out completely. Check browser storage, then reload and try again.");
}
export function disconnectCloud() {
  if (account || activeLibrary || !config) return;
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
