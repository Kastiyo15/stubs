# FEAT-1A: episodes for everyone, with dates

Apply over SOC-3A, keeping every other file. Friends who sign in can now track episodes without an OMDb key, and each episode you tick remembers when you watched it. There is no SQL.

## Install

Do step 2 before uploading the app. Until it is done, anyone without their own TMDB key sees "The film lookup service needs updating" when they open Episodes.

1. Export a diary backup from Settings → Library.
2. **Function.** In Supabase, go to Edge Functions → `stubs-film` → Code. Replace everything with all of `supabase/functions/stubs-film/index.ts` and deploy. Check that **Verify JWT** is still off. The key and settings stay as they are.
3. **App.** Copy the ZIP contents over your Stubs source and publish. Close other Stubs tabs, then reload.

## Try it

1. Open a show you're watching and choose Episodes. Tick an episode. "Watched on" should show today.
2. Change that date, then add a second one under "Watched again".
3. Tap a season heading. Stubs asks whether you watched the rest today or earlier. Choose "Earlier, no dates" for something you saw long ago.
4. Choose History to see that show's episodes by date.
5. In a private window, sign in with an account that has no API keys. Episodes should load for a show found through search.
6. On a second device, check that the dates have synced.

## What changed

- **Episode lists** come from TMDB, using your own key or the shared lookups. Names, air dates and lengths are included.
- **With an OMDb key** nothing you have moves. OMDb's list and IMDb ratings are still used, because your progress follows its numbering. TMDB only adds episode lengths.
- **Dates** are saved when you tick an episode, use the ✓ button on Home, or mark a season as watched today. Each episode can hold up to 20 dates. Undo removes the date too.
- **Existing ticks** stay as they are, with no date. You can add dates by hand.
- **Marking a season unwatched** warns you first if it would remove saved dates.
- **Refreshing** loads only the newest season and any that changed, so it uses few lookups.
- Dates are part of each show's entry, so sync, backups and account copies include them. Dates added on two devices are combined.

## Tests

- All 404 automated tests pass, 8 of them new. They use imitation TMDB, OMDb and sign-in services.
- The episode screen was checked in Chrome at desktop and phone sizes, with made-up shows.
- Not tested: the live function, real TMDB answers, a real phone, or Safari.

## Limits and privacy

- Friends can't see episode dates. Only the listed title details leave a library, and dates aren't among them.
- Devices still running the older version keep the dates but don't show them. If one of them marks an episode unwatched, its date is hidden, not deleted.
- TMDB and IMDb sometimes number seasons differently. A show tracked with an OMDb key can look different on a device without one.
- Statistics don't use the dates yet. That is batch 2A.
