# CLD-1 — private cloud backend foundation

This release adds optional Supabase project configuration, email/password account creation and sign-in, a resumable device session, sign-out, and a read-only authenticated database check. It intentionally does **not** upload, download, merge or switch any local diary data. The existing local library, imports, backups, GitHub data repository and MySpace integration are unchanged. GitHub remains the only diary sync provider until CLD-2. Separate browser profiles are still required for separate libraries on a shared device.

## Set up your Supabase project

1. Create your own Supabase project at https://supabase.com/dashboard. Keep its database password and admin/secret keys private.
2. Open the SQL Editor. Copy the entire contents of `supabase/migrations/202612280001_cld1.sql` into a new query and run it once. It creates eight private tables and four ownership policies on each. It fails atomically if the tables already exist; don't delete existing tables to rerun it.
3. Optional but recommended before any real accounts: run `supabase/tests/cld1_isolation.sql` in the SQL Editor. It creates two synthetic users inside a transaction, verifies they cannot access each other's rows, checks ownership changes, anonymous access, composite foreign keys and account deletion, then rolls back. If a test fails, stop and investigate before allowing access. Use a new project without custom auth triggers.
4. In Authentication → URL Configuration, set Site URL to your actual deployed Stubs URL (e.g. `https://kastiyo15.github.io/stubs/`). Add that exact URL to Redirect URLs; add the exact `index.html` URL too if you open Stubs through it. Don't use a broad wildcard. Keep Email authentication and email confirmation enabled. For a friends beta, configure a supported custom SMTP service before inviting friends; Supabase's built-in email delivery is restricted and rate limited.
5. Copy your **Project URL** and **publishable key** from the project's Connect/API Keys settings. The legacy anon key is supported, but never paste a service_role or sb_secret key into browser code or settings.
6. Apply this changes-only ZIP to the Stubs source from the AUD-3 mobile More fix, preserving the included folder structure. Publish the updated static files as usual; GitHub Pages can continue hosting the app independently of diary storage.
7. Open the hosted app. In **Settings → Connections → Cloud account · preview**, enter the project URL and publishable key and choose **Connect project**. Create an account, confirm your email using the link in the same browser where possible (PKCE), and sign in. If email confirmation opens a different browser, return to the original app and sign in normally once the address is confirmed. Use **Check database** to verify the account and schema. This only reads the current user's ID column from each table; it does not seed any user data or verify isolation by itself.
8. In a separate browser profile, repeat with a second test account. Verify sign-in/sign-out and the database check. The SQL isolation test is the actual backend authorization check.

For a later shared deployment, put the public URL and publishable key in `js/config/cloud-project.js` and run `npm ci && npm run build` before publishing. Device-specific configuration overrides these defaults. This is optional; no real project details are included, and the browser will not contact Supabase until a project is configured. Never embed admin credentials. Browser sessions are persisted by the official Supabase SDK on the device, not included in the portable preference profile or diary backup. Sign-out affects only this device's authentication; it does not erase the diary.

## Architecture

- `stubs_profiles`: private account profile, optional display name.
- `stubs_titles`: account-scoped title metadata and personal title state, including unlinked titles.
- `stubs_records`: distinct viewing and watchlist records; undated viewings are allowed and repeated viewings preserve distinct IDs.
- `stubs_tv_progress`: progress and rating data associated with individual records.
- `stubs_lists` and `stubs_list_items`: manual/smart list definitions and ordered title references.
- `stubs_preferences`: portable preference payload only (the existing allowlist is the future source).
- `stubs_tombstones`: deletion markers for eventual sync.

Rows are owned by the authenticated account ID; composite foreign keys include that ID so rows cannot reference another account's titles, lists or records. Explicit per-command RLS policies allow authenticated users only their own records and no anonymous access. Deleting an auth account cascades its private rows. The app does not provide self-service deletion yet. No public profiles/friendships are exposed. The schema is the initial foundation; migration mapping, revisions/conflict protocol and server-managed timestamps will be addressed and tested in CLD-2 before uploading real records.

Cloud auth is independent of the GitHub snapshot provider and the local diary. The pinned, bundled Supabase SDK is generated locally and included in the offline shell; no third-party CDN is necessary. Local-file mode remains offline-only. A configured project is fixed until sign-out and removal, and a cross-tab project change requires reload. Only managed HTTPS .supabase.co project URLs are supported in this first batch.

## Validation and next steps

- `npm test` — existing regressions and cloud configuration/preferences tests.
- `npm run build` and `npm run check` — bundled browser SDK, offline manifest and file:// fallback.
- `supabase/tests/cld1_isolation.sql` — test RLS using the real PostgreSQL policy engine, synthetic auth claims and a rollback.
- Test the actual live project with two accounts before proceeding. The local test harness uses a PostgreSQL test runtime and mock authentication, not a provisioned Supabase instance.

CLD-2: explicit local-to-account migration, validated per-user storage, offline queue, reconciliation and account recovery. CLD-3: friends beta and cross-device verification. Do not switch off GitHub diary sync or delete any backups until those steps are complete.

Official references:
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/getting-started/api-keys
- https://supabase.com/docs/guides/auth/passwords
- https://supabase.com/docs/guides/auth/redirect-urls
