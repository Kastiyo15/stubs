# SOC-1A: profiles and privacy

Apply over CLD-3C, keeping every other file. **One new SQL file.** Nobody else can open a profile yet: that starts with friends in 1B. This batch lets you set yours up and check what would be shared.

## Install

1. Export a diary backup from Settings → Library.
2. In Supabase, open the SQL Editor and run all of `supabase/migrations/202612280006_soc1a.sql` once. It adds columns to an unused table and changes no diary entries.
3. Run all of `supabase/tests/cld3d_beta_check.sql`. This version has 12 rows, and every one should say PASS. If one says FAIL, don't upload the app and send me the row.
4. Copy the ZIP contents over your Stubs source and publish. Generated files are already built. Close other Stubs tabs, then reload.

The `stubs-film` function hasn't changed, so don't deploy it again.

## Try it

1. Open **Profile** (under More on a phone). Sign in and open your account library if asked.
2. Create your profile. Check that the number of ratings and reviews it mentions looks right.
3. Choose a few favourites, then open **View as a friend**. Compare it with **Anyone else on Stubs**.
4. Edit a diary entry and turn on **Private viewing**. Once it has synced, it should be gone from View as a friend.
5. Change a setting on one device, then open Profile on another. The change should be there.

## What changed

- **Profile page** with name, username, bio, photo, and up to four favourite films and four shows.
- **Who can see what.** Favourites, activity, reviews, the watchlist and each list have their own setting: Only me, Friends or Everyone on Stubs.
- **Which viewings.** Share all of them, or only those dated from a day you choose. Undated ones then stay private.
- **Private viewing** is a new button when editing an entry. It overrides every setting.
- **View as** asks the database for your profile the way another person will, so it isn't a mock-up.
- **Remove profile** deletes the profile and its choices, and leaves your library alone.
- The privacy page, account deletion and account download now cover profiles.

## Privacy and security

- The rules that limit people to their own rows are unchanged. Everything that can be shared goes through one database function, which copies out named details only. Notes, reflections, tags, detailed scores and email addresses are never included.
- Reviews are only shown to people who can also see your activity.
- Settings that are missing or not recognised count as Only me.
- Two devices that disagree about a private viewing keep it private.
- Photos are redrawn on the device as a small square, which removes location data. Links to pictures are refused.
- Supabase's Security Advisor may warn that signed-in people can run `stubs_save_profile`, `stubs_delete_profile` and `stubs_preview_profile`. That is intended. None of them accepts an account ID.

## Limitations

- Profiles need an account library and a connection.
- "Private viewing" takes effect once that entry has synced.
- If the same title was logged twice, mark each viewing you want hidden.
- A favourite needs a TMDB link. It disappears from your profile if every viewing of it is private.
- A shared list shows all its titles, even ones with a private viewing.
- "View as" shows the latest 30 viewings, the first 60 watchlist titles and the first 12 titles of each list.
- Season ratings and season reviews aren't shared.
- Changing or removing a username frees it for someone else.

## Tests

- 333 automated tests passed, 17 of them new. They cover every setting for a friend and for other people, private details, damaged data, invalid values and access from another account.
- Browser checks passed on desktop and phone sizes, from signing in to removing the profile, including a lost connection.

**All of this was simulated,** with the real SQL on a local PostgreSQL engine, an imitation sign-in server and Chromium only. Nothing was run on your Supabase project, and Safari wasn't tested.

## Undo

Publish the CLD-3C files again. The new columns can stay, and your diary isn't affected. Private marks stay on their entries.
