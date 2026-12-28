# CLD-3C: shared film data

Apply over CLD-3D, keeping every other file. Friends who sign in get search, artwork, cast and Discover without their own TMDB key. Your key stays in Supabase and never reaches a browser.

## Install

Do steps 2 to 4 before uploading the app, so nobody meets a half-finished setup.

1. Export a diary backup from Settings → Library.
2. **Database.** In Supabase, open the SQL Editor and run all of `supabase/migrations/202612280005_cld3c.sql` once. It adds three tables and changes nothing you have.
3. **Key.** Go to Edge Functions → Secrets. Add a secret named `TMDB_KEY` and paste your TMDB API key as its value. Never put the key in a file, the SQL Editor or a chat.
4. **Function.** Go to Edge Functions → Deploy a new function → Via Editor. Name it exactly `stubs-film`. Replace the sample code with all of `supabase/functions/stubs-film/index.ts` and choose Deploy function. Then open the function's details and turn **Verify JWT** off. That built-in check doesn't suit the newer project keys. The function checks every sign-in itself, against your database.
5. **App.** Copy the ZIP contents over your Stubs source and publish. Close other Stubs tabs, then reload.
6. **Check.** Run all of `supabase/tests/cld3d_beta_check.sql` again. It now covers the new tables too. Every row should say PASS.

## Try it

1. In a private window, open Stubs without signing in. Discover should ask you to sign in or add a key.
2. Sign in there, without adding a key. Search for a film, and open one from Discover. You should see artwork and cast.
3. In Settings → About, compare the logo with the one at https://www.themoviedb.org/about/logos-attribution. I couldn't open that page from here, so the file comes from a public icon library.

On your own devices Stubs keeps using the key you saved. To use the shared one, clear the TMDB key in Settings → Connections and save.

## What changed

- **Shared lookups.** For someone signed in without a key, the app asks the `stubs-film` function. It accepts only the kinds of lookup Stubs makes, asks TMDB with your key, and leaves out details Stubs never shows.
- **Shared answers.** TMDB's answers are kept for 6 hours to 7 days, so two people opening the same film make one request. Nothing records who asked.
- **Attribution.** TMDB's logo and exact notice are in Settings → About and at the foot of Discover.
- **Six months.** See below.
- The privacy page, welcome page and "no key" messages match the new setup.

## Limits and off switch

Open the `stubs_film_settings` table in the Table Editor. Changes apply at once.

| Setting | Starts at | Meaning |
| --- | --- | --- |
| `enabled` | true | Set to false to stop shared lookups and delete every stored answer |
| `per_minute` | 120 | Lookups each person can make in a minute |
| `per_day` | 3,000 | Lookups each person can make in a day |
| `everyone_per_second` | 20 | New requests to TMDB from everyone together |

The design suggested 60 a minute. I raised it because quick browsing in Discover reached 86. Leave `second` and `used` alone.

Up to 8,000 answers are kept, then the oldest go. Supabase's free plan includes 500,000 function calls and 5 GB of transfer a month, and shared lookups count towards both.

## TMDB's six-month rule

| Where | What was there | Now |
| --- | --- | --- |
| Scores, cast photos, availability, air dates, collections and recommendations in the browser | Reused for hours or days, but some was never deleted | Deleted after five months, when Stubs opens |
| Franchise artwork in the browser | No date, so kept for good | Dated, then deleted after five months. Undated pictures are fetched again |
| Shared answers in Supabase | New | Expire within 7 days, and are deleted as people make lookups |
| Titles in your diary and lists | Kept for good | Looked up again about every four months while Stubs is open |

That last lookup updates seasons and original language, and replaces artwork TMDB has removed. It never changes anything you can type or choose, such as titles, genres, cast, ratings or reviews. It runs quietly, one title every few seconds and up to 400 a day, and stops while you're editing.

What it can't do:

- Stubs can only refresh while it is open, and only when lookups are available. A library left closed for six months catches up afterwards.
- Your diary's own text, such as title, year and cast, stays as your record. Backups and exported files aren't refreshed either.
- If nobody makes a shared lookup, expired answers wait in the table. If you stop using Stubs, set `enabled` to false to clear them.

I read this as a fair way to follow the terms, but it isn't legal advice. The terms allow non-commercial use, and don't say whether friends sharing one key through your server is fine. If you want certainty, ask TMDB before inviting more people.

## Security

- The key exists only in the function's secrets. No reply, error or log contains it, and tests check this.
- Every lookup is checked against your database first. No sign-in, a made-up sign-in or a deleted account is refused before TMDB is contacted.
- App users can't read or change the stored answers, limits or counters, and can't plant a false answer.
- Supabase's Security Advisor may warn that signed-in people can run `stubs_film_ask`, and note that the three `stubs_film_` tables have no policies. Both are intended.
- Someone who is signed in could use up their own allowance, but not another person's.
- Artwork still loads straight from TMDB, which can see a visitor's internet address.

## Tests

- 316 automated tests passed, 22 of them new. The function's real code ran against the real SQL.
- Browser checks passed on desktop and mobile, including signed in without a key, signed out, switched off, and using your own key.
- Pressing about 360 controls while signed in without a key made 154 lookups. The function recognised all of them.

**All of this was simulated:** an imitation Supabase, an imitation TMDB, and Chromium only. The function hasn't run on Supabase itself, and no real TMDB lookup was made. "Try it" above is the live test.

## If something is wrong

- **"Shared film lookups are unavailable right now":** the function, SQL or secret is missing or misnamed, TMDB refused the key, or `enabled` is false. The function's Logs tab says if TMDB refused the key. Stubs tries again after ten minutes, or when you reload.
- **"Your sign-in has ended" while signed in:** check that Verify JWT is off.

## Undo

Set `enabled` to false, or delete the function. Personal keys keep working. To go back fully, publish the 3D files again. The three new tables can stay.

## Sources

- https://supabase.com/docs/guides/functions/quickstart-dashboard
- https://supabase.com/docs/guides/functions/secrets
- https://supabase.com/docs/guides/functions/auth
- https://supabase.com/docs/guides/functions/pricing
- https://developer.themoviedb.org/docs/rate-limiting
- TMDB API Terms of Use, October 20, 2023, as you pasted them
