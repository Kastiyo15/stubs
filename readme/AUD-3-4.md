# Stubs — AUD-3 / AUD-4

This is a changes-only update for the Stubs source after AUD-1 and AUD-2. Overlay these files on that version; keep all other code, app assets, and diary data. No migration or reimport is needed.

## AUD-3 — Navigation and onboarding
- Four main mobile destinations (Home, Diary, Watchlist, Discover) and a full-size More button. Watched, Lists, Stats and Settings open from an anchored menu. The current secondary destination appears on More. Desktop retains its full sidebar and ordering.
- Static-host-safe hash navigation for all eight pages, plus private smart/custom/franchise list details (e.g. \`#/lists/custom/<id>\`). Reloads, browser Back/Forward and direct links resolve without server rewrites. Links are not public sharing: a private list must already exist on the device. Open panels and unsaved Settings are protected from accidental navigation.
- Empty libraries open on Home unless a specific page is requested. A welcome state has manual logging, history import and optional metadata/sync setup. No GitHub account is needed for local use.
- Settings categories: General, Connections, Library, Integrations, About. Streaming preferences are under General; GitHub and API credentials are under Connections; import/export, backups, drafts and maintenance are under Library. Switching categories preserves unsubmitted fields; saved values remain compatible.

## AUD-4 — Data architecture
- Shared title identity / domain read model: individual viewing IDs and dated log history, undated watched records, title-level watchlist/favourite membership, and latest TV progress are distinct.
- Explicit field ownership for metadata, title state, viewing data, progress, revision and unknown legacy fields. TV progress writes affect only progress fields; revision checks reject stale writes. Favourite edits affect only title-state fields and the revision.
- Current TV progress comes from the latest viewing, not the highest rating. Historical TV progress, reviews and ratings remain with their own logs.
- User preference adapter covers existing layouts, sorts, motion, sizes, streaming and discovery preferences, followed franchises and watch ordering. Configuration separates connection/API credentials from user region/startup choices; a whitelist-based portable preference read model excludes credential keys, the diary, drafts, caches and session filters.
- Existing localStorage keys and GitHub version-3 diary JSON are unchanged. The new domain layer is an in-memory read/write boundary; it is not a new on-disk format, separate database, account system or cloud migration. The preference profile is groundwork for a future backend, not automatic cross-device preference syncing.

## Installation
1. Export your diary on any device with unsynced changes.
2. Ensure AUD-1/2 is installed; extract this changes-only ZIP over your Stubs repository. Keep your diary.json and all unrelated files intact.
3. Commit and publish as normal. Refresh all open Stubs tabs / installed PWAs. No account, API key or data changes are required to install.
4. Verify saved libraries, a bookmarked page and private list, Settings categories, mobile More menu, and TV progress on a disposable record.

## Checks
- 192 automated tests; production/offline build and asset check.
- Chromium navigation at 1440 px and 390 px with synthetic viewing and list data; private-list reload and Back/Forward; Settings category organization, unsaved field retention and stale progress revision rejection.
- Fresh 390 px onboarding, connection setup and import chooser.
- No live GitHub, TMDB or OMDb account calls; real-device iOS Safari/PWA checks remain recommended. Existing third-party sync setup is unchanged.

