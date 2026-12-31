// Authentication and choosing which library is open. Copying a library lives in
// library-copy.js and only runs when the person confirms it. The remembered account comes from the SDK's saved session,
// so losing the connection (or an expired token) never looks like signing out.
import { CLOUD_CONFIG_KEY, readCloudConfig, saveCloudConfig, validateCloudConfig, cloudSessionKey,
  cloudProjectRef, isDefaultProject, rememberedAccount, forgetSession } from "./cloud-config.js";
import { changePassword, deleteAccount, finishRecovery, openRecovery, readAuthFragment, requestReset } from "./cloud-password.js";
import { activeLibrary, switchLibrary, takeNotice } from "./library-switch.js";
import { LIMITS } from "../core/account-limits.js";
import { parseLibrary } from "../core/library-scope.js";
import { accountFetch } from "./network.js";
import { accountPart } from "../core/parts.js";
import { createSupabaseProvider } from "./supabase-provider.js";
import { prepareLocalCopy, readLocalCopy, removeLocalCopy } from "./library-copy.js";

const tables = ["stubs_profiles", "stubs_titles", "stubs_records", "stubs_tv_progress",
  "stubs_lists", "stubs_list_items", "stubs_preferences", "stubs_tombstones", "stubs_sync_state"];
// Set just before the page reloads on sign-out, and acted on once it is closed.
const REMOVE = "stubs:cloud:remove";
const OFFLINE = "Can’t reach your account right now. Your library still works, and this device will reconnect by itself.";
const KEPT = "Signed out. This browser’s copy of the account library was kept because it has changes that haven’t synced.";
const EXPIRED = "That email link has expired or was already used. Sign in, or ask for a new link.";
const ENDED = "Your sign-in has ended. Sign in again to reconnect.";
let config = null, client = null, subscription = null, account = null, live = false;
// recovery: an emailed reset link being used now, { tokens } then { client, id, email }.
let recovery = null, unconfirmed = "", lastEmail = "";
// arrived: someone just signed in here, by password or by confirming their email.
let arrived = false, onArrive = () => {};
// Resolves once the account client has loaded, for lookups made while starting up.
let connected, whenConnected = new Promise((done) => (connected = done));
let status = "", busy = false, blocked = false, leaving = false, notify = () => {};
const supported = () => location.protocol === "https:" ||
  (location.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname));
const changed = () => notify();
export const cloudState = () => ({
  supported: supported(), config: config && { url: config.url, preset: isDefaultProject(config) },
  accountId: account?.id || "", email: account?.email || "", signedIn: !!account, live, ready: !!client, busy, status, blocked,
  library: activeLibrary && { email: activeLibrary.email },
  recovery: recovery && { email: recovery.email || "" }, unconfirmed, lastEmail: activeLibrary?.email || lastEmail,
});
const returnUrl = () => location.origin + location.pathname;
const errorMessage = (e) => {
  if (e?.name === "AuthRetryableFetchError" || e instanceof TypeError) return "Unable to reach Supabase. Check your connection and try again.";
  const code = e?.code;
  if (/invitation list/i.test(e?.message)) return "That email address isn’t on the invitation list. Check the spelling, or ask the person who runs Stubs to add it.";
  if (code === "invalid_credentials") return "Email or password incorrect.";
  if (code === "email_not_confirmed") return "Confirm your email first, then sign in.";
  if (code === "email_address_not_authorized") return "This project can’t send email to that address yet. Ask the project owner to set up an email provider.";
  if (code === "over_email_send_rate_limit") return "The email limit has been reached. Wait an hour, then try again.";
  if (code === "same_password") return "That is already the password. Choose a different one.";
  if ( code === "over_request_rate_limit" || e?.status === 429) return "Too many requests. Please wait and try again.";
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
  let done = false;
  try { await action(); done = true; }
  catch (e) { status = typeof fallback === "function" ? fallback(e) : fallback || errorMessage(e); }
  finally { busy = false; changed(); }
  if (arrived) { arrived = false; onArrive(); }
  return done;
}
async function leave(library, notice, home) {
  if (leaving) return;
  leaving = true;
  try { await switchLibrary(library, notice, home); }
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
      lastEmail = account.email;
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
  const { createClient } = await accountPart();
  // Separate session storage from portable preferences and all diary data.
  client = createClient(config.url, config.key, { auth: {
    storageKey: cloudSessionKey(config), persistSession: true, autoRefreshToken: true,
    flowType: "pkce", detectSessionInUrl: false
  }, global: { fetch: accountFetch } });
  connected();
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
    if (callbackError) status = EXPIRED;
    else {
      const result = await client.auth.exchangeCodeForSession(code);
      if (result.error) status = "Could not finish confirmation on this device. If your email is confirmed, sign in with your password.";
      else { applySession("SIGNED_IN", result.data.session); status = "Email confirmed. Account signed in."; arrived = true; }
    }
  }
  // Not awaited: with an expired token and no connection the SDK retries for
  // around 25 seconds, and the remembered account is already usable.
  void restore();
}
async function finishRemoval() {
  const saved = localStorage.getItem(REMOVE), library = parseLibrary(saved);
  if (!library) return;
  if (activeLibrary?.id === library.id) return localStorage.removeItem(REMOVE);
  const gone = await removeLocalCopy(library, { force: JSON.parse(saved).force === true });
  localStorage.removeItem(REMOVE);
  if (gone) return;
  status = KEPT;
  changed();
}
// Returns what the page should say or show: `notice` from before a reload, and
// `link` when an emailed link brought the person here.
export function initCloudAccount(onChange, arrive = () => {}) {
  notify = onChange;
  onArrive = arrive;
  if (!supported()) return;
  config = readCloudConfig();
  // Read and remove a link's tokens before anything else can see the address.
  const link = readAuthFragment(location.hash || "");
  if (link) history.replaceState(null, "", location.pathname + location.search + "#/settings");
  if (link?.tokens && config) recovery = { tokens: link.tokens };
  const query = new URL(location.href).searchParams, linked = !!link || ["code", "error", "error_code"].some((k) => query.has(k));
  const notice = link?.failed ? EXPIRED : link?.other ? "Email confirmed. Sign in with your password." : takeNotice();
  void finishRemoval();
  if (config) void run(connectClient).then(() => recovery && verifyRecovery()).then(() => { if (notice) { status ||= notice; changed(); } });
  else if (notice) status = notice;
  listen();
  return { notice, link: linked };
}
function listen() {
  window.addEventListener("online", () => {
    if (config && !client) void retryCloud(); // The account part itself never arrived.
    else if (account && !live) void restore();
  });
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
// The link's tokens live in memory only and are dropped once used or refused.
export function verifyRecovery() {
  if (!recovery?.tokens) return;
  return run(async () => {
    try { recovery = await openRecovery(config, recovery.tokens); }
    catch (e) {
      if (e?.name === "AuthRetryableFetchError" || e instanceof TypeError) throw e;
      recovery = null;
      throw new Error("Link refused");
    }
  }, (e) => (recovery ? errorMessage(e) : EXPIRED));
}
export function cancelRecovery() {
  recovery = null;
  status = "Password not changed.";
  changed();
}
export function resetCloudPassword(password) {
  if (!recovery?.client) return;
  return run(async () => {
    const { id, email } = recovery;
    await finishRecovery(recovery, password);
    recovery = null;
    lastEmail = email;
    if (account && account.id !== id) status = "Password changed for " + email + ". You’re still signed in as " + account.email + ".";
    else if (account) await renewSession(email, password);
    else status = "Password changed. Sign in with your new password.";
  });
}
// The change ended this browser's own session too, so start a new one.
async function renewSession(email, password) {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) { status = "Password changed. Sign in again with your new password."; return; }
  applySession("SIGNED_IN", data.session);
  status = "Password changed. Other devices need to sign in again.";
}
export function requestPasswordReset(email) {
  if (!config || account) return;
  return run(async () => {
    await requestReset(config, email, returnUrl());
    lastEmail = email;
    status = "If " + email + " has an account, a reset link is on its way. You can open it in any browser, but only once.";
  });
}
export function changeCloudPassword(current, password) {
  if (!client || !account) return;
  return run(async () => {
    const { id, email } = account;
    await changePassword(config, { id, email }, current, password);
    await renewSession(email, password);
  }, (e) => (e?.code === "invalid_credentials" ? "Your current password is incorrect." : errorMessage(e)));
}
export function resendConfirmation() {
  if (!client || account || !unconfirmed) return;
  return run(async () => {
    const { error } = await client.auth.resend({ type: "signup", email: unconfirmed, options: { emailRedirectTo: returnUrl() } });
    if (error) throw error;
    status = "Confirmation email sent again to " + unconfirmed + ". Check your spam folder too.";
  });
}
export function retryCloud() { return run(connectClient).then(() => verifyRecovery()); }
export function authenticateCloud(action, email, password) {
  if (!client || account || !["signin", "signup"].includes(action)) return;
  return run(async () => {
    const result = action === "signup"
      ? await client.auth.signUp({ email, password, options: { emailRedirectTo: returnUrl() } })
      : await client.auth.signInWithPassword({ email, password });
    lastEmail = email;
    unconfirmed = result.error?.code === "email_not_confirmed" || (action === "signup" && !result.error && !result.data.session) ? email : "";
    if (result.error) throw result.error;
    applySession("SIGNED_IN", result.data.session);
    arrived = !!account;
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
    // Added by CLD-3A. Stubs works without it, so this is a reminder, not a fault.
    const usage = await client.from("stubs_sync_state").select("entries,lists,bytes").eq("user_id", id).maybeSingle();
    if (usage.error && usage.error.code !== "42703") throw Error("Usage check failed");
    const { entries = 0, lists = 0, bytes = 0 } = usage.data || {};
    status = usage.error ? "Account verified. Account limits and invitations aren’t installed yet. Run the CLD-3A SQL file." :
      "Account verified and database ready. Using " + entries.toLocaleString("en") + " of " + LIMITS.entries.toLocaleString("en") + " entries, " +
      lists.toLocaleString("en") + " of " + LIMITS.lists.toLocaleString("en") + " lists and " + (bytes / 1048576).toFixed(1) + " of 50 MB.";
  }, "Could not verify the database. Check your connection, sign in again if needed, and make sure both SQL files (CLD-1, then CLD-2A) have been run.");
}
const accountLibrary = () => ({ project: cloudProjectRef(config), id: account.id, email: account.email });
// The signed-in account's storage, or null while signed out or not yet online.
export function accountAccess() {
  if (!client || !account || !live || leaving || blocked) return null;
  return { client, provider: createSupabaseProvider(client, account.id), library: accountLibrary() };
}
// What a shared film lookup needs to show who is asking, or null if that can't be
// confirmed. The SDK renews an expired token first, which can hang when offline.
export async function filmSession() {
  const within = (work, ms) => Promise.race([work, new Promise((done) => setTimeout(done, ms))]);
  await within(whenConnected, 10000);
  if (!client || !account || blocked || leaving) return null;
  const { url, key } = config, result = await within(client.auth.getSession().catch(() => null), 10000);
  const token = result?.data?.session?.access_token;
  return token && account ? { url, key, token } : null;
}
// Downloads the latest account library, then opens it. Resolves "partial" when a
// copy from another device is unfinished and the person should decide first.
export async function openAccountLibrary(allowPartial = false, home = false) {
  if (!account || activeLibrary) return;
  let partial = false;
  await run(async () => {
    const access = accountAccess(), library = accountLibrary();
    // Already in this browser: open it at once and let automatic sync catch up.
    if (await readLocalCopy(library)) return leave(library, "Your account library is open.", home);
    if (!access) throw new Error("Connect to the internet to open this account’s library here for the first time.");
    try { await prepareLocalCopy(access.provider, library, { allowPartial }); }
    catch (e) { partial = e.code === "partial"; throw e; }
    return leave(library, "Your account library is open.", home);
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
// Permanent. The account goes first; this browser is only tidied once the server
// has confirmed, so a failure leaves everything as it was.
export function deleteCloudAccount(password) {
  if (!client || !account) return;
  return run(async () => {
    const library = accountLibrary();
    await deleteAccount(config, account, password);
    subscription?.unsubscribe();
    await Promise.race([client.auth.stopAutoRefresh(), new Promise((r) => setTimeout(r, 1000))]);
    forgetSession(config);
    account = null;
    live = false;
    localStorage.setItem(REMOVE, JSON.stringify({ ...library, force: true }));
    return leave(null, "Your account and everything in it have been deleted. This device’s own library is unchanged.", true);
  }, (e) => e?.code === "invalid_credentials" ? "Your password is incorrect. Nothing was deleted." :
    e?.code === "PGRST202" ? "Account deletion isn’t installed yet. Run the CLD-3B SQL file." : errorMessage(e) + " Nothing on this device was removed.");
}
// For a copy that can no longer sync, such as after deleting the account elsewhere.
export function removeAccountCopy() {
  if (!activeLibrary || account) return;
  return run(() => {
    localStorage.setItem(REMOVE, JSON.stringify({ ...activeLibrary, force: true }));
    return leave(null, "The account library’s copy was removed from this browser. Nothing in the account changed.", true);
  }, "Could not remove the copy. Check browser storage.");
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
