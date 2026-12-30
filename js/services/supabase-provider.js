// Storage provider for an account library (contract: storage-providers.js).
// Used by automatic sync and by copying a library into an account.
import { limitMessage } from "../core/account-limits.js";
import { wire, wireText as text } from "../core/wire.js";

const PAGE = 500, BATCH = 200, BATCH_CHARS = 900000;
const sources = [
  { name: "entries", table: "stubs_records", key: "record_id", data: "record_data" },
  { name: "lists", table: "stubs_lists", key: "list_id", data: "list_data" },
];
function fail(error, status) {
  if (status === 401 || error?.code === "PGRST301") throw new Error("Your sign-in has expired. Sign in again to keep syncing.");
  if (["PGRST202", "PGRST205", "42P01", "42703"].includes(error?.code))
    throw new Error("The cloud database needs updating. Run the CLD-2A SQL file.");
  if (error?.code === "23514") throw new Error("An entry or list is too large to save to the cloud.");
  if (error?.code === "54000" && limitMessage(error.message)) throw new Error(limitMessage(error.message));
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
              // Zero marks a cancelled upload, which is not a deletion.
              if (!row.deleted_u) continue;
              data.tomb[id] = Math.max(data.tomb[id] || 0, row.deleted_u);
            } else {
              rows.set(id, row[column]);
              delete data.tomb[id];
            }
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
      // Deletions first: in a full account they make room for the rest.
      changes.sort((a, b) => ("deleted" in b) - ("deleted" in a));
      return { sent: changes.length, ...(await this.apply(changes, version)) };
    },
    // Send prepared changes in batches. `onBatch(sent)` may return false to stop
    // between batches; everything already sent stays saved.
    async apply(changes, version, onBatch) {
      const queue = [...changes];
      while (queue.length) {
        const batch = [];
        for (let size = 0; queue.length && batch.length < BATCH; ) {
          size += JSON.stringify(queue[0]).length;
          if (batch.length && size > BATCH_CHARS) break;
          batch.push(queue.shift());
        }
        const results = await ask(client.rpc("stubs_push", { changes: batch }));
        for (const r of results) if (r.ok) version[r.c][r.id] = r.rev;
        if (results.some((r) => !r.ok)) return { conflict: true };
        if (onBatch?.(changes.length - queue.length) === false) return { conflict: false, stopped: true, version, bytes: null };
      }
      return { conflict: false, version, bytes: null };
    },
    // Everything stored, for a full export. Changes made while reading are
    // fetched again until nothing moved, so the file is one consistent copy.
    async everything() {
      let pulled = await this.pull();
      for (let i = 0; ; i++) {
        const next = await this.pull(pulled);
        const settled = next.version?.rev === pulled.version?.rev;
        pulled = next;
        if (settled) break;
        if (i >= 5) throw new Error("Your account is changing on another device. Try again in a moment.");
      }
      const { data: settings } = await this.settings(), other = {};
      // The profile, and three tables from the first cloud release that are empty but part of the account.
      for (const [table, key] of [["stubs_profiles", "user_id"], ["stubs_titles", "title_key"], ["stubs_tv_progress", "record_id"], ["stubs_list_items", "list_id,item_id"]]) {
        const rows = [];
        for (;;) {
          let query = client.from(table).select("*").eq("user_id", userId);
          for (const column of key.split(",")) query = query.order(column);
          const page = await ask(query.range(rows.length, rows.length + PAGE - 1));
          rows.push(...page);
          if (page.length < PAGE) break;
        }
        if (rows.length) other[table] = rows.map(({ user_id, ...row }) => row);
      }
      // Friends, requests and blocks, if they are installed and in use.
      const people = await client.rpc("stubs_my_people", {});
      if (people.error && people.error.code !== "PGRST202") fail(people.error, people.status);
      const names = (rows) => rows.map(({ name, username, since }) => ({ name, username, ...(since ? { since } : {}) }));
      if (people.data) other.friends = Object.fromEntries(Object.entries(people.data).map(([k, rows]) => [k, names(rows)]));
      const sent = await client.rpc("stubs_my_recommendations", { whole: true });
      if (sent.error && sent.error.code !== "PGRST202") fail(sent.error, sent.status);
      const titles = (rows, who) => rows.map(({ title, kind, year, tmdb, note, sent: date, person }) => ({ [who]: person.username, title, kind, year, tmdb, note, date }));
      if (sent.data?.received.length || sent.data?.sent.length) other.recommendations = { received: titles(sent.data.received, "from"), sent: titles(sent.data.sent, "to") };
      const groups = await client.rpc("stubs_my_group_lists", {});
      if (groups.error && groups.error.code !== "PGRST202") fail(groups.error, groups.status);
      for (const { id } of groups.data?.joined || []) {
        const l = await ask(client.rpc("stubs_group_list", { which: id }));
        if (!l) continue;
        const who = new Map(l.people.map((p) => [p.id, p.username]));
        (other.shared_watchlists ||= []).push({ name: l.name, people: [...who.values()], titles: l.items.map(({ title, kind, year, tmdb, added, by }) => ({ title, kind, year, tmdb, added, by: who.get(by) || null })) });
      }
      const remarks = await client.rpc("stubs_my_remarks", {});
      if (remarks.error && remarks.error.code !== "PGRST202") fail(remarks.error, remarks.status);
      for (const k of ["comments", "likes"]) if (remarks.data?.[k].length) other["review_" + k] = remarks.data[k];
      const games = await client.rpc("stubs_my_challenges", {});
      if (games.error && games.error.code !== "PGRST202") fail(games.error, games.status);
      if (games.data?.joined.length) other.challenges = games.data.joined.map(({ name, goal, together, media, genre, first, last, people }) =>
        ({ name, goal, together, media, genre, first, last, people: people.map((p) => ({ username: p.username, counted: p.done })) }));
      return { ...pulled.data, preferences: settings.profile || null, other };
    },
    // One small settings row per account: { version, library, profile }.
    // `library` says whether a copy is still in progress; `profile` holds portable
    // preferences only, never credentials.
    async settings() {
      const row = await ask(client.from("stubs_preferences").select("preference_data,rev").eq("user_id", userId).maybeSingle());
      return { data: row?.preference_data || {}, rev: row?.rev || 0 };
    },
    // Saves only if nobody else changed it since it was read. Returns true or false.
    async saveSettings(data, rev) {
      const row = { preference_data: wire(data) };
      if (rev) return (await ask(client.from("stubs_preferences").update(row).eq("user_id", userId).eq("rev", rev).select("rev"))).length === 1;
      const { error, status } = await client.from("stubs_preferences").insert({ user_id: userId, ...row });
      if (error?.code === "23505") return false;
      if (error) fail(error, status);
      return true;
    },
  });
}
