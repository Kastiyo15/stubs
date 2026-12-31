# FIX-10: Login passwords stay out of the key boxes

Install this on top of DET-1. The order is PRO-1, PRO-2, FIX-9, DET-1, FIX-10. It has no SQL and no new setting.

## What went wrong
The boxes for the TMDB key, OMDb key and GitHub token in Settings, Connections were built as password boxes. If someone had saved their Stubs login in Chrome, Chrome filled that password into the TMDB box. Pressing Save kept it as the TMDB key, and Stubs then sent it to TMDB with film lookups. The filled box also stayed hidden in the page after leaving Settings.

This may be behind the password prompt your friend saw, but that hasn't been confirmed.

## What's new
- **The three key boxes are no longer password boxes.** They still show dots. The boxes for your account password haven't changed, so Chrome can still save and fill your login there.
- **Settings is cleared from the page when you leave it**, so no login or key box stays hidden behind another page.
- **Only a real TMDB key can be saved.** Anything else gets a message, and nothing is saved.
- **A wrong TMDB key that is already saved is removed** the next time Stubs opens that library on that device. Real keys are kept. Film lookups then use your account again if you're signed in.

## Setup
1. Unzip `stubs-fix-10.zip` over your copy of the app, keeping the folders, and upload it to GitHub as usual.
2. Wait for GitHub Pages to finish, open Stubs, wait a few seconds, then close and open it again.
3. If dots you didn't enter were in your TMDB box before this update, and you had pressed Save, change your Stubs password.

## Tests
- 541 automated tests pass, 0 fail. Three are new.
- In Chrome with a saved login and made-up accounts: the TMDB box was filled before this change and stays empty now, and no hidden boxes are left when accepting a friend request.
- At computer and phone width: a password is refused, a real key is saved and still there after leaving Settings, and an old saved password is removed.
- Not tested on a real phone, in Safari or Firefox, or on your live site.

## Check
1. Sign in with a login saved in Chrome and open Settings, Connections. The TMDB box should be empty, or hold only your own key.
2. Type any word in the TMDB box and press Save. It should be refused.
3. Look up a film to check that search still works.

## Limits
- OMDb keys and GitHub tokens aren't checked for their format. Chrome no longer fills those boxes either.
