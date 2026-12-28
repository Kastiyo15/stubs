// The same limits the database enforces (supabase/migrations/202612280003_cld3a.sql).
export const LIMITS = Object.freeze({ entries: 20000, lists: 2000 });
const KEPT = " Your changes are safe on this device. Delete something you don’t need to make room.";
const messages = {
  stubs_limit_entries: "Your account is full. It can hold " + LIMITS.entries.toLocaleString("en") + " entries.",
  stubs_limit_lists: "Your account is full. It can hold " + LIMITS.lists.toLocaleString("en") + " lists.",
  stubs_limit_size: "Your account is full. It can hold 50 MB.",
};
// What to say when the database refuses a save for lack of room, or "".
export const limitMessage = (code) => (messages[code] ? messages[code] + KEPT : "");
// Before a copy starts: what the account would exceed once these are added, or "".
export function overLimit(records, account) {
  for (const name of ["entries", "lists"]) {
    const ids = new Set(account[name].map((r) => String(r.id)));
    for (const r of records[name]) ids.add(String(r.id));
    if (ids.size > Math.max(LIMITS[name], account[name].length))
      return "That would make " + ids.size.toLocaleString("en") + " " + name + ". An account can hold " + LIMITS[name].toLocaleString("en") + ".";
  }
  return "";
}
