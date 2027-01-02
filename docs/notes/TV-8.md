# TV-8: simpler episode logging

Goes on top of Max's 2 January 2027 upload (TV-1 to TV-7, which already has TIDY-1 and NAV-1). There is no SQL to run.

## What's new
- **One button on Home.** "Mark S1 E9 watched" saves the episode for today, then opens a small panel to rate or review it. Close it any way you like and what you added is kept. Undo takes the episode back off. Change lets you pick another episode or day.
- **The last episode.** The same panel shows what the show becomes: Completed for a show that has ended, or Caught up. You can pick another status there.
- **Editing an episode** uses the same panel. If you have unsaved changes, closing asks first.
- **Clicking the background closes every centre popup.** If you typed something into a form that isn't saved, it asks first.
- **Diary groups a show's episodes by day**, with each rating. Press the card to see that day's episodes, then press one to edit it. In Filters, "Every episode on its own" shows them one by one.
- **Log a title:** seasons and the episode sit together under Status. Episode names load by themselves, the rating uses stars, and "optional" is gone. A show's release year is in More details.

## Also changed
- Home's "logs this month" and Recently logged now include episodes, so they match the Diary.
- "Check episodes" is gone from Home, because Home checks by itself. Caught up shows only when there is something in it.
- Pressing the star rating an episode already has clears it.
- The main script is back under its size limit. Stats > Overview, Year in review, someone's shared stats and the Privacy text now load just after the app opens.

## Install
1. Upload everything in `stubs-tv-8.zip` over the same folders.
2. Wait for GitHub Pages to finish, then close and reopen Stubs.

## Quick check
1. On Home, press the button on a show, rate the episode, then tap the background. The next episode should show.
2. Press it again, then press Undo.
3. Open the Diary and press a card with more than one episode, then press an episode.
4. Press + and choose TV show.
