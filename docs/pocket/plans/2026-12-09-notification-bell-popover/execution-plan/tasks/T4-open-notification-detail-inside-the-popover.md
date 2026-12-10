# Task T4 — Open notification detail inside the popover

**Phase:** 1
**Depends:** T3
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

### Task 4: Open notification detail inside the popover [depends: T3]

## OBJECTIVE

Activating a row replaces the list with `InboxDetailPane` for that notification and passes `showBack`. The read rule matches the page: mark read unless `sourceDeleted` or `readAt` is already set. **Kembali** returns to the same filter. If the row still matches, focus it. If it was the only Belum dibaca row and is now read, show `Tidak ada yang belum dibaca` and focus the list. **Buka kartu** navigates to `/board/card/<cardId>` and closes the dialog. Welcome **Buka board** navigates to `/board` and closes the dialog. Escape from the detail for notification 42 closes the dialog and returns focus to the bell. The next open shows Semua with nothing selected. Do not change `InboxPage.tsx`.

Mention, comment, and reply details include the existing comment thread. Escape while the mention list is open only closes that list and keeps the draft. The dialog's Escape listener stays in the bubble phase so the composer's `stopPropagation` wins. A second Escape closes the dialog and drops the draft. A rejected `markNotificationAsRead` uses the existing `retry()`: the dialog shows `InboxSkeleton` while `loading`, then the load-error alert if the refetch fails, and no new toast. A detail stays open after mark-read even on the Belum dibaca filter. If that id disappears from the snapshot, the dialog returns to the list.

Steps:
1. Write failing test for: Unread assignment opens detail and marks read
   Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
   Level: integration
   Test intent: Given notification 42, type card_assigned, cardId 7, readAt null, sourceDeleted false, and unreadCount 2, When that row is activated, Then the list tabs are gone, the detail shows the title and **Buka kartu**, **Kembali** is present without `md:hidden`, `markNotificationAsRead` was called with 42, and the badge count is 1
   Exercise through: the open dialog
   Test doubles: api `getNotifications` and `markNotificationAsRead`. Mock `useBoard` as `{ refreshTick: 0 }`. Do not mock `InboxDetailPane`
   Expected RED: row activation does not replace the list
2. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t unread.detail`
3. Swap in the detail and call `markAsRead` with the page's guard: skip the call when `sourceDeleted` is true or `readAt` is already set. Run the same command and verify PASS. Refactor while green.

4. Write the deleted-source test. This is not a RED cycle.
   Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
   Level: integration
   Test intent: Given notification 9, sourceDeleted true, readAt null, cardId 7, When the row is activated, Then the detail shows `Kartu sudah tidak tersedia`, **Buka kartu** is absent, `markNotificationAsRead` is not called, and the badge is unchanged
   Exercise through: the open dialog
   Test doubles: api mock. Do not mock the detail pane
   Expected RED: not applicable. Step 3 already skips `markAsRead` when `sourceDeleted` is true, and `InboxDetailPane` already shows `Kartu sudah tidak tersedia` and hides **Buka kartu** for that row. The first run passes. A failure means step 3 marked the row or replaced the real pane
5. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t deleted.source`. The report shows 1 passed for that token. Zero tests is a failed gate.
6. If it passes, keep that guard and the real pane. If it fails, skip the mark for `sourceDeleted` and mount `InboxDetailPane`. Re-run until PASS. Refactor while green.

7. Write the mention-thread test. This is not a RED cycle.
   Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
   Level: integration
   Test intent: Given notification 15, type mentioned, cardId 4, sourceDeleted false, and `listCardComments` resolves a comment whose body is `@ayu can you check this?`, When the row is activated, Then that body is visible in the dialog and `listCardComments` was called with the active workspace id and cardId 4
   Exercise through: the real `InboxDetailPane` inside the dialog
   Test doubles: `api.listCardComments`, `api.getWorkspaceMembers`, and `useBoard`. `markNotificationAsRead` resolves, or the row already has `readAt`, so `retry()` does not replace the detail with the skeleton. Do not mock `CommentsSection` or `CommentComposer`
   Expected RED: not applicable. Step 3 already mounts `InboxDetailPane`, and that pane already renders `CommentsSection` for a mentioned notification whose card still exists. The first run passes. A failure means the detail is not that pane, or the comments module was mocked
8. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t mention.thread`. The report shows 1 passed for that token. Zero tests is a failed gate.
9. Keep the real pane. Do not add a second comment renderer. If the test failed, mount the real pane and re-run until PASS.

10. Write the failed mark-read test.
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given the first `getNotifications` resolves one unread row with `sourceDeleted` false, and `markNotificationAsRead` rejects, When that row is activated, Then `InboxSkeleton` is visible while the retry `getNotifications` is still pending. When that pending call is rejected, Then the load-error alert is shown. Mount `ToastProvider` and render `useToastState()` the way `AppLayout` renders `Toast` when that state is set. After the rejection, the toast state is null. Do not treat a missing `role="status"` as proof: `InboxSkeleton` and `Toast` both use that role. Do not reject the retry call before the skeleton assertion
    Exercise through: `NotificationsProvider`
    Test doubles: the first `getNotifications` resolves that row. `markNotificationAsRead` rejects. The retry `getNotifications` stays pending until the skeleton is asserted, then rejects. Do not mock `retry`
    Expected RED: not a guaranteed first-run failure. `markAsRead` already calls `retry()`, and Task 3 already shows `InboxSkeleton` while `loading` and the load-error alert when `loadError` is true. With the retry call held pending, the first run passes when the detail sits in the loaded branch, after those two branches, as `InboxPage` does. The first run fails when the detail stays visible over the skeleton, or when the alert never replaces the skeleton after the rejection
11. Run test: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t markread.fails`. The report shows 1 passed for that token once it is green. Zero tests is a failed gate. If the skeleton never appears while the retry call is pending, move the detail into the loaded branch so `loading` shows `InboxSkeleton` and the rejection shows the existing alert. If the alert never appears after the rejection, keep that same branch and do not resolve the retry call early. Re-run until PASS. If it passes, keep that order.
12. Do not add a toast or a second refetch client. Refactor while green.

13. Write failing test for: Back restores the same filter and row focus
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given Sebutan is active and notification 15 still matches it, When **Kembali** is activated, Then the Sebutan tab is selected and focus is on the notification 15 row
    Exercise through: the dialog
    Test doubles: api mock with one mention
    Expected RED: **Kembali** is absent or focus is not on the row
14. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t back.row`
15. Restore the filter and focus the `[data-id]` row. Run the same command and verify PASS. Refactor while green.

16. Write failing test for: Back from the last unread row focuses the list
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given the only unread notification was opened from Belum dibaca and mark-read completed, When **Kembali** is activated, Then `Tidak ada yang belum dibaca` is shown and focus is on the list, not on a removed row
    Exercise through: the dialog
    Test doubles: api mock, successful mark-read
    Expected RED: the dialog stays on the detail or focuses a detached node
17. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t back.empty`
18. Focus the list container when the row is gone. Run the same command and verify PASS. Refactor while green.

19. Write failing test for: Open card leaves the popover on the card route
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given detail for cardId 7 is open and the pathname is `/tracker`, When **Buka kartu** is activated, Then the pathname is `/board/card/7` and the dialog is closed
    Exercise through: MemoryRouter
    Test doubles: api mock. Do not mock `useNavigate` with a manual spy as the only assertion; read `useLocation`
    Expected RED: no navigation to `/board/card/7` happens
20. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t open.card`
21. Navigate to `/board/card/${cardId}` and close. Run the same command and verify PASS. Refactor while green. Do not edit `InboxPage.tsx`.

22. Write failing test for: Welcome notice opens the board
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given a welcome notification detail and the router starts at `/my-work`, When **Buka board** is activated, Then the pathname is `/board` and the dialog is closed. Close on the link click. Do not close only because the pathname changed
    Exercise through: MemoryRouter with `initialEntries` `["/my-work"]`
    Test doubles: api mock
    Expected RED: `InboxDetailPane` already links welcome **Buka board** to `/board`, so the path can change while the dialog stays open. The test stays red until the popover closes on that existing link click. Do not edit `InboxDetailPane.tsx`
23. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t welcome.board`
24. Close the dialog only when that welcome **Buka board** link is activated. Do not close on every anchor. A comment attachment opens with `target="_blank"` and must leave the dialog open. Do not change the link target, `InboxDetailPane.tsx`, or `InboxPage.tsx`. Run the same command and verify PASS. Refactor while green.

25. Write the mention-escape test. This is not a RED cycle.
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given notification 15, type mentioned, cardId 4, sourceDeleted false, `listCardComments` has resolved, and the composer mention list has one member, When Escape is pressed on the composer textarea, Then the mention list closes, the dialog stays open, and the draft text remains. When Escape is pressed on that textarea again, Then the dialog closes and the pathname is unchanged. Dispatch both events on the textarea. `CommentsSection` renders the composer only after `listCardComments` resolves
    Exercise through: the composer textarea inside the dialog
    Test doubles: `api.listCardComments` resolves an empty list. `api.getWorkspaceMembers` returns one member. `markNotificationAsRead` resolves, or the row already has `readAt`, so `retry()` does not replace the composer. Wait until the members request has resolved, type `@` in the textarea, and assert the mention list is visible before the first Escape. The mention behavior already covered by `CommentComposer.test.tsx` is the reference. Do not mock `CommentComposer` or `CommentsSection`. Do not listen for Escape on the capture phase
    Expected RED: not applicable when Task 2 registered one bubble-phase `keydown` listener on `document`. `CommentComposer` already stops the first Escape while the mention list is open, and that React handler runs before a document bubble listener. The first run passes. A failure means there is no close listener, the listener is capture-phase, or the listener is attached to the dialog node
26. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t mention.escape`. The report shows 1 passed for that token. Zero tests is a failed gate.
27. If it passes, keep that single document listener. If it fails, use one `document.addEventListener("keydown", handler)` call with no capture flag, adding it when it is absent and moving it off the dialog node or off the capture phase when it is in the wrong place. Do not add a second listener.

28. Write the detail-stays test. This is not a RED cycle.
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given the only unread notification is open from Belum dibaca, When mark-read completes, Then the detail remains open
    Exercise through: the dialog
    Test doubles: api mock, successful mark-read
    Expected RED: not applicable. Step 3 stores a selected id. `InboxPage` resolves that id with `notifications.find`, not from the filtered list, so mark-read does not clear it. The first run passes. A failure means the open detail was taken from the unread filter
29. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t detail.stays`. The report shows 1 passed for that token. Zero tests is a failed gate.
30. If it fails, keep the selected id when the row leaves Belum dibaca. If it passes, do not clear the selection on mark-read.

31. Write the missing-snapshot test. This is not a RED cycle.
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given detail for notification 42 is open, When `markNotificationAsRead` rejects and the retry `getNotifications` resolves a list that omits 42 and includes a different notification, Then that other row is shown and the detail for 42 is gone. The result is not the empty-inbox title
    Exercise through: the provider snapshot after `retry()`
    Test doubles: `markNotificationAsRead` rejects. The retry `getNotifications` resolves the other notification and omits 42. Do not call `retry` from the test except through that rejection
    Expected RED: not applicable when the open detail comes from `notifications.find(id) ?? null`, which is how `InboxPage` already resolves selection. The first run passes and the other row is shown. A failure means a stored notification object is still rendered after id 42 leaves the snapshot
32. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t snapshot.missing`. The report shows 1 passed for that token. Zero tests is a failed gate.
33. If it fails, clear the selection when `find` returns null. If it passes, keep that lookup.

34. Write failing test for: Reopen resets to the list
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given detail for notification 42 was opened from Belum dibaca, When Escape is pressed, Then the dialog closes and `document.activeElement` is the bell. When the bell opens again, Then Semua is selected and notification 42 is not current. Opening from Semua would not show a filter that failed to reset
    Exercise through: the open dialog and the bell button
    Test doubles: api mock for notification 42. Do not mock `InboxDetailPane`
    Expected RED: not guaranteed. Keep the filter and the selected id on `NotificationBellPopover`, which stays mounted when the dialog closes. The first run then fails because the selection survives. If those values live in a child that unmounts on close, the first run passes and the scenario is already met. The report must show 1 passed or 1 failed, never zero tests
35. Run test: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t reopen.resets`. Zero tests is a failed gate.
36. If it fails, clear the filter and the selected id on close and open on Semua. If it passes because the dialog child unmounted, leave that state there. Do not move it into the popover just to create a failure. The clear must run for every close, not only for Escape. Run the same command and verify PASS. Refactor while green.

37. Write the already-read test. This is not a RED cycle.
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given a row whose `readAt` is already set and `sourceDeleted` is false, When that row is activated, Then the detail opens and `markNotificationAsRead` is not called
    Exercise through: the open dialog
    Test doubles: api mock. Do not mock `InboxDetailPane`
    Expected RED: not applicable. Step 3 already skips `markAsRead` when `readAt` is set. The first run passes. A failure means the guard only checks `sourceDeleted` and still marks a row that is already read
38. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t read.skip`. The report shows 1 passed for that token. Zero tests is a failed gate.
39. If it passes, keep the `readAt` skip. If it fails, add that skip. Re-run until PASS. Refactor while green.

40. Write the already-on-board welcome test. This is not a RED cycle.
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given a welcome detail and the router starts at `/board`, When **Buka board** is activated, Then the pathname stays `/board` and the dialog closes. The `/my-work` case does not prove this, because a close-on-route-change handler also passes there
    Exercise through: MemoryRouter with `initialEntries` `["/board"]`
    Test doubles: api mock
    Expected RED: not applicable. Step 24 closes on the welcome link click, not on a pathname change, so the first run passes. A failure means the close runs only when the pathname changes, which leaves the dialog open here
41. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t welcome.stay`. The report shows 1 passed for that token. Zero tests is a failed gate.
42. If it passes, keep the step 24 click close. If it fails, close on that link click and remove any pathname effect. Re-run until PASS. Refactor while green.

43. Write failing test for: Comment attachment does not close the dialog
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given a mention detail whose comment has one attachment link with `target="_blank"`, When that link is activated, Then the dialog stays open
    Exercise through: the real comment thread inside the dialog
    Test doubles: `listCardComments` resolves that comment. `getWorkspaceMembers` resolves. `markNotificationAsRead` resolves, or the row already has `readAt`, so `retry()` does not replace the thread. Do not mock `CommentsSection`
    Expected RED: the welcome close handler matches every anchor, so the attachment click closes the dialog. If the handler is already limited to the welcome link, the first run passes and the report shows 1 passed
44. Run test: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t attachment.stay`. Zero tests is a failed gate.
45. If it fails, limit the close handler to the welcome **Buka board** link. If it passes, keep that limit. Run the same command and verify PASS.

46. Write the bell-reopen test. This is not a RED cycle.
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given detail for notification 42 was opened from Belum dibaca, When the bell is pressed with `mousedown` and then `click`, Then the dialog closes and focus is the bell. When the bell opens again, Then Semua is selected and notification 42 is not current. `fireEvent.click` alone does not fire `mousedown`. This task has no document `mousedown` listener, so `mousedown` does not close or reopen the dialog by itself. The click is the Task 2 toggle
    Exercise through: the bell button
    Test doubles: api mock for notification 42. Do not mock `InboxDetailPane`
    Expected RED: not applicable. Step 36 clears the filter and the selected id on every close, including this bell click, or those values live in a child that unmounts with the dialog. The first run passes. A failure means that clear runs only in the Escape handler, so the next open is still the Belum dibaca detail
47. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t reopen.bell`. The report shows 1 passed for that token. Zero tests is a failed gate.
48. If it passes, do not add a second clear. If it fails, run the step 36 clear on the bell close too. Re-run until PASS. Refactor while green.
49. Run `npm run test --workspace=client -- src/pages/InboxPage.test.tsx` with no edit to `InboxPage.tsx`. It must still expect `/board?card=99`.
50. Commit: `git commit -m "feat(notifications): open notification detail in the bell popover"`

## REFERENCES LOADED

Spec detail, back, card-route, welcome, mention-escape, failed mark-read, and snapshot scenarios.
`client/src/pages/InboxPage.tsx` — mark-read guard and the out-of-scope `navigate(`/board?card=`)`.
`client/src/App.tsx` — child route `card/:cardId`.
`client/src/features/board/BoardPageSurface.tsx` — `navigate(`/board/card/${card.id}`)`.
`client/src/features/comments/CommentComposer.tsx` — Escape `stopPropagation` only while the mention list is open. React runs that handler at the root, before a document bubble listener and after a listener on the dialog node.
`client/src/features/comments/CommentsSection.tsx` — `CommentComposer` renders only after `listCardComments` resolves (`comments !== null`).
`react-router` 7.18.2 — `MemoryRouter` location after a `navigate` call.

## WHY THIS APPROACH

Complexity: standard
Justification: Detail is one state machine on the popover: selection, back, and the two exits. The mention Escape rule is part of that state because the composer only exists in the detail.

## SANDWICH CONTEXT

[CRITICAL: Buka kartu goes to /board/card/:cardId. Do not edit InboxPage or board routing.]
You are showing inbox detail inside the bell dialog.
Spec: `docs/pocket/spec/2026-12-09-notification-bell-popover/bell-popover.md`
Design decision: Option A, reuse `InboxDetailPane` with `showBack`.
Files in scope: `NotificationBellPopover.tsx`, its test, `NotificationBellList.tsx` if Task 3 extracted the list, and `bellDetailState.ts` if selection state would push the popover over 300 lines. The panel id, list focus, or reset may live in an extract.
Available after: T3 list dialog.
Architecture rule: bubble-phase Escape. No new comment API.
[RESTATE: Buka kartu goes to /board/card/:cardId. Do not edit InboxPage or board routing.]

## DELIVERABLE

Given unread card_assigned 42 for card 7, When the row is activated, Then detail replaces the list, **Kembali** is visible, the item is marked read, and the badge drops by one
Given a row whose `readAt` is already set and `sourceDeleted` is false, When the row is activated, Then the detail opens and `markNotificationAsRead` is not called
Given sourceDeleted, When the row is activated, Then `Kartu sudah tidak tersedia` is shown, **Buka kartu** is absent, and the badge is unchanged
Given a mention of a live card, When the row is activated, Then the comment body from that card's thread is visible
Given mark-read rejects and the refetch fails, When the row was activated, Then the skeleton and then the load-error alert are shown and no new toast is added
Given Sebutan detail for a row that still matches, When **Kembali** is activated, Then that list is shown and focus is on that row
Given the last unread row was opened and is now read, When **Kembali** is activated, Then the empty-filter copy is shown and focus is on the list
Given card 7 detail on `/tracker`, When **Buka kartu** is activated, Then the path is `/board/card/7` and the dialog is closed
Given a welcome detail, When **Buka board** is activated, Then the path is `/board` and the dialog is closed
Given a welcome detail while the router is already at `/board`, When **Buka board** is activated, Then the pathname stays `/board` and the dialog closes
Given a mention thread with one attachment link (`target="_blank"`), When that link is activated, Then the dialog stays open
Given the mention list is open, When Escape is pressed, Then only the list closes and the draft remains
Given the mention list is closed, When Escape is pressed, Then the dialog closes even if a draft is unsent
Given an unread-filter detail, When mark-read completes, Then the detail stays open
Given an open detail, When that id leaves the snapshot, Then the list is shown
Given detail for notification 42 is open, When Escape is pressed and the bell is opened again, Then the dialog closed onto the bell and the new open shows Semua with notification 42 not current
Given detail for notification 42 opened from Belum dibaca, When the bell receives mousedown then click and the dialog is opened again, Then that press left the dialog closed with focus on the bell, and the new open shows Semua with notification 42 not current
[must-not] Given the inbox page's **Buka kartu**, When it is activated, Then it still calls `/board?card=` and this task does not change that call

Format: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED

## QUALITY BAR

Must-have:
- `npm run test --workspace=client -- src/pages/InboxPage.test.tsx` still passes, including the `/board?card=99` assertion
- `showBack` is the only reason **Kembali** lacks `md:hidden`

Must-not-have:
- A change to `App.tsx` board children
- A capture-phase Escape listener
- A `keydown` listener attached to the dialog node
- A call to `useAnchoredPopover`
- A new toast
- Chat or server edits

Open question risks:
- none

Rollback note:
- Revert this commit to leave the list-only popover from T3.

Red flags:
- Navigating to `/board?card=` from the popover → STOP
- Editing `InboxPage.tsx` → STOP

## STOP CONDITIONS

Done when: the sixteen tests pass and step 49's `InboxPage.test.tsx` run still expects `/board?card=99`. `mention.thread`, `mention.escape`, `detail.stays`, and `snapshot.missing` pass on the first run. `markread.fails` passes on the first run when the detail is already behind the loading and error branches. `attachment.stay` passes on the first run when the welcome handler is already limited to that link. `deleted.source` and `read.skip` pass on the first run because step 3 already uses the page guard. `welcome.stay` passes on the first run because step 24 closes on the link click. `reopen.bell` passes on the first run because step 36 clears on every close
Uncertain when: `CommentComposer` cannot open a mention list without a provider this harness cannot mount
Escalate when: the card panel only opens by changing board routing
