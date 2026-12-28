# CLD-2A: safe foundations for cloud sync

Prepares accounts and the database for synchronised diaries. **Nothing is uploaded or synced to Supabase yet.** The device's own library, its storage keys, backups and GitHub sync are unchanged. Apply over the CLD-1 source; keep every other file.

## Install

1. Export a diary backup from Settings → Library on each device.
2. Copy the ZIP contents over your Stubs source and publish as usual. Generated files are already built. Close other Stubs tabs, then reload.
3. On your Supabase project, open the SQL Editor. If you have not run CLD-1 yet, first run all of `supabase/migrations/202612280001_cld1.sql`.
4. Run all of `supabase/migrations/202612280002_cld2a.sql` once. It stops without changing anything if a diary table already contains rows; don't delete those rows to get past it.
5. Recommended: run all of `supabase/tests/cld2a_isolation.sql`. It uses two made-up accounts and rolls back. No error means it passed. (`cld1_isolation.sql` fits only the CLD-1 layout.)
6. In Stubs, sign in under Settings → Connections, open Advanced and choose **Check database**.

You can publish the app before running the SQL. Only Check database needs it.

### Optional: build in your project so nobody types it

Put the Project URL and **publishable** key in `js/config/cloud-project.js`, then run `npm ci && npm run build` and publish. Both values are public. Never use a secret key, service_role key or database password. A project already saved on a device keeps priority there.

## What changed

- **Libraries per account.** Signing in leaves the device library open. *Open account library* switches to a separate diary with its own backups, drafts, filters, preferences, API keys and MySpace widget consent. Switching reloads every open Stubs tab. Account libraries never use the device's GitHub repo.
- **Offline accounts.** An expired token with no connection no longer looks like signing out, and signing out works offline.
- **Storage contract.** `js/services/storage-providers.js` defines what sync needs from a storage service. GitHub now uses it. A Supabase provider is written and tested, but not connected.
- **Database.** Entries and lists are saved whole. The server assigns edit order and times; stale edits are refused, repeated uploads are harmless, and deletions are recorded. Clients cannot hard-delete diary rows or change the order counter. `stubs_titles`, `stubs_tv_progress`, `stubs_list_items` and `stubs_tombstones` are kept but unused.

## Limitations

- Account libraries stay in one browser and start empty. Moving a library into an account is CLD-2B; automatic sync is CLD-2C. Don't use an account library as the only copy of anything yet.
- Signing out closes the account library but leaves its copy in that browser's storage, unencrypted. Someone with access to the browser's developer tools could read it. Signing out offline removes the sign-in from the device but cannot tell Supabase.
- Password reset still has no screen (CLD-2D).
- All Stubs libraries in one browser share its storage allowance.
- Apps on the same web address can read each other's browser storage, so host only apps you trust there.
- `npm test` now needs `npm ci` first, because the database tests use PGlite, a development-only Postgres engine. It is not part of the app.
