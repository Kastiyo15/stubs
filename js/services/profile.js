// The signed-in person's own profile. Every read and save goes to the account,
// so nothing here is kept in the browser.
import { accountAccess } from "./cloud-account.js";

const COLUMNS = "public_id,username,display_name,bio,photo,favourites,sharing,lists,shared_from,findable", BADGES = ",badges,badge_picks", LEVEL = ",xp";
const PROBLEMS = {
  stubs_username_taken: "That username is taken. Try another.",
  stubs_username_invalid: "Usernames use 3 to 20 letters, numbers or underscores.",
  stubs_badges_invalid: "Those badges couldn’t be saved. Try again.",
  stubs_sharing_invalid: "That choice needs one more step in Supabase: run the STAT-4 and XP-3 SQL files.",
  stubs_name_invalid: "Enter a name of up to 50 characters.",
  stubs_bio_invalid: "Keep the bio to 300 characters.",
  stubs_photo_invalid: "That photo couldn’t be used. Try another.",
  stubs_favourites_invalid: "Choose up to four films and four shows.",
  stubs_too_many_lists: "You can share up to 200 lists.",
  stubs_needs_profile: "Create your profile first.",
  stubs_person_missing: "That profile isn’t available any more.",
  stubs_request_gone: "That request is no longer there.",
  stubs_too_many_people: "You’ve reached the limit for this. Remove some first.",
  stubs_slow_down_recommend: "You’ve sent a lot of recommendations today. Try again tomorrow.",
  stubs_slow_down_group: "You’ve made a lot of shared watchlists today. Try again tomorrow.",
  stubs_slow_down_invite: "You’ve sent a lot of invitations today. Try again tomorrow.",
  stubs_slow_down_add: "You’ve added a lot of titles today. Try again tomorrow.",
  stubs_list_missing: "This shared watchlist isn’t available any more.",
  stubs_list_full: "A shared watchlist can hold up to 500 titles.",
  stubs_group_full: "A shared watchlist can have up to 20 people.",
  stubs_too_many_groups: "You can own up to 20 shared watchlists.",
  stubs_slow_down_like: "You’ve liked a lot of reviews today. Try again tomorrow.",
  stubs_slow_down_comment: "You’ve written a lot of comments today. Try again tomorrow.",
  stubs_review_missing: "This review isn’t shared with you any more.",
  stubs_comments_off: "Comments are off for this review.",
  stubs_comments_full: "This review can’t take any more comments.",
  stubs_comment_invalid: "Comments can be up to 1,000 characters.",
  stubs_slow_down_challenge: "You’ve made a lot of challenges today. Try again tomorrow.",
  stubs_challenge_missing: "This challenge isn’t available any more.",
  stubs_challenge_invalid: "Check the number and dates. A challenge can start up to a month ago and last up to a year, and can’t already be over.",
  stubs_challenge_full: "A challenge can have up to 20 people.",
  stubs_too_many_challenges: "You can own up to 20 challenges. Delete an old one first.",
  stubs_note_long: "That note is too long.",
  stubs_title_invalid: "This title can’t be recommended, because it has no TMDB link.",
  stubs_slow_down_search: "That’s a lot of searches. Try again in a minute.",
  stubs_slow_down_ask: "That’s a lot of requests for one day. Try again tomorrow.",
};
export function profileProblem(error, status, batch = "SOC-1A") {
  const known = Object.keys(PROBLEMS).find((k) => error?.message?.includes(k));
  if (known) return PROBLEMS[known];
  if (["PGRST202", "42703", "42883"].includes(error?.code)) return /^(PRO|STAT|XP)-/.test(batch) ? "This needs one more step in Supabase: run the " + batch + " SQL file." : (batch === "SOC-1A" ? "Profiles" : "Friends") + " aren’t installed on this project yet. Run the " + batch + " SQL file.";
  if (status === 401 || error?.code === "PGRST301" || error?.code === "42501") return "Your sign-in has expired. Sign in again.";
  if (!status) return "Couldn’t reach your account. Check your connection.";
  return "Your account couldn’t complete that. Try again.";
}
export async function askAccount(work, batch) {
  const access = accountAccess();
  if (!access) throw new Error("Couldn’t reach your account. Check your connection.");
  let reply;
  try { reply = await work(access.client, access.library.id); } catch { reply = { error: {}, status: 0 }; }
  if (reply.error) throw new Error(profileProblem(reply.error, reply.status, batch));
  return reply.data;
}
// Whether this project has the BADGE-2 SQL. Without it everything else still works.
let badgesReady = true, levelReady = true;
export const canShareBadges = () => badgesReady;
// The same for the XP-3 SQL.
export const canShareLevel = () => badgesReady && levelReady;
const older = (reply) => reply.error?.code === "42703";
// null when this account has no profile.
export async function readProfile() {
  const row = await askAccount(async (client, id) => {
    const read = (columns) => client.from("stubs_profiles").select(columns).eq("user_id", id).maybeSingle();
    let reply = await read(COLUMNS + BADGES + LEVEL);
    levelReady = badgesReady = !older(reply);
    if (levelReady) return reply;
    reply = await read(COLUMNS + BADGES);
    badgesReady = !older(reply);
    return badgesReady ? reply : read(COLUMNS);
  });
  return row?.username ? row : null;
}
// Only what sharing badges and a level depends on, without the photo. null without a profile or the SQL.
export async function readBadgeChoices() {
  const row = await askAccount(async (client, id) => {
    const read = (columns) => client.from("stubs_profiles").select(columns).eq("user_id", id).maybeSingle(), some = "username,sharing,lists,shared_from,badges";
    let reply = await read(some + LEVEL);
    if (older(reply)) reply = await read(some);
    return older(reply) ? { data: null } : reply;
  });
  return row?.username ? row : null;
}
// False when the choices changed since they were read.
export const saveBadges = (earned, { sharing, shared_from, lists }) => askAccount((client) => client.rpc("stubs_save_badges", { earned, choices: { level: sharing.badges, from: shared_from, lists } }));
export const saveLevel = (earned, { sharing, shared_from }) => askAccount((client) => client.rpc("stubs_save_level", { earned, choices: { level: sharing.level, from: shared_from } }));
export const saveProfile = (changes) => askAccount((client) => client.rpc("stubs_save_profile", { changes }));
export const deleteProfile = () => askAccount((client) => client.rpc("stubs_delete_profile"));
export const previewProfile = (friend) => askAccount((client) => client.rpc("stubs_preview_profile", { friend }));
