# CLD-2B: copy a library into your account

Apply over CLD-2A, keeping every other file. **No new SQL.** Your Supabase project address and publishable key are now built in, so nobody has to type them.

## Install

1. Export a diary backup from Settings → Library.
2. Copy the ZIP contents over your Stubs source and publish. Generated files are already built. Close other Stubs tabs, then reload.

## Try it

1. Sign in under Settings → Connections, with this device's own library open (not the account library).
2. Choose **Preview copy** and check the counts. Nothing is uploaded yet.
3. Choose **Copy**. You can pause, close the page or lose the connection, then come back and choose **Resume**.
4. When it says every item was checked, choose **Open account library**.
5. On a second device or browser, sign in and choose **Open account library**. It should show the same diary.

## How it behaves

- The device library is only read. It is never changed or removed, and neither is a GitHub file. A backup is saved in the browser first.
- Entries keep their IDs, so repeating or resuming a copy doesn't create duplicates.
- Anything that differs, looks like a duplicate or was deleted from the account before is listed and left alone unless you tick it.
- Every copied item is read back from the server and compared before the copy counts as finished.
- **Cancel copy** removes what an unfinished copy added and puts back what it replaced.
- If another device changes the account during a copy, those changes are kept and you are asked to review again.
- Display and discovery preferences can be included. API keys, tokens and unfinished drafts are never uploaded.

## Limitations

- Not automatic sync. Edits made after copying, in either library, are not uploaded by themselves until CLD-2C. Until then, keep logging in this device's library and preview another copy to add anything new. An edited entry appears under "Different in your account".
- Edits made inside an account library stay in that browser until CLD-2C. Opening it again adds new items from the account but keeps the browser's version of anything that differs.
- A finished copy can't be undone in one step. The device library remains the original.
- The account copy needs room in the browser's storage. If there isn't enough, copying stops before uploading.
- Password reset still has no screen (CLD-2D).
