// Shared by the cloud tests: the shipped SQL on PGlite, and the few Supabase
// client calls the app makes, run as a chosen signed-in user.
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

export const sql = (path) => readFile(new URL("../../supabase/" + path, import.meta.url), "utf8");
export const A = "a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1", B = "b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2";

const shell = new PGlite();
await shell.exec(`create role anon; create role authenticated; create role supabase_auth_admin; create role service_role bypassrls; create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  -- Supabase grants new tables and functions to these roles; the SQL must undo that.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`);
await shell.exec(await sql("migrations/202612280001_cld1.sql"));
export const cld1 = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280002_cld2a.sql"));
await shell.exec(`insert into auth.users values ('${A}'), ('${B}')`);
export const cld2a = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280003_cld3a.sql"));
export const cld3a = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280004_cld3b.sql"));
export const cld3b = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280005_cld3c.sql"));
export const cld3c = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280006_soc1a.sql"));
export const soc1a = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280007_soc1b.sql"));
export const soc1b = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280008_soc1c.sql"));
export const soc1c = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280009_soc2a.sql"));
export const soc2a = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280010_soc2b.sql"));
export const soc2b = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280011_soc2c.sql"));
export const soc2c = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280012_soc2d.sql"));
export const soc2d = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280013_soc2e.sql"));
export const soc2e = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280014_soc3a.sql"));
export const soc3a = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280015_pro1.sql"));
export const pro1 = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280016_pro2.sql"));
export const pro2 = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280017_badge2.sql"));
export const badge2 = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280018_stat4.sql"));
export const stat4 = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280019_xp3.sql"));
export const xp3 = await shell.dumpDataDir("none");
await shell.close();
// An open engine keeps the test process alive.
const opened = [];
export const open = async (dump) => { const db = await PGlite.create({ loadDataDir: dump }); opened.push(db); return db; };
test.after(() => Promise.all(opened.map((db) => db.closed || db.close())));

// The few query-builder calls the provider makes, run as that signed-in user.
// `max` imitates Supabase's cap on rows per response.
export function clientFor(db, user, { max = 1000, before, after } = {}) {
  const as = (query, params) => db.transaction(async (tx) => {
    await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${user}', true)`);
    return (await tx.query(query, params)).rows;
  });
  // `before` and `after` can throw to imitate a lost request or a lost reply.
  const answer = async (name, work) => {
    try { await before?.(name); } catch { return { data: null, error: { message: "Failed to fetch" }, status: 0 }; }
    let reply;
    try { reply = { data: await work(), error: null, status: 200 }; }
    catch (e) { reply = { data: null, error: { code: e.code === "42883" && e.message.startsWith(`function public.${name}(`) ? "PGRST202" : e.code, message: e.message }, status: 400 }; }
    try { await after?.(name); } catch { return { data: null, error: { message: "Failed to fetch" }, status: 0 }; }
    return reply;
  };
  const value = (v) => (v && typeof v === "object" ? JSON.stringify(v) : v);
  return {
    // Supabase turns a JSON list into a Postgres array where the function wants one
    // (`people`), so this does too.
    rpc: (name, args = {}) => answer(name, async () => (await as(`select public.${name}(${Object.keys(args).map((k, i) => `${k} => $${i + 1}`)}) as r`, Object.entries(args).map(([k, v]) => (k === "people" && Array.isArray(v) ? "{" + v + "}" : v && typeof v === "object" ? JSON.stringify(v) : v))))[0].r),
    from(table) {
      let columns = "", where = [], params = [], tail = "", skip = "", single = false, limit = max, verb = "select", set = "";
      const add = (op) => (c, v) => { params.push(v); where.push(`${c} ${op} $${params.length}`); return q; };
      const q = {
        select: (c) => (columns = c, q), eq: add("="), gt: add(">"), lte: add("<="),
        order: (c) => (tail += (tail ? ", " : " order by ") + c, q), limit: (n) => (limit = Math.min(n, max), q),
        range: (from, to) => (skip = " offset " + from, limit = Math.min(to - from + 1, max), q), maybeSingle: () => (single = true, q),
        insert: (row) => { verb = "insert"; params = Object.values(row).map(value); set = `(${Object.keys(row)}) values (${params.map((_, i) => "$" + (i + 1))})`; return q; },
        update: (row) => { verb = "update"; set = Object.entries(row).map(([k, v]) => { params.push(value(v)); return `${k} = $${params.length}`; }).join(); return q; },
        then: (ok, bad) => answer(verb + " " + table, async () => {
          const rows = await as(verb === "insert" ? `insert into public.${table} ${set}`
            : verb === "update" ? `update public.${table} set ${set} where ${where.join(" and ")} returning ${columns}`
            : `select ${columns} from public.${table} where ${where.join(" and ")}${tail} limit ${limit}${skip}`, params);
          return single ? rows[0] || null : rows;
        }).then(ok, bad),
      };
      return q;
    },
  };
}
