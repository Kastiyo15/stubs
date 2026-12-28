# CLD-2D: password recovery and account export

Apply over CLD-2C, keeping every other file. **No new SQL.** This completes CLD-2.

## Install

1. Export a diary backup from Settings → Library.
2. Copy the ZIP contents over your Stubs source and publish. Generated files are already built. Close other Stubs tabs, then reload each device.
3. In Supabase, open Authentication → URL Configuration. Check that Site URL is your published Stubs address and that the same address is under Redirect URLs, including the final `/`. Reset links fail or open the wrong page without this.

Leave the email templates as they are. The standard reset email works.

## Try it

1. Sign out, enter your email under Settings → Connections and choose **Forgot password?**
2. Open the emailed link. Stubs should show your email and ask for a new password.
3. Save it, then sign in. Your diary should be unchanged.
4. Choose **Download** beside "Your account data". To test restoring, open Stubs in a separate browser profile without signing in and import the file under Settings → Library.

## How it behaves

- A reset link works in any browser, so it can be asked for in the installed app and opened from your mail app. It works once and for a limited time.
- The link only lets you choose a new password. It never signs the browser in, and its tokens are removed from the address at once and kept in memory only.
- Changing or resetting a password ends every other session of the account. Those devices keep their library and unsynced edits, and show **Sign in to keep syncing**. A device can take up to an hour to notice.
- **Change password** asks for the current one first.
- **Resend confirmation email** appears after signing up, or if you sign in before confirming.
- The account download holds every entry, list, deletion marker and portable preference stored in the account. It never includes passwords, API keys or tokens.
- Importing never overwrites an entry that has the same ID. Preferences are restored only if you tick the box.
- Stubs backups with more than 3,000 entries can now be imported. The preview lists the first 500 and includes the rest.

## Limitations and security

- Supabase's built-in email sends 2 messages an hour, only to members of your Supabase team. Set up your own email provider before inviting friends.
- Anyone who can read your email can reset your password.
- The download is ordinary readable text. Keep it somewhere private.
- Changing the account's email address and deleting an account aren't available in the app.
- Shared TMDB and OMDb access is a written design only. Personal keys work as before.
