# Stubs — AUD-1 / AUD-2

Apply these files as an overlay to the source from `stubs-main(3).zip`. This is not a full repository. Do not delete, replace or upload a diary JSON, edit credentials, or clear browser storage to install this update.

## AUD-1 — data integrity
- Full-content comparison for sync; a per-destination last-successful-sync snapshot enables independent field changes to merge and stops conflicting edits or edit/delete conflicts.
- Confirmation before merging an existing local library into a new GitHub sync destination.
- Preserve distinct dated viewings when importing native Stubs backups; existing IDs are not overwritten by additive imports.
- Local snapshots offer separate Add missing and Restore actions. Restore previews removals, requires typed confirmation, backs up the current diary first and records changes and deletions as new revisions.
- Distinguish a liked viewing from a title with liked viewings, and identify the viewing date for individual actions.

## AUD-2 — library UX
- Consistent card vocabulary, artwork, personal ratings, score badges, location metadata and quick actions.
- Watched supports grid, poster and list layouts with persistent view preferences and page size.
- Common filters and searchable actor/director pickers across applicable library views; title summaries use latest TV status and aggregated credits/tags.
- Better list-detail sort/view controls, franchise mobile filters and score loading.
- Streaming provider information is shared across linked records.

## Installation and verification
1. Export a current diary backup on each device with unsynced changes.
2. Copy the ZIP contents into the root of your existing Stubs checkout, allowing the included files to be replaced. Keep all other files, including any diary data.
3. Review the Git diff, commit and publish the app normally. Reload all open Stubs tabs/PWAs after deployment.
4. Check Diary/Watched/Watchlist in all available layouts, actor search, filters, list details, and the new backup actions. Test a restore with disposable data first.
5. Sync successfully once on each device to establish its baseline; then check that independent edits to a test record sync correctly.

Checks: all 184 automated tests passed; offline asset build and consistency check passed. Chromium smoke checks at 1440 px and 390 px with synthetic data passed, including navigation, filters, layouts and typed snapshot restore.

Limitations: GitHub and TMDB were not tested against live accounts. Until a device establishes its first baseline after this upgrade, initial sync retains the existing revision-based merge rules except that conflicting equal-revision records stop sync. If the baseline cannot be stored, a sync status warning is shown. Conflicts pause sync rather than providing a full conflict-resolution editor; export both devices' diaries before resolving. Native files are still browser-local until GitHub sync is configured; independent user accounts, server-side authentication and cloud data storage without GitHub are future work. Some preferences remain device-local.
