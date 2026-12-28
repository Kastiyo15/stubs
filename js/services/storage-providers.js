// The one contract sync uses, so merging never depends on where a diary lives:
//   id, label      identity and the name shown in messages
//   configured()   whether this device can use it now
//   baselineKey()  identifies the destination of the last-synced copy
//   pull(previous) -> { data: {entries, lists, tomb}, version, bytes }
//                  version null means nothing has been stored there yet
//   push(data, pulled) -> { conflict: true } when the remote moved on since
//                  `pulled`, otherwise { conflict: false, version, bytes }
// One provider per library: account libraries never use the device's GitHub repo.
import { activeLibrary } from "../core/library-scope.js";
import { githubProvider } from "./github.js";

// Supplied at startup, because signing in depends on much of the app.
let accountAccess = () => null;
export let accountStatus = () => ({ live: false, signedIn: false });
export function connectAccount(access, status) { accountAccess = access; accountStatus = status; }
export function providerFor(library) {
  if (library) {
    // Only while signed in to the same account that owns the open library.
    const access = accountAccess();
    return access?.library.id === library.id && access.library.project === library.project ? access.provider : null;
  }
  return githubProvider.configured() ? githubProvider : null;
}
export const activeProvider = () => providerFor(activeLibrary);
