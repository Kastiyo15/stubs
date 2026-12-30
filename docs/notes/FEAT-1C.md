# FEAT-1C: goals

Install after 1A and 1B: upload the contents of `stubs-feat-1c.zip` over your Stubs files, keeping the folders. Reopen the app twice so the new version loads.

There is no SQL, no function change and no new setting to fill in.

## What's new
- **Stats → Goals**, with a "+ New goal" button. You can count films, finished shows, episodes, hours, or finishing a franchise.
- Goals run for this or next year, this or next month, or start again every year or month. They can be limited to one genre. Rewatches can count for films and episodes.
- Each card shows the total, a progress bar and how you're doing: ahead, on track, behind, reached, or when it starts. The gold line is where an even pace would have you today.
- **Home** shows up to three current goals. Turn the section off or move it in Customise Home.
- Goals follow your account to your other devices. Friends never see them. Goals with friends stay under Friends → Challenges.

## What counts
- A film counts once in the period, even if you'd seen it before, unless rewatches count.
- A show counts when it's marked Completed, by the date on its entry.
- An episode counts when it has a date (from 1A). Episodes ticked before 1A have no dates, so they don't count until you add them.
- Hours add up every film viewing and dated episode. A viewing with no saved length is left out, and the card says how many.

## Tests
417 of 417 automated tests pass, 7 of them new. I also used the page in Chrome at desktop (1280 px) and phone (390 px) width with a made-up library: Home, adding, changing and deleting a goal, past goals, and an empty library. No page errors.

These are simulated tests. Your real library, account sync between two real devices, a real phone and Safari have not been tested.

## Check it live
1. Stats → Goals → New goal: 100 films, next year. It should say when it starts.
2. Set one for this year and compare the number with your diary.
3. Open Stubs on a second device, wait for it to sync, and check the goals are there.
4. Change and delete a goal.

## Limits
- Hours from episodes need the show's episode list on that device. Open the show once to load it, or two devices can show different totals.
- If you change the same goal on two devices before either syncs, one of the changes wins.
- A goal can't cover custom dates. Use a challenge for that.
