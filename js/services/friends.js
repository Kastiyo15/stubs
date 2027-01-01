// Friends, requests, blocks and what friends have shared. Everything comes from the account each time, and
// nothing about other people is kept in the browser after the page closes.
import { askAccount } from "./profile.js";

// Photos already received while this page is open, by person and version.
const photos = new Map();
const known = () => Object.fromEntries([...photos].map(([id, p]) => [id, p.mark]));
function withPhoto(p) {
  if (p.photo) photos.set(p.id, { mark: p.mark, photo: p.photo });
  const had = photos.get(p.id);
  return { ...p, photo: p.mark && had?.mark === p.mark ? had.photo : null };
}
const call = (name, args) => askAccount((client) => client.rpc(name, args), "SOC-1B");

// null when this account has no profile yet.
export async function readPeople() {
  const all = await call("stubs_my_people", { known: known() });
  return all && { ...all, friends: all.friends.map(withPhoto), received: all.received.map(withPhoto), sent: all.sent.map(withPhoto) };
}
export const findPeople = async (words) => (await call("stubs_find_people", { words, known: known() })).map(withPhoto);
export const viewPerson = (person) => call("stubs_view_person", { person });
export const connectWith = (person, action) => call("stubs_connect", { person, action });
export const requestCount = () => call("stubs_request_count", {});
const callActivity = (name, args) => askAccount((client) => client.rpc(name, args), "SOC-1C");
const callPage = (name, args) => askAccount((client) => client.rpc(name, args), "PRO-2");
// 30 viewings at a time, newest first. `last` is the last one already shown. With
// `pick`, only some of them; without, it works before the PRO-2 SQL is run too.
export async function readFeed(last, pick = null) {
  const args = { after: last ? { watched: last.watched, person: last.person.id, id: last.id } : null, known: known() };
  const { items, people } = await (pick ? callPage("stubs_friends_activity", { ...args, pick }) : callActivity("stubs_friend_feed", args));
  const who = new Map(people.map((p) => [p.id, withPhoto(p)]));
  return items.map((x) => ({ ...x, person: who.get(x.person) || { id: x.person } }));
}
// The parts beside the feed, and what happened on the reader's own reviews.
export const readGlance = () => callPage("stubs_friends_glance", {});
export const needsPageSql = (e) => /PRO-2 SQL/.test(e.message);
export const friendsOnTitle = async (media, title) => (await callActivity("stubs_title_friends", { media, title, known: known() })).map((x) => ({ ...x, person: withPhoto(x.person) }));
export const morePerson = (person, part, after, list = null) => callActivity("stubs_person_more", { person, part, after, list });
const callProfile = (name, args) => askAccount((client) => client.rpc(name, args), "PRO-1");
// Counts for the charts, or null when that person's activity isn't shared.
export const personStats = (person, member = false) => callProfile("stubs_person_stats", { person, member });
// Totals for the Stats page, for all time or one year. Null when they aren't shared.
export const personInsights = (person, year = null, member = false) => askAccount((client) => client.rpc("stubs_person_insights", { person, in_year: year, member }), "STAT-4");
// Friends who share their level: [{ id, name, total, gained }], where gained is XP in that month.
export const readLevels = (month) => askAccount((client) => client.rpc("stubs_friends_levels", { in_month: month }), "XP-3");
// { total, rows }: 60 viewings ("diary") or titles ("titles") at a time.
export const personTitles = (person, part, filter, skip = 0) => callProfile("stubs_person_titles", { person, part, filter, skip });
// null when there is nobody to compare with. With `skip`, only more titles.
export const comparePeople = (person, skip = 0) => askAccount((client) => client.rpc("stubs_compare", { person, skip }), "SOC-2A");
const callRecommend = (name, args) => askAccount((client) => client.rpc(name, args), "SOC-2B");
export const sendTitle = (people, { title, kind, year, tmdb, po }, note) => callRecommend("stubs_recommend", { people, title: { title, kind, year, tmdb, po }, note });
// Friends who were already sent a title, or null without any friends.
export const sentTo = (media, title) => callRecommend("stubs_recommended_to", { media, title });
export const readRecommendations = async () => (await callRecommend("stubs_my_recommendations", { known: known() })).received.map((r) => ({ ...r, person: withPhoto(r.person) }));
export const answerRecommendation = (recommendation) => callRecommend("stubs_answer_recommendation", { recommendation });
const callGroups = (name, args) => askAccount((client) => client.rpc(name, args), "SOC-2C");
// joined and invited. With a title, `has` says which lists already hold it.
export async function readGroups(media = null, title = null) {
  const all = await callGroups("stubs_my_group_lists", { known: known(), media, title });
  return { joined: all.joined.map((l) => ({ ...l, people: l.people.map(withPhoto) })), invited: all.invited.map((l) => ({ ...l, person: withPhoto(l.person) })) };
}
export async function readGroup(which) {
  const l = await callGroups("stubs_group_list", { which, known: known() });
  return l && { ...l, people: l.people.map(withPhoto) };
}
export const saveGroup = (which, name) => callGroups("stubs_group_save", { which, name });
export const groupAct = (which, action, person = null) => callGroups("stubs_group_act", { which, action, person });
export const groupItem = (which, { title, kind, year, tmdb, po }, present) => callGroups("stubs_group_item", { which, title: { title, kind, year, tmdb, po }, present });
const callReviews = (name, args) => askAccount((client) => client.rpc(name, args), "SOC-2D");
// A review is its author's profile ID and its entry's ID. No person means the reader.
export const readMarks = (reviews) => callReviews("stubs_review_marks", { reviews });
export async function readThread(person, review) {
  const t = await callReviews("stubs_review_thread", { person, review, known: known() });
  return t && { ...t, people: t.people.map(withPhoto) };
}
export const actOnReview = (person, review, action, upto = null) => callReviews("stubs_review_act", { person, review, action, upto });
export const sendComment = (person, review, body, id) => callReviews("stubs_review_comment", { person, review, body, id });
export const deleteComment = (comment) => callReviews("stubs_review_uncomment", { comment });
const callChallenges = (name, args) => askAccount((client) => client.rpc(name, args), "SOC-2E");
const withPhotos = (c) => ({ ...c, people: c.people.map(withPhoto) });
export async function readChallenges() {
  const all = await callChallenges("stubs_my_challenges", { known: known() });
  return { joined: all.joined.map(withPhotos), invited: all.invited.map((c) => ({ ...c, person: withPhoto(c.person) })) };
}
export async function readChallenge(which) {
  const c = await callChallenges("stubs_challenge", { which, known: known() });
  return c && withPhotos(c);
}
export const saveChallenge = (which, name, rules = null) => callChallenges("stubs_challenge_save", { which, name, rules });
export const challengeAct = (which, action, person = null) => callChallenges("stubs_challenge_act", { which, action, person });
export const forgetPeople = () => photos.clear();
