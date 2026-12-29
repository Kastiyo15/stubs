# FEAT-1D: Up next and quick logging

Install after 1A, 1B and 1C: upload the contents of `stubs-feat-1d.zip` over your Stubs files, keeping the folders. Reopen the app twice so the new version loads.

There is no SQL, no function change and no new setting to fill in.

## What's new
- **Up next** sits above your watchlist, in the order you choose, with the number of titles and total film time. Add titles with "Choose titles" / "Change order", or from a title's ⋯ menu.
- **Priority**: High, Normal or Low for any watchlist title, from the ⋯ menu or the edit form. You can sort and filter the watchlist by it.
- **Quick log**: "Log it" and "Log title" on the watchlist now open a small window with the day, an optional rating, where you watched it, a streaming service, and who with. "Full form" carries over what you've filled in.
- Logging a title takes it off Up next and the watchlist. Undo puts it back in the same place.
- **Where and with whom** can also be added or changed in the full form, and shows on the title's page.
- Shows ask "Just started" or "Finished it".

## Privacy
Friends never see where, with whom, your priorities or Up next. They sync to your own account and are included in your exports and backups.

## Tests
424 of 424 automated tests pass, 7 of them new. I also used it in Chrome at desktop (1280 px) and phone (390 px) width with a made-up library: ordering, priorities, sorting, quick log, undo, a future date being refused, the full form, and editing. No page errors.

These are simulated tests. Your real library, account sync between two real devices, a real phone and Safari have not been tested.

## Check it live
1. On the watchlist, choose "Choose titles", add three and change their order.
2. Log the first one with a rating, a place and a name. Check it left Up next and is in your Diary.
3. Use Undo and check it came back first.
4. Set a title to High from its ⋯ menu and sort by "Highest priority".
5. Open Stubs on a second device and check the order arrived.

## Limits
- Titles in Up next are left out of the list below it, unless you search or filter.
- If two devices change the order or a priority before syncing, the account's version is kept without asking.
- "Log" on a title's own page still opens the full form.
- Statistics about places, services and people are not included. They would fit with batch 2A.
