# Task T2 — Replace the header bell link with a list toggle

**Phase:** 1
**Depends:** T1
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

### Task 2: Replace the header bell link with a list toggle [depends: T1]

## OBJECTIVE

Create `NotificationBellPopover` and replace `InboxLink` in `AppHeader`. The bell is a `button` named `Notifikasi, N belum dibaca` when `!loading && unreadCount > 0`, otherwise `Notifikasi`. The badge text stays `9+` above 9 and is absent while loading or when the count is 0. The button has `aria-expanded` and no `aria-current`. Activating it toggles a dialog named Notifikasi and does not change the route. Opening moves focus inside the dialog. Activating it again closes the dialog and returns focus to the button. When `activeWorkspaceId` is null, activation does not open the dialog. Export the component from `features/notifications/index.ts`.

The dialog renders the current list from `useNotificationsContext` on filter Semua: `InboxFilterTabs` with `idPrefix="bell"` and `panelId="inbox-filter-panel"`, and `InboxNotificationItem` rows with no day headings. Task 3 adds `groupInboxByDay`. Do not invent `bell-filter-panel` in this task. The page is not mounted here, so the duplicate panel id is not visible yet. Task 5 is the first task that mounts both surfaces, and its `tab.ids` test fails until the dialog gets its own panel id. This task does not open detail. Positioning uses `computePopoverPosition` with width 360, `align: "right"`, and the bell's viewport rect. The panel is `fixed`, `z-50`, `bg-white`, `border`, `border-neutral-200`, `rounded-xl`, `shadow-lg`, and `text-ink`. Its content scrolls inside the panel. Escape closes it through one `document.addEventListener("keydown", handler)` call with no capture flag. Do not attach that listener to the dialog node. React delivers `onKeyDown` at the root before a document bubble listener, so `CommentComposer` can stop the first Escape. A listener on the dialog runs first and closes the dialog before the composer sees the key.

Update `AppLayout.test.tsx` in the same cycles. It currently requires `getByRole("link", { name: "Inbox..." })`, navigates to the inbox heading, and expects `aria-current`. Those assertions become the button contract. The focus-indicator test that expects the inbox link as the next sibling must expect the bell button.

Steps:
1. Write failing test for: Bell opens the list without navigation
   Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
   Level: integration
   Test intent: Given a MemoryRouter at `/my-work`, workspace 3, and two unread notifications, When the bell button is activated, Then `useLocation().pathname` is `/my-work`, a dialog named Notifikasi is open, the Semua tab id is `bell-tab-all`, the panel it controls has `aria-labelledby` `bell-tab-all`, focus is inside the dialog, and `aria-expanded` is true. Query the bell by `role="button"`. Do not require the accessible name `Notifikasi` in this test. Step 3 keeps the name `Inbox` until `badge.cap`, so a name query for `Notifikasi` fails on a correct button
   Exercise through: `AppHeader` or `NotificationBellPopover` mounted under `MemoryRouter` and `NotificationsProvider`
   Test doubles: mock `api.getNotifications` to resolve the two notifications. Mock `useWorkspace` so `activeWorkspaceId` is 3. `NotificationsProvider` reads that hook, and the real `WorkspaceProvider` is not mounted. Reuse this double in the later cycles of this file. `no.workspace` changes it to null. Stub `EventSource` at file scope before the first render, using the `MockEventSource` pattern in `useNotifications.test.ts`. jsdom has no `EventSource`, and `useNotifications` constructs one. Mock `useBoard` only if the header stats require it. Do not mock the popover, the filter tabs, the row, or `useNotifications`
   Expected RED: the header control is still a link to `/inbox`, so the click navigates and no dialog exists
2. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t bell.opens`
3. Implement the button and dialog shell. The shell shows the Semua tab with `idPrefix="bell"` and `panelId="inbox-filter-panel"`. Do not render notification rows until the live.create cycle. Do not apply `bg-white`, `rounded-xl`, `shadow-lg`, `overflow-y-auto`, or the 360px width until the panel.brand cycle. Do not call `useAnchoredPopover`. Run the same command and verify PASS. In the same change, update every header lookup in `AppLayout.test.tsx` that still targets the bell as an Inbox link: the statistics sibling, the badge test (navigation and `aria-current`), the zero-count and loading case, the focus-indicator sibling, the header-identity cases, and the star parent. Keep the accessible name as `Inbox` until the badge.cap cycle. `AppLayout.test.tsx` mocks the notifications barrel and replaces `NotificationsProvider` with a fragment. A popover that imports `useNotificationsContext` from `NotificationsContext.tsx` is not intercepted by that barrel mock, and the real hook then throws. Mock `../features/notifications/NotificationsContext` with the same double, or render a real `NotificationsProvider` with api and `EventSource` doubles. Do not change the popover's import to the barrel so the old mock can see it. Run `npm run test --workspace=client -- src/layout/AppLayout.test.tsx` and verify PASS. Refactor while green.

4. Write failing test for: Activating the open bell closes it
   Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
   Level: integration
   Test intent: Given the dialog is open on `/board`, When the bell is activated again, Then the dialog is gone, the pathname stays `/board`, and `document.activeElement` is the bell. Query that same button by role. Its accessible name is still `Inbox` until `badge.cap`
   Exercise through: the same harness
   Test doubles: same api mock
   Expected RED: a second click on today's link does not close a dialog or restore focus
5. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t bell.closes`
6. Toggle closed and restore focus. Run the same command and verify PASS. Refactor while green.

7. Write failing test for: Badge cap and name
   Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
   Level: integration
   Test intent: Given loading is false and unreadCount is 12, When the bell renders, Then its accessible name is `Notifikasi, 12 belum dibaca`, its text is `9+`, and it has no `aria-current`. Given unreadCount is 0, When it renders, Then the name is `Notifikasi` and no badge text is shown
   Exercise through: the bell button
   Test doubles: api mock returning 12 unread, then a second render with an empty read list
   Expected RED: the current name is `Inbox, 12 unread notifications` on a link
8. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t badge.cap`
9. Set the name and badge. Run the same command and verify PASS. Then re-run `npm run test --workspace=client -- src/layout/AppLayout.test.tsx`. Update the header bell names there from `Inbox, 12 unread notifications` to `Notifikasi, 12 belum dibaca` and from `Inbox` to `Notifikasi`. Do not rename the sidebar Inbox item. Verify that file PASSes. Refactor while green.

10. Write failing test for: Live create while the list is open
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given the Semua list is open, When the stub EventSource emits `notification.created` for id 99, Then a row for id 99 is visible and the bell name includes the new unread count
    Exercise through: `NotificationsProvider` and the open dialog
    Test doubles: the `MockEventSource` pattern in `useNotifications.test.ts` and `api.getNotifications`. Do not mock `useNotifications`
    Expected RED: there is no dialog list yet, so the created row cannot appear
11. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t live.create`
12. Render the provider snapshot as rows, which already prepends on that event. Do not call `groupInboxByDay` and do not render `Hari ini` or `Sebelumnya`. Task 3 `day.groups` is the cycle that adds those headings, and it cannot fail if this step renders them. Run the same command and verify PASS. Refactor while green.

13. Write failing test for: No workspace does not open a list
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: integration
    Test intent: Given `activeWorkspaceId` is null, When the bell is activated, Then no dialog named Notifikasi is shown
    Exercise through: the bell with a mocked `useWorkspace`
    Test doubles: mock `useWorkspace` so `activeWorkspaceId` is null and rerender. Do not mount the real `WorkspaceProvider`; it calls `api.getWorkspaces`, `api.getSettings`, `api.ticketIntake`, and `api.focus`. Do not call the notifications API
    Expected RED: the current link still navigates, or a dialog opens with an empty fetch
14. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t no.workspace`
15. No-op the button when the workspace id is null. Run the same command and verify PASS. Refactor while green.

16. Write failing test for: Opaque branded panel
    Test file: `client/src/features/notifications/NotificationBellPopover.test.tsx`
    Level: unit
    Test intent: Given the dialog is open, When it is shown, Then the dialog class contains `bg-white`, `rounded-xl`, `shadow-lg`, and `overflow-y-auto`, and its width class is 360px. The bell button class contains `focus-visible:outline-primary-600`
    Exercise through: the dialog element and the bell button
    Test doubles: api mock with one notification
    Expected RED: the dialog from bell.opens has no `bg-white`, `rounded-xl`, `shadow-lg`, `overflow-y-auto`, or 360px width yet, or the bell button dropped `focus-visible:outline-primary-600`
17. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.test.tsx -t panel.brand`
18. Apply the panel classes and keep `focus-visible:outline-primary-600` on the bell. Content scrolls inside the panel. Run the same command and verify PASS. Refactor while green.
19. Commit: `git commit -m "feat(notifications): open the notification list from the header bell"`

## REFERENCES LOADED

Spec rules for the bell toggle, badge, no-workspace closed state, and `idPrefix="bell"`.
`client/src/layout/AppHeader.tsx` — `InboxLink`.
`client/src/layout/AppLayout.test.tsx` — link, badge, and focus-sibling assertions around the inbox control.
`client/src/shared/popoverPlacement.ts` — `computePopoverPosition`. Use this for placement. Do not call `useAnchoredPopover`.
`client/src/shared/useAnchoredPopover.ts` — Escape is registered with `addEventListener("keydown", onKeyDown, true)` and that handler calls `preventDefault` and `stopPropagation`. Reusing the hook closes the dialog before `CommentComposer` sees the first Escape.
`client/src/layout/AppHeader.tsx` — `InboxLink` already uses `focus-visible:outline-primary-600`. The bell button keeps that class.
`react-router` 7.18.2 — Context7 `/remix-run/react-router`, docs from 7.18.7: `MemoryRouter initialEntries`, `useLocation()`.
Node 22. Command shape from `.agents/skills/test-runner/SKILL.md`.

## WHY THIS APPROACH

Complexity: standard
Justification: The header contract and the dialog shell land together because the list is the thing the button opens. Detail, outside-click navigation, and the second surface stay later so this file does not absorb every scenario at once.

## SANDWICH CONTEXT

[CRITICAL: The bell must not navigate, and Escape must be a bubble-phase listener.]
You are replacing the header inbox link with a notification dialog.
Spec: `docs/pocket/spec/2026-12-09-notification-bell-popover/bell-popover.md`
Design decision: Option A, anchored with `computePopoverPosition`, right aligned, 360px.
Files in scope: `NotificationBellPopover.tsx`, `NotificationBellPopover.test.tsx`, `index.ts`, `AppHeader.tsx`, `AppLayout.test.tsx`.
Available after: T1 prefix, opaque row, and `showBack`.
Architecture rule: import notification UI only through `features/notifications`. No Radix. No capture-phase Escape. Do not call `useAnchoredPopover`.
[RESTATE: The bell must not navigate, and Escape must be a bubble-phase listener.]

## DELIVERABLE

Given a member on `/my-work` with two unread notifications, When they activate the bell, Then the path stays `/my-work`, the Notifikasi dialog opens on Semua, the Semua tab id is `bell-tab-all`, the panel it controls has `aria-labelledby` `bell-tab-all`, and focus is inside it
Given the dialog is open, When they activate the bell again, Then it closes and focus returns to the bell
Given 12 unread, When the bell is shown, Then the badge is `9+` and the name is `Notifikasi, 12 belum dibaca`
Given 0 unread, When the bell is shown, Then there is no badge, the name is `Notifikasi`, and `aria-current` is absent
Given the Semua list is open, When SSE creates id 99, Then the row and badge include it
Given no workspace, When the bell is activated, Then no list dialog opens
Given the dialog is open, When it is shown, Then the surface is opaque white, radius 24px, `shadow-lg`, the list scrolls inside the panel, and the bell keeps `focus-visible:outline-primary-600`

Format: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED

## QUALITY BAR

Must-have:
- `AppLayout.test.tsx` passes with the button contract
- Semua tab id inside the dialog is `bell-tab-all`
- Dialog tabs use `panelId="inbox-filter-panel"` until T5
- Panel classes include `bg-white`, `rounded-xl`, and `shadow-lg`
- New component file stays at or under 300 lines. If the shell would cross 300, extract `NotificationBellList.tsx` before the commit. Do not put list-state UI there yet

Must-not-have:
- Detail replacement, **Buka kartu**, or mention composer
- An edit to `navItems.ts`, `InboxPage.tsx`, server, or chat
- `addEventListener(..., true)` for Escape
- A call to `useAnchoredPopover`
- A new toast or dependency

Open question risks:
- Fresh-open reset is proved in T4, after a detail for notification 42 can be selected

Rollback note:
- Revert this commit. `/inbox` remains on the sidebar.

Red flags:
- Leaving the control as a link → STOP
- Copying `useAnchoredPopover`'s capture-phase Escape listener → STOP

## STOP CONDITIONS

Done when: the six new tests and `AppLayout.test.tsx` pass
Uncertain when: header tests cannot supply `useNotificationsContext` because the existing mock is partial
Escalate when: opening the dialog requires a board routing change
