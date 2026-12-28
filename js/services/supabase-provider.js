// Storage provider for an account library (contract: storage-providers.js).
// Prepared and tested in CLD-2A but not connected: nothing calls it in the app yet.
import { canonical } from "../core/merge.js";

const PAGE = 500, BATCH = 200, BATCH_CHARS = 900000;
const sources = [
  { name: "entries", table: "stubs_records", key: "record_id", data: "record_data" },
  { name: "lists", table: "stubs_lists", key: "list_id", data: "list_data" },
];
// PostgreSQL rejects NUL characters and half of an emoji, which text shortened
// mid-character can contain. One such review must not block a whole library.
export function wire(value) {
  if (typeof value === "string") return value.replaceAll("\u0000", "").toWellFormed();
  if (Array.isArray(value)) return value.map(wire);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [wire(k), wire(v)]));
  return value;
}
const text = (record) => JSON.stringify(canonical(wire(record)));

function fail(error, status) {
  if (status === 401 || error?.code === "PGRST301") throw new Error("Your sign-in has expired. Sign in again to keep syncing.");
  if (["PGRST202", "PGRST205", "42P01", "42703"].includes(error?.code))
    throw new Error("The cloud database needs updating. Run the CLD-2A SQL file.");
  if (error?.code === "23514") throw new Error("An entry or list is too large to save to the cloud.");
  if (!status) throw new Error("Couldn’t reach the cloud. Check your connection.");
  throw new Error("The cloud couldn’t complete the request (" + (error?.code || status) + ").");
}
async function ask(request) {
  const { data, error, status } = await request;
  if (error) fail(error, status);
  return data;
}

export function createSupabaseProvider(client, userId) {
  return Object.freeze({
    id: "supabase",
    label: "your account",
    configured: () => true,
    baselineKey: () => JSON.stringify(["supabase", userId]),
    // Returns the whole library; with `previous` only later changes are fetched.
    async pull(previous) {
      const since = previous?.version?.rev || 0;
      const state = await ask(client.from("stubs_sync_state").select("rev").eq("user_id", userId).maybeSingle());
      const until = state?.rev || 0;
      const version = { rev: until, entries: { ...previous?.version?.entries }, lists: { ...previous?.version?.lists } };
      const data = { entries: [], lists: [], tomb: { ...previous?.data?.tomb } };
      for (const { name, table, key, data: column } of sources) {
        const rows = new Map((previous?.data?.[name] || []).map((r) => [String(r.id), r]));
        // Rows edited while paging move past `until` and arrive with the next pull.
        for (let from = since; from < until; ) {
          const page = await ask(client.from(table).select([key, column, "rev", "deleted_u"].join())
            .eq("user_id", userId).gt("rev", from).lte("rev", until).order("rev").limit(PAGE));
          if (!page.length) break;
          for (const row of page) {
            const id = row[key];
            version[name][id] = row.rev;
            if (row.deleted_u != null) {
              rows.delete(id);
              data.tomb[id] = Math.max(data.tomb[id] || 0, row.deleted_u);
            } else rows.set(id, row[column]);
          }
          from = page.at(-1).rev;
        }
        data[name] = [...rows.values()];
      }
      return { data, version: until ? version : null, bytes: null };
    },
    async push(data, pulled) {
      const version = { rev: pulled.version?.rev || 0, entries: { ...pulled.version?.entries }, lists: { ...pulled.version?.lists } };
      const changes = [], live = new Set();
      for (const { name } of sources) {
        const known = new Map(pulled.data[name].map((r) => [String(r.id), text(r)]));
        for (const record of data[name]) {
          const id = String(record.id);
          live.add(id);
          if (known.get(id) !== text(record)) changes.push({ c: name, id, base: version[name][id] || 0, data: wire(record) });
        }
      }
      for (const [id, time] of Object.entries(data.tomb)) {
        if (live.has(id) || pulled.data.tomb[id] === time) continue;
        const name = version.lists[id] ? "lists" : "entries";
        changes.push({ c: name, id, base: version[name][id] || 0, deleted: Math.floor(time) });
      }
      while (changes.length) {
        const batch = [];
        for (let size = 0; changes.length && batch.length < BATCH; ) {
          size += JSON.stringify(changes[0]).length;
          if (batch.length && size > BATCH_CHARS) break;
          batch.push(changes.shift());
        }
        const results = await ask(client.rpc("stubs_push", { changes: batch }));
        for (const r of results) if (r.ok) version[r.c][r.id] = r.rev;
        if (results.some((r) => !r.ok)) return { conflict: true };
      }
      return { conflict: false, version, bytes: null };
    },
  });
}
