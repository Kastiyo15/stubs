# FIX-18: Undo message and the More menu

Install after FIX-17. No SQL and no settings to change.

On phones, the message with the Undo button used to move up and cover part of the More menu. Now it hides while the menu is open and comes back when you close it. Its 14 seconds keep counting while it's hidden.

## Install
1. Upload everything inside `stubs-fix-18.zip` to the repository, replacing the files already there.
2. Close Stubs and open it twice.

## Check
Delete or change something so the Undo message shows, then open More. Every option should be clear. Close More and Undo should be back.

Tested in a simulated phone, not on a real iPhone.
