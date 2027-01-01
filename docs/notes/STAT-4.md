# STAT-4: friends' Stats and Challenges tabs

Goes on top of BADGE-2. Needs one SQL file. Nobody's stats are shared until they choose it.

## What's new
- **A Stats tab on a friend's profile.** Hours of film, films, shows finished, episodes, longest streak, busiest month, viewings by year, most watched actors and directors, decades and countries. Choose all time or one year.
- **A Stats choice in "Who can see what".** Only me, Friends, or Everyone on Stubs. It starts as Only me. Your profile offers once to share it, after the offer about badges.
- **A Challenges tab on a friend's profile.** The challenges you are both in, any invitation from them, and finished ones. "New challenge with..." makes one and invites them in one go.
- **Preview as a friend** now shows your Stats tab too.
- The Challenges tab on the main Friends page is still there, for challenges with several people.

## Fixed
- BADGE-2: with a first shared day set, TV episodes never counted towards the badges friends see. Episodes dated from that day now count.

## Install
1. Run `202612280017_badge2.sql` first if you haven't. Then, in the Supabase SQL editor, paste all of `202612280018_stat4.sql` and run it once.
2. If BADGE-1 and BADGE-2 aren't installed yet, upload them first, in that order.
3. Unzip `stubs-stat-4.zip` and upload everything in it over the same folders.
4. Wait for GitHub Pages to finish, then close and reopen Stubs.

The Challenges tab works without the SQL. The Stats tab needs it.

## Check it
1. Profile, "Who can see what", set Stats to Friends.
2. Press the three dots on your profile, then "Preview as a friend". "Your Stats tab" should be at the bottom. Under "Anyone else on Stubs" it should not.
3. Open a friend who shares their stats, and press Stats. Try a single year.
4. On a friend, press Challenges, make one, and check they get the invitation.

## Good to know
- Friends get totals, months and the names of actors, directors and countries. Never a title or an exact date. Stats and activity are separate choices.
- Viewings hidden from friends never count, and neither does anything before your first shared day. Your own Stats can show higher numbers.
- Hours cover films only. Episode lengths are kept on each device, so a friend's TV shows as a number of episodes.
- A whole season counts its episodes only if Stubs saved how many it has. A single year counts only episodes with a date.
- A challenge with a friend counts once they join. A challenge needs a friend, so people who aren't friends have no Challenges tab.
