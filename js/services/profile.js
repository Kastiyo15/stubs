// The signed-in person's own profile. Every read and save goes to the account,
// so nothing here is kept in the browser.
import { accountAccess } from "./cloud-account.js";

const COLUMNS = "username,display_name,bio,photo,favourites,sharing,lists,shared_from,findable";
const PROBLEMS = {
  stubs_username_taken: "That username is taken. Try another.",
  stubs_username_invalid: "Usernames use 3 to 20 letters, numbers or underscores.",
  stubs_name_invalid: "Enter a name of up to 50 characters.",
  stubs_bio_invalid: "Keep the bio to 300 characters.",
  stubs_photo_invalid: "That photo couldn’t be used. Try another.",
  stubs_favourites_invalid: "Choose up to four films and four shows.",
  stubs_too_many_lists: "You can share up to 200 lists.",
};
export function profileProblem(error, status) {
  const known = Object.keys(PROBLEMS).find((k) => error?.message?.includes(k));
  if (known) return PROBLEMS[known];
  if (["PGRST202", "42703", "42883"].includes(error?.code)) return "Profiles aren’t installed on this project yet. Run the SOC-1A SQL file.";
  if (status === 401 || error?.code === "PGRST301" || error?.code === "42501") return "Your sign-in has expired. Sign in again.";
  if (!status) return "Couldn’t reach your account. Check your connection.";
  return "Your account couldn’t complete that. Try again.";
}
async function ask(work) {
  const access = accountAccess();
  if (!access) throw new Error("Couldn’t reach your account. Check your connection.");
  let reply;
  try { reply = await work(access.client, access.library.id); } catch { reply = { error: {}, status: 0 }; }
  if (reply.error) throw new Error(profileProblem(reply.error, reply.status));
  return reply.data;
}
// null when this account has no profile.
export async function readProfile() {
  const row = await ask((client, id) => client.from("stubs_profiles").select(COLUMNS).eq("user_id", id).maybeSingle());
  return row?.username ? row : null;
}
export const saveProfile = (changes) => ask((client) => client.rpc("stubs_save_profile", { changes }));
export const deleteProfile = () => ask((client) => client.rpc("stubs_delete_profile"));
export const previewProfile = (friend) => ask((client) => client.rpc("stubs_preview_profile", { friend }));
