# CLD-3B: joining and leaving

Apply over CLD-3A, keeping every other file. **One new SQL file.** Installing it deletes nothing.

## Install

1. Export a diary backup from Settings → Library.
2. Copy the ZIP contents over your Stubs source and publish. Generated files are already built. Close other Stubs tabs, then reload.
3. In Supabase, open the SQL Editor. If you haven't run the CLD-3A file yet, run it first. Then run all of `supabase/migrations/202612280004_cld3b.sql` once. It stops without changing anything if your project doesn't allow a function to delete accounts. If that happens, tell me the message and I'll use the fallback in the plan.
4. Recommended: run all of `supabase/tests/cld3b_deletion.sql`. It deletes a made-up account the way the app does, then undoes everything. No error means it passed.

You can publish the app before running the SQL. Only **Delete account** needs it.

## Try it

Use a throwaway account, never your own.

1. Invite a spare email address (see CLD-3A.md). Open Stubs in a private window and choose **Create account** on the welcome screen.
2. Confirm the email, then sign in. The empty account library should open on Home by itself.
3. Log a title or two. Sign in to the same account in another browser and check that they appear.
4. Under Settings → Account, choose **Delete account**. Download the data, enter the password and confirm.
5. In Supabase, check that the account is gone from Authentication → Users and its address from `stubs_invites`.
6. In the other browser, Stubs should stop syncing and explain why. Once it asks you to sign in again, **Remove copy** clears what is left. This can take up to an hour.

## What changed

- **Welcome screen.** A new, empty copy of Stubs offers Create account, Sign in, or Use without an account.
- **After signing in,** an empty device opens the account library by itself. A device that already has a diary asks whether to copy it, open the account library or carry on as it was. Nothing is uploaded without asking.
- **Settings** has an Account tab. Connections now holds the API keys, with GitHub sync under Advanced. GitHub sync works as before.
- **Check database** moved with the account settings. Where CLD-3A.md says Settings → Connections → Advanced, use Settings → Account → Advanced.
- **Fix to the 2B copy.** If another device opened the account before the first copy finished, that copy's preferences were not saved to the account. Now any the account lacks are added, and ones it already has are kept.
- **Privacy** is linked from the welcome screen, the Account tab and About. It says what is stored, where, and that you as the owner can technically read the database.
- **Delete account** permanently removes the account, its library and preferences, and its invitation. It also removes the account library's copy from that browser. This device's own library is kept.

## Security

- The delete function takes no account ID, so a caller can only delete themselves. It also refuses unless the password was entered in the last five minutes.
- If the connection drops, Stubs checks whether the account still exists before removing anything from the browser.

## Limitations

- Deletion can't be undone, and Supabase's free plan has no backups. The download is the only way back.
- Other devices keep their copy until someone removes it there. Supabase may keep technical logs for a time.
- Deleting an account also removes its invitation. Add the address again if the person wants to come back.
- Friends still need their own TMDB key for title search and artwork. 3C covers that.
- Real emails, the live hook and deletion on your project still need your own test.
