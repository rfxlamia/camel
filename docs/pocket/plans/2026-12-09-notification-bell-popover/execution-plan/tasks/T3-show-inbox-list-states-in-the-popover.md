# Task T3 — Show inbox list states in the popover

**Phase:** 1
**Depends:** T2
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

### Task 3: Show inbox list states in the popover [depends: T2]

## OBJECTIVE

Fill the open dialog with the inbox list states. Load error shows `Notifikasi gagal dimuat. Periksa koneksi dan coba lagi.` and **Coba lagi**, which calls `retry()`. The first load shows `InboxSkeleton`. An empty notification list shows the page empty state: title `Inbox kamu kosong`, the page description, and **Buka board**, which navigates to `/board` and closes the dialog. Do not use `INBOX_EMPTY_COPY.all` for that state; its title is `Belum ada notifikasi` and belongs only to a filtered list. Filter Belum dibaca with only read items shows `Tidak ada yang belum dibaca`. When `hasMore` is true the list shows **Muat lagi**, which calls `loadMore()`. When `loadMoreError` is true the list shows `Notifikasi lama gagal dimuat. Coba lagi.` and the button label is **Coba lagi**. Notifications from today and from three days ago render the headings `Hari ini` and `Sebelumnya`. Resetting a selected detail on the next open is Task 4, after a selection exists.

Keep `NotificationBellPopover.tsx` at or under 300 lines. If the list body would cross that limit, move it into `client/src/features/notifications/NotificationBellList.tsx` in this task.

Steps:
1. Write failing test for: Load failure can be retried
   Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
   Level: integration
   Test intent: Given `getNotifications` rejects, When the dialog opens, Then the alert text and Coba lagi are shown. When the retry resolves one notification, Then that row is shown and the alert is gone
   Exercise through: `NotificationsProvider` with the api mock
   Test doubles: `api.getNotifications` reject, then resolve. Do not mock `retry` inside the provider
   Expected RED: the dialog has no error alert
2. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t load.failure`
3. Render the existing error copy and wire **Coba lagi** to `retry()`. Run the same command and verify PASS. Refactor while green.

4. Write failing test for: First load shows the skeleton
   Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
   Level: integration
   Test intent: Given `getNotifications` has not resolved, When the dialog opens, Then `InboxSkeleton` is shown and the error alert is absent
   Exercise through: the open dialog
   Test doubles: a `getNotifications` promise that stays pending. Do not mock `InboxSkeleton`
   Expected RED: the dialog has no skeleton while the first load is pending
5. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t first.skeleton`
6. Render `InboxSkeleton` while `loading` is true. Run the same command and verify PASS. Refactor while green.

7. Write failing test for: Empty inbox action opens the board
   Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
   Level: integration
   Test intent: Given the notification list is empty and loadError is false, When the dialog is open, Then the title `Inbox kamu kosong` is shown. When **Buka board** is activated, Then the pathname is `/board` and the dialog is closed
   Exercise through: MemoryRouter plus the popover
   Test doubles: api resolves an empty list
   Expected RED: the dialog does not show `Inbox kamu kosong` or **Buka board**
8. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t empty.board`
9. Copy the page empty state, including that title and action. Close the dialog in the empty-state **Buka board** click handler. Do not close from a pathname or location effect. Run the same command and verify PASS. Refactor while green.

10. Write failing test for: Filter empty copy
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given two read notifications, When Belum dibaca is selected, Then the title `Tidak ada yang belum dibaca` is shown
    Exercise through: the dialog tablist
    Test doubles: api resolves two read notifications
    Expected RED: the unread filter does not show that title
11. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t filter.empty`
12. Use `INBOX_EMPTY_COPY.unread`. Run the same command and verify PASS. Refactor while green.

13. Write failing test for: Load more asks for the next page. Name it `load.more.next`.
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given `hasMore` is true and `loadMoreError` is false, When the list is shown, Then **Muat lagi** is shown. When it is activated, Then the next `getNotifications` call receives `{ cursor: 10, limit: 50 }` and the second-page row is visible. Do not spy on `loadMore`; it is the real hook function
    Exercise through: `NotificationsProvider`
    Test doubles: `api.getNotifications` returns a `nextCursor` on the first page and a second page on the next call. Do not mock `loadMore`
    Expected RED: the dialog has no **Muat lagi** control
14. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t load.more.next`
15. Wire `hasMore` and `loadMore` to the same button as `InboxPage`. Run the same command and verify PASS. Refactor while green.

16. Write failing test for: Load-more error
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given the first page has `nextCursor` and the next page rejects, When **Muat lagi** is activated, Then the alert `Notifikasi lama gagal dimuat. Coba lagi.` is shown and the button label is **Coba lagi**. The alert is absent before that activation
    Exercise through: `NotificationsProvider`
    Test doubles: `api.getNotifications` returns a `nextCursor` on the first page and rejects on the next. Do not mock `loadMore`
    Expected RED: the dialog has no older-page alert
17. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t load.more.error`
18. Show `loadMoreError` with the page's alert and **Coba lagi** label. Run the same command and verify PASS. Refactor while green.

19. Write failing test for: Day groups
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given one notification created today and one created three days ago, When Semua is shown, Then the headings `Hari ini` and `Sebelumnya` are both present
    Exercise through: the open list
    Test doubles: api resolves those two notifications. Do not mock `groupInboxByDay`
    Expected RED: the dialog does not render those day headings
20. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t day.groups`
21. Group the visible rows with `groupInboxByDay`. Run the same command and verify PASS. Refactor while green.

22. Write the already-on-board empty action test. This is not a RED cycle.
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given the router starts at `/board` and the list is empty, When **Buka board** is activated, Then the pathname stays `/board` and the dialog closes
    Exercise through: MemoryRouter with `initialEntries` `["/board"]`
    Test doubles: api resolves an empty list
    Expected RED: not applicable. Step 9 closes the dialog in that click handler, so the first run passes while the pathname stays `/board`. A failure means the close runs only after the pathname changes, which leaves the dialog open here
23. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t empty.stay`. The report shows 1 passed for that token. Zero tests is a failed gate.
24. If it passes, keep the step 9 click handler. If it fails, move the close into that click handler and off any pathname effect. Re-run until PASS. Refactor while green.
25. Commit: `git commit -m "feat(notifications): show inbox list states in the bell popover"`

## REFERENCES LOADED

Spec list, empty, filter, load-more, skeleton, and day-group scenarios. Live create and the branded panel are Task 2.
`client/src/pages/InboxPage.tsx` — empty title `Inbox kamu kosong`, load-error alert, load-more alert `Notifikasi lama gagal dimuat. Coba lagi.`, and button labels `Muat lagi` / `Coba lagi`.
`client/src/features/notifications/useNotifications.ts` — `retry()`, `loadMore()`, `hasMore`, `loadMoreError`. Do not add an SSE step in this task.
`client/src/features/notifications/InboxFilterTabs.tsx` — `INBOX_EMPTY_COPY.unread.title` is `Tidak ada yang belum dibaca`. `INBOX_EMPTY_COPY.all.title` is the wrong string for the empty inbox.
`client/src/features/notifications/inboxFormatting.ts` — `groupInboxByDay` labels `Hari ini`, `Kemarin`, and `Sebelumnya`.
`react-router` 7.18.2 — `useLocation` after navigation to `/board`.

## WHY THIS APPROACH

Complexity: standard
Justification: These states are all list-view behavior on the component T2 created. Detail stays a separate task so a failure in the composer does not block the list.

## SANDWICH CONTEXT

[CRITICAL: Reuse the page empty title, INBOX_EMPTY_COPY.unread, retry(), and loadMore(). Do not add an endpoint or an SSE step.]
You are rendering inbox list states inside the bell dialog.
Spec: `docs/pocket/spec/2026-12-09-notification-bell-popover/bell-popover.md`
Design decision: Option A.
Files in scope: `NotificationBellPopover.tsx`, its test, and `NotificationBellList.tsx` only if the popover would exceed 300 lines.
Available after: T2 dialog shell. SSE create and panel classes already pass.
Architecture rule: no new notification API.
[RESTATE: Reuse the page empty title, INBOX_EMPTY_COPY.unread, retry(), and loadMore(). Do not add an endpoint or an SSE step.]

## DELIVERABLE

Given `getNotifications` failed, When the dialog is open, Then the existing alert and **Coba lagi** are shown
Given a successful retry, When it returns one notification, Then that row is shown
Given the first load is pending, When the dialog is open, Then the inbox skeleton is shown
Given an empty list, When the dialog is open, Then the title is `Inbox kamu kosong`, and **Buka board** navigates to `/board` and closes the dialog
Given the router is already at `/board` and the list is empty, When **Buka board** is activated, Then the pathname stays `/board` and the dialog closes
Given only read items on Belum dibaca, When the list is shown, Then the title is `Tidak ada yang belum dibaca`
Given the first page returns cursor 10, When **Muat lagi** is activated, Then `getNotifications` is called with that cursor and `limit: 50`, and the next row is visible
Given the next page fails, When the list renders, Then `Notifikasi lama gagal dimuat. Coba lagi.` is shown and the button reads **Coba lagi**
Given one notification from today and one from three days ago, When Semua is shown, Then the headings are `Hari ini` and `Sebelumnya`

Format: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED

## QUALITY BAR

Must-have:
- **Coba lagi** calls the provider `retry()` rather than a local refetch
- Component files stay at or under 300 lines

Must-not-have:
- A new toast for load failure
- An edit to `useNotifications.ts` unless the existing snapshot cannot prepend while the dialog is mounted
- Chat or server edits

Open question risks:
- none for this task

Rollback note:
- Revert this commit. T2's toggle still works if this commit is reverted alone only when the revert is clean; otherwise revert T2 and T3 together.

Red flags:
- Using `INBOX_EMPTY_COPY.all` (`Belum ada notifikasi`) for the empty inbox → STOP
- Hand-rolling the unread-filter title instead of `INBOX_EMPTY_COPY.unread` → STOP

## STOP CONDITIONS

Done when: the eight new tests pass and T2 tests still pass. `empty.stay` passes on the first run because step 9 already closes on the click
Uncertain when: the header's mocked context in `AppLayout.test.tsx` cannot represent `loadError`
Escalate when: empty **Buka board** seems to require a board routing change
