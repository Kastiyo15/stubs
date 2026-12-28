# CLD-3D: friends beta check

Apply over CLD-3B, keeping every other file. **No new migration.** The one new SQL file is a check that undoes itself.

## Install

1. Export a diary backup from Settings → Library.
2. Copy the ZIP contents over your Stubs source and publish. Generated files are already built. Close other Stubs tabs, then reload.
3. With the 3A and 3B SQL files already run, open the SQL Editor and run all of `supabase/tests/cld3d_beta_check.sql`. Supabase may warn that it deletes things: it only touches two made-up accounts and undoes everything. Every row of the result should say PASS. If one says FAIL, don't invite anyone yet and send me the row.
4. Work through the live beta checklist.

## What changed

- **Content security policy.** The page now tells the browser which sites it may load code, styles, pictures and data from. Injected code can't run.
- **Report a problem,** under Settings → About. It makes a short text to copy, with the version, sizes, sync state and recent errors. It leaves out titles, reviews, email addresses, keys and account IDs, and sends nothing by itself.
- **Faster pages.** With 4,000 entries on a slowed-down phone screen, Lists went from about 13 seconds to 3, and Home from 2.8 to 1.3.
- **Full storage.** If the browser runs out of room, Stubs now clears looked-up details, such as scores and cast photos, and saves your diary. Before, the save failed.

## Speed and storage

Measured with made-up libraries, using full details, artwork paths and a review on some titles.

| What | Measured | Free limit |
| --- | --- | --- |
| Cloud space for 1,000 entries | about 1.6 MB | 500 MB, of which a new project uses 40 to 60 MB |
| Opening 1,000 entries on a new device | about 2 MB downloaded | 5 GB a month |
| Checking for changes, once a minute while open | under 1 KB | same 5 GB |
| First visit to the app | about 1.9 MB | 100 GB a month on GitHub Pages |
| Opening 4,000 entries, slowed-down phone screen | about 2 seconds | |
| Entries one browser can hold | about 5,500 | |

Ten friends with 2,000 entries each would use about 32 MB of the database. Even with Stubs open for hours every day on two devices, I estimate they would use around a tenth of the monthly transfer.

**The browser limit is the one to know.** An account can hold 20,000 entries, but a browser stores about 5 million characters for the whole site. That is roughly 5,500 entries, shared by this device's own library, its copy of the account library and your other apps on `kastiyo15.github.io`. When it is full, Stubs says so and keeps what is already saved.

## Security review

Checked: database rules and functions, sign-in and deletion, where keys and sessions are kept, how text from TMDB, imports and the cloud is shown, and known problems in the packages (none reported by `npm audit`).

In a test, every text field and every TMDB answer was filled with hostile code and about 390 controls were pressed on desktop and mobile. None of it ran.

Known limits:

- **Apps on the same address share storage.** Anything else published on `kastiyo15.github.io` could read Stubs sign-ins and API keys in the same browser. Only publish code you trust there. A separate address for Stubs would fix this, but would also end the MySpace link.
- The policy allows any `*.supabase.co` project, because Settings lets people use their own. It also allows inline styles, which cards need for artwork.
- GitHub Pages can't send the setting that stops other sites showing Stubs inside a frame.
- Supabase's free plan has no backups and pauses a project after about a week of little activity.

## Not proved yet

All results are from an imitation Supabase and Chromium. The live checklist covers your real project. Please try Safari or Firefox once too, because I couldn't.

## Undo

If the policy ever blocks something it shouldn't, remove the `Content-Security-Policy` tag near the top of `index.html`, run `npm run build` and publish.

## Sources

- https://supabase.com/docs/guides/platform/manage-your-usage/egress
- https://supabase.com/docs/guides/platform/database-size
- https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
