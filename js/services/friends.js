// Friends, requests and blocks. Everything comes from the account each time, and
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
export const forgetPeople = () => photos.clear();
