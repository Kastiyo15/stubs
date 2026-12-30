# CLD-3A: email, invitations and account limits

Apply over CLD-2D, keeping every other file. **One new SQL file.** No library is changed.

## Install

1. Export a diary backup from Settings → Library.
2. Copy the ZIP contents over your Stubs source and publish. Generated files are already built. Close other Stubs tabs, then reload.
3. In Supabase, open the SQL Editor and run all of `supabase/migrations/202612280003_cld3a.sql` once.
4. Recommended: run all of `supabase/tests/cld3a_isolation.sql`. It uses made-up accounts and undoes everything. No error means it passed. It replaces the CLD-2A test, which no longer fits.
5. In Stubs, open Settings → Connections → Advanced and choose **Check database**. It should show how much of your account's space is used.

The app and the SQL can go live in either order.

## Turn on invitations

1. In Supabase, open Table Editor → `stubs_invites` and insert a row for each friend: their email address, and a note if you like. Capital letters and stray spaces are tidied for you.
2. Open Authentication → Hooks. Add a **Before User Created** hook, choose the **Postgres** type, schema `public` and function `stubs_check_invite`, then save it switched on.
3. Leave "Allow new users to sign up" switched on. The hook decides who gets through.

Until step 2 is done, anyone can still register. Accounts that already exist, including yours, are never checked. Deleting a row stops a future sign-up but doesn't remove an account.

## Set up email

Pick one route. Enter the details under Authentication → Emails → SMTP Settings. Type passwords and keys only into Supabase, never into Stubs, GitHub or a chat.

### Route A: Gmail, to start with a few friends (free)

1. Create a **new Google account just for Stubs**. Don't use your own: an app password gives access to the whole mailbox, and friends see the sender's address.
2. Turn on 2-Step Verification for it, then create an app password at https://myaccount.google.com/apppasswords.
3. In Supabase, enter:
   - Sender email and username: the new Gmail address
   - Sender name: `Stubs`
   - Host: `smtp.gmail.com`, port: `465`
   - Password: the 16-character app password, without spaces

Google allows 500 emails a day, but says app passwords "aren't recommended". They stop working if the Google password changes. Supabase's own guide for this route is based on a business Google account and calls the set-up trial and error, so test it before inviting anyone.

### Route B: your own domain with Resend (more reliable)

1. Buy a domain from any registrar. Your Stubs address can stay on GitHub Pages.
2. Create a Resend account, add the domain and copy the DNS records it shows to your registrar. Wait until Resend marks the domain as verified. Keep click and open tracking off, because it breaks sign-up links.
3. Create an API key that can only send.
4. In Supabase, enter:
   - Sender email: an address on your domain, such as `hello@yourdomain`
   - Sender name: `Stubs`
   - Host: `smtp.resend.com`, port: `465`
   - Username: `resend`
   - Password: the API key

The free plan sends up to 100 emails a day and 3,000 a month. You can start with Route A and switch later by changing these settings.

### After either route

1. Under Authentication → Emails, open **Confirm sign up**. Paste in `supabase/email/confirm-sign-up.html` and use the subject `Confirm your email for Stubs`.
2. Do the same for **Reset password** with `supabase/email/reset-password.html` and the subject `Choose a new Stubs password`.
3. Under Authentication → URL Configuration, check that the Site URL and Redirect URLs both contain `https://kastiyo15.github.io/stubs/`, including the final `/`.
4. In the Email provider settings, set the minimum password length to 8.

Supabase starts at 30 emails an hour once your own sender is set. You can change that under Authentication → Rate Limits.

## Try it

1. Without adding it to the list, try to create an account with a spare email address. Stubs should say the address isn't on the invitation list, and no email should arrive.
2. Add that address to `stubs_invites` and try again. The email should arrive. Check spam too.
3. Open the link, then sign in. The new account should be empty and separate from yours.
4. Use **Forgot password?** for the same account.

## How limits work

- Each account can hold 20,000 entries, 2,000 lists and 50 MB.
- At a limit, new entries stay on the device and Stubs explains why they aren't syncing. Deleting or shortening something always works. Nothing is ever removed for you.
- Copying a library that wouldn't fit is stopped before it starts.
- Accounts can no longer write to the five database tables Stubs doesn't use. No rows were deleted from them.

## Limitations and security

- Real email delivery and the live hook can only be proved on your project.
- Some mail services open links to scan them, which can use up a one-time link. If a confirmation link says it has expired, try signing in first. For a reset, ask for a new link.
- Anyone can learn whether an address is on the invitation list by trying to register with it.
- As the project owner you can read the invitation list and, technically, any library in the database. 3B adds a privacy page that says so.
- Creating an account still means finding Settings → Connections. 3B adds it to the welcome screen.

## Undo

To let anyone register again, switch the hook off in Authentication → Hooks. The limits can stay on.

## Sources

- https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook
- https://supabase.com/docs/guides/auth/auth-smtp
- https://supabase.com/docs/guides/auth/auth-email-templates
- https://supabase.com/docs/guides/troubleshooting/using-google-smtp-with-supabase-custom-smtp-ZZzU4Y
- https://support.google.com/mail/answer/185833
- https://support.google.com/mail/answer/22839
- https://resend.com/docs/send-with-supabase-smtp
- https://resend.com/pricing
