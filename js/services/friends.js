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
// 30 viewings at a time, newest first. `last` is the last one already shown.
export async function readFeed(last) {
  const { items, people } = await callActivity("stubs_friend_feed", { after: last ? { watched: last.watched, person: last.person.id, id: last.id } : null, known: known() });
  const who = new Map(people.map((p) => [p.id, withPhoto(p)]));
  return items.map((x) => ({ ...x, person: who.get(x.person) || { id: x.person } }));
}
export const friendsOnTitle = async (media, title) => (await callActivity("stubs_title_friends", { media, title, known: known() })).map((x) => ({ ...x, person: withPhoto(x.person) }));
export const morePerson = (person, part, after, list = null) => callActivity("stubs_person_more", { person, part, after, list });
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
export const forgetPeople = () => photos.clear();
