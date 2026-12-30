// Which library this page has open: the device's own, or one signed-in account's.
// The pointer is read once at startup and every personal storage key derives from
// it, so changing library always reloads the page. Nothing from one library can
// stay in memory, and the device library keeps its original key names.
export const LIBRARY_KEY = "stubs:library";
const DEVICE_PREFIX = "stubs:";

export function parseLibrary(text) {
  try {
    const v = JSON.parse(text);
    if (/^[a-z0-9]+$/.test(v.project) && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v.id))
      return { project: v.project, id: v.id, email: typeof v.email === "string" ? v.email : "" };
  } catch {}
  return null;
}
export const libraryPrefix = (library) =>
  library ? DEVICE_PREFIX + "@" + library.project + "." + library.id + ":" : DEVICE_PREFIX;

function readPointer() {
  try { return globalThis.localStorage?.getItem(LIBRARY_KEY) ?? null; } catch { return null; }
}
const opened = readPointer();
export const activeLibrary = Object.freeze(parseLibrary(opened));
export const PREFIX = libraryPrefix(activeLibrary);
export const scopedKey = (name) => PREFIX + name;
// IndexedDB names: existing device databases keep their names.
export const databaseFor = (name, library) => library ? name + "@" + library.project + "." + library.id : name;
export const scopedDatabase = (name) => databaseFor(name, activeLibrary);
export const libraryChanged = () => readPointer() !== opened;

export function pointToLibrary(library, storage = globalThis.localStorage) {
  if (!library) return storage.removeItem(LIBRARY_KEY);
  const value = JSON.stringify(library);
  if (!parseLibrary(value)) throw new Error("Invalid account library.");
  storage.setItem(LIBRARY_KEY, value);
}
