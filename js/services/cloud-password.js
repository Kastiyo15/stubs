// Password reset and change, and deleting the account. All use a separate, short-lived client that never
// touches the saved sign-in, so an emailed link can't quietly sign this browser
// in to somebody's account.
import { cloudSessionKey } from "./cloud-config.js";
import { accountFetch } from "./network.js";
import { accountPart } from "../core/parts.js";

let made = 0;
async function temporaryClient(config, name) {
  const { createClient } = await accountPart();
  return createClient(config.url, config.key, { auth: {
    storageKey: cloudSessionKey(config) + ":" + name + ++made, persistSession: false, autoRefreshToken: false,
    // Reset links work in any browser. The app's usual flow only works in the one
    // that asked, which fails for an installed app whose mail opens elsewhere.
    flowType: "implicit", detectSessionInUrl: false,
  }, global: { fetch: accountFetch } });
}
// What Supabase appended to the address after an emailed link, or null for an
// ordinary Stubs address such as "#/diary".
export function readAuthFragment(hash) {
  if (!/^#(?!\/)/.test(hash)) return null;
  const p = new URLSearchParams(hash.slice(1));
  if (p.has("error") || p.has("error_code")) return { failed: true };
  const access_token = p.get("access_token"), refresh_token = p.get("refresh_token");
  if (!access_token || !refresh_token) return null;
  return p.get("type") === "recovery" ? { tokens: { access_token, refresh_token } } : { other: true };
}
const checked = ({ data, error }) => { if (error) throw error; return data; };

export async function requestReset(config, email, redirectTo) {
  checked(await (await temporaryClient(config, "reset")).auth.resetPasswordForEmail(email, { redirectTo }));
}
// Confirms the link with the server, so the person sees whose password it is.
export async function openRecovery(config, tokens) {
  const client = await temporaryClient(config, "recovery"), { user } = checked(await client.auth.setSession(tokens));
  if (!user?.id) throw new Error("No account in the reset link");
  return { client, id: user.id, email: user.email || "" };
}
// Changing a password ends every other session of the account on the server.
export async function finishRecovery({ client }, password) {
  checked(await client.auth.updateUser({ password }));
  await client.auth.signOut({ scope: "local" }).catch(() => {});
}
// Signing in with the current password proves who is asking, even if this browser
// was left open, and satisfies Supabase's optional "recent sign-in" rule.
export async function changePassword(config, account, current, password) {
  const client = await temporaryClient(config, "change");
  const { user } = checked(await client.auth.signInWithPassword({ email: account.email, password: current }));
  try {
    if (user?.id !== account.id) throw new Error("Different account");
    checked(await client.auth.updateUser({ password, current_password: current }));
  } finally { await client.auth.signOut({ scope: "local" }).catch(() => {}); }
}
// Deletes the account on the server for good. The function only accepts a caller
// who entered the password moments ago, and can only delete that caller.
export async function deleteAccount(config, account, password) {
  const client = await temporaryClient(config, "delete");
  const { user } = checked(await client.auth.signInWithPassword({ email: account.email, password }));
  let gone = false;
  try {
    if (user?.id !== account.id) throw new Error("Different account");
    const { error, status } = await client.rpc("stubs_delete_account");
    if (error && status) throw error;
    // The reply was lost: ask whether the account is still there.
    if (error) {
      const now = await client.auth.getUser();
      if (now.error?.code !== "user_not_found") throw new TypeError("Failed to fetch");
    }
    gone = true;
  } finally { if (!gone) await client.auth.signOut({ scope: "local" }).catch(() => {}); }
}
