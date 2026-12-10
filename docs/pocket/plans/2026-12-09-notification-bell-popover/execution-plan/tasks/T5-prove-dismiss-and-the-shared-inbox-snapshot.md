# Task T5 — Prove dismiss and the shared inbox snapshot

**Phase:** 1
**Depends:** T4
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

### Task 5: Prove dismiss and the shared inbox snapshot [depends: T4] [test-risk]

## OBJECTIVE

Add the remaining cross-surface behavior and prove it through one harness that mounts the real popover and the real `InboxPage` under one `NotificationsProvider` and one `MemoryRouter`.

Outside pointer: `mousedown` outside the dialog and the bell closes the dialog, does not call `preventDefault` or `stopPropagation`, and a following click on a link rendered from the sidebar Inbox nav item (`KANBAN_NAV` entry `to: "/inbox"`, label `Inbox`) navigates to `/inbox`. A `mousedown` on a row, on the composer textarea, or on a mention option leaves the dialog open. `MentionPicker` calls `onChoose` from `onMouseDown`, which removes the option in React state. In this harness `fireEvent` runs inside `act`, and React 18.3.1 defers that commit until `act` returns, so the option is still attached when a document listener runs. `mention.pick` therefore removes the option with a native listener before the event reaches `document`. `composedPath()` still includes the dialog. `contains(target)` does not. The first listener, in step 3, closes on every document `mousedown` and does not yet ignore the dialog or the bell. `inside.press` adds the dialog exclusion. `bell.press` adds the bell exclusion. A `mousedown` then `click` on the bell leaves the dialog closed and focus on the bell. Focus returns to the bell for Escape and for a second bell press, not for an outside click. Stub `EventSource` at file scope in this file before the first render. Keep `react-router` real. `InboxPage.test.tsx` mocks `react-router`, and copying that mock breaks the outside-link navigation.

Workspace: when `activeWorkspaceId` changes from 3 to 8, or becomes null, the open dialog closes. Activating the bell at null still shows no list.

Shared snapshot: **Tandai semua sudah dibaca** in the dialog calls `markAllAsRead`. The page rows and the bell badge update from that same context. The page's own filter and selection stay put when the dialog opens on Semua. Both Semua tabs are present and their `aria-controls` values differ (`inbox-filter-panel` on the page, `bell-filter-panel` on the dialog). An open dialog does not reset the page.

Sidebar and page remain: do not edit `navItems.ts` or `InboxPage.tsx`. Run the existing sidebar and inbox page tests as the regression check.

Steps:
1. Write failing test for: Outside press on Inbox still navigates
   Test file: `client/src/features/notifications/NotificationBellPopover.integration.test.tsx`
   Level: integration
   Test intent: Given the dialog is open on `/my-work` and a link built from the sidebar Inbox nav item is outside the dialog, When `mousedown` fires on that link, Then the dialog closes, `defaultPrevented` is false, a test-owned `mousedown` listener on `window` still runs, and a following `click` on that link makes the pathname `/inbox`. After that click, `document.activeElement` is not the bell
   Exercise through: MemoryRouter, the popover, and the nav item's `to` and `label`
   Test doubles: api mock. Stub `EventSource` at file scope before the first render. Keep `react-router` real. Do not mock `AppHeader`'s sidebar module. Do not use `AppLayout.test.tsx` for this scenario; that file replaces the sidebar with a stub. Do not copy the `react-router` mock from `InboxPage.test.tsx`
   Expected RED: outside `mousedown` does not exist, it calls `preventDefault`, or the close moves focus back to the bell
2. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.integration.test.tsx -t outside.inbox`
3. Add a bubble `mousedown` listener on `document` that closes without cancelling the event. Do not ignore the dialog or the bell in this step. `inside.press` adds the dialog exclusion and `bell.press` adds the bell exclusion. A listener that already ignores both makes those two cycles pass on the first run, so this step must not. Run the same command and verify PASS. Refactor while green.

4. Write failing test for: Workspace switch closes the dialog
   Test file: `client/src/features/notifications/NotificationBellPopover.integration.test.tsx`
   Level: integration
   Test intent: Given the dialog is open in workspace 3, When `activeWorkspaceId` becomes 8, Then the dialog is closed
   Exercise through: a mocked `useWorkspace` and the real `NotificationsProvider`
   Test doubles: mock `useWorkspace` with a mutable `activeWorkspaceId`, starting at 3, then rerender at 8. Do not mount the real `WorkspaceProvider`. Api mock may resolve either workspace's list
   Expected RED: the dialog stays open after the id changes
5. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.integration.test.tsx -t workspace.switch`
6. Close when the workspace id changes. Run the same command and verify PASS. Refactor while green.

7. Write the cleared-workspace test. This is not a RED cycle.
   Test file: `client/src/features/notifications/NotificationBellPopover.integration.test.tsx`
   Level: integration
   Test intent: Given the dialog is open, When `activeWorkspaceId` becomes null, Then the dialog closes, and a later bell activation shows no list
   Exercise through: the same harness
   Test doubles: the same `useWorkspace` mock, rerendered with `activeWorkspaceId` null. Do not mount the real `WorkspaceProvider`
   Expected RED: not applicable. Step 6 closes when the workspace id changes, including to null. Task 2 step 15 already leaves the button as a no-op when the id is null, so a later activation shows no list. The first run passes. A failure means the close ignores a null id, or the null button opens a list
8. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.integration.test.tsx -t workspace.cleared`. The report shows 1 passed for that token. Zero tests is a failed gate.
9. If it passes, keep the step 6 close and the Task 2 no-op. If it fails, close on null and keep that no-op. Re-run until PASS. Refactor while green.

10. Write failing test for: Mark all updates the page
    Test file: `client/src/features/notifications/NotificationBellPopover.integration.test.tsx`
    Level: integration
    Test intent: Given `InboxPage` shows two unread rows and the dialog is open, When **Tandai semua sudah dibaca** inside the dialog is activated, Then `unreadCount` is 0, the bell badge is hidden, and the page rows are not unread. The page already has that same label and already calls `markAllAsRead`. Query the button inside the dialog. A page-wide query passes before the dialog has the button
    Exercise through: real `InboxPage` and the real popover under one `NotificationsProvider`
    Test doubles: `api.getNotifications` and `api.markAllNotificationsAsRead`, plus the `useBoard` mock from `InboxPage.test.tsx`. Do not mock `useNotificationsContext` or either UI
    Expected RED: the page rows stay unread after the dialog action, or the dialog has no mark-all button
11. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.integration.test.tsx -t markall.sync`
12. Wire **Tandai semua sudah dibaca** to `markAllAsRead` when `unreadCount > 0`. Run the same command and verify PASS. Refactor while green.

13. Write failing test for: Tab ids are unique when both surfaces are mounted
    Test file: `client/src/features/notifications/NotificationBellPopover.integration.test.tsx`
    Level: integration
    Test intent: Given `/inbox` is showing its list and the dialog list is open, When both Semua tabs exist, Then the dialog Semua tab id is `bell-tab-all` and that id is unique, its `aria-controls` points at a node inside the dialog, and that node's `aria-labelledby` is `bell-tab-all`. The page Semua tab stays `inbox-tab-all` and labels `inbox-filter-panel`. Each Semua tab's `aria-controls` value matches exactly one element in the document. A lookup scoped to each surface still passes while both panels use `inbox-filter-panel` if the dialog node comes first
    Exercise through: `InboxPage` plus the dialog
    Test doubles: api mock and `useBoard`. Do not mock the filter tabs
    Expected RED: both Semua tabs set `aria-controls` to `inbox-filter-panel`, so that id matches two elements in the document
14. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.integration.test.tsx -t tab.ids`
15. Give the dialog `panelId="bell-filter-panel"` and keep `idPrefix="bell"`. The page keeps `panelId="inbox-filter-panel"`. Run the same command and verify PASS. Refactor while green.

16. Write the page-independence test. This is not a RED cycle.
    Test file: `client/src/features/notifications/NotificationBellPopover.integration.test.tsx`
    Level: integration
    Test intent: Click the page's Sebutan tab, open notification 15 on the page, then open the bell. The dialog is on Semua with nothing selected, and the page still shows the Sebutan detail for notification 15
    Exercise through: `InboxPage` local state plus the dialog. The clicks are part of the test, not a later product step
    Test doubles: api mock with notification 15 type mentioned. `markNotificationAsRead`, `listCardComments`, and `getWorkspaceMembers` resolve. `useBoard` mock. Keep `react-router` real. Do not lift the page filter into context. A missing comment or mark-read double is not evidence that the surfaces are coupled
    Expected RED: not applicable. The first run passes. After T4, `InboxPage` already keeps its filter and selection locally, and the dialog opens on Semua without writing that state. A failure means a T5 edit coupled the two surfaces. There is no product change that turns this test from red to green
17. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.integration.test.tsx -t page.filter`. The report shows 1 passed for that token. Zero tests is a failed gate.
18. If it passes, leave both surfaces local. If it fails, remove the coupling. Do not add a shared filter field.

19. Write failing test for: Presses inside the dialog do not close it
    Test file: `client/src/features/notifications/NotificationBellPopover.integration.test.tsx`
    Level: integration
    Test intent: Given the dialog is open on a list row and, in a second case, on a detail composer, When `mousedown` fires on the row and on the textarea, Then the dialog stays open. Earlier tasks use `fireEvent.click`, which does not fire `mousedown`, so a listener that closes on every press still passes those tests
    Exercise through: the open dialog
    Test doubles: api mock. Stub `EventSource` if this file does not already. Do not mock the row or `CommentComposer`
    Expected RED: step 3 closes on every document `mousedown`, including a press on the row and on the textarea
20. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.integration.test.tsx -t inside.press`
21. Ignore a press whose `composedPath()` includes the dialog. Run the same command and verify PASS. Refactor while green.

22. Write the mention-option press test. This is not a RED cycle.
    Test file: `client/src/features/notifications/NotificationBellPopover.integration.test.tsx`
    Level: integration
    Test intent: Given the mention list is open, add a native `mousedown` listener on the option that calls `option.remove()` and does not call `stopPropagation`. Register it on the option so it runs before the document bubble listener. Then fire `mousedown` on the option. The dialog stays open. Do not treat `MentionPicker`'s React `onMouseDown` as the detach. `fireEvent` runs inside `act` (`@testing-library/react` 16.3.2 `pure.js`), and React 18.3.1 defers that commit until `act` returns (`react-dom.development.js` around the act flush), so the option is still mounted when the document listener runs. A `contains(target)` check therefore stays true unless the test removes the node itself
    Exercise through: the real `MentionPicker` inside the dialog
    Test doubles: `listCardComments` resolves and `getWorkspaceMembers` returns one member. Do not mock `MentionPicker`
    Expected RED: not applicable after step 21. `composedPath()` still includes the dialog after that native remove, so the first run passes. A failure means the inside check is `contains(target)` or absent: the removed option is outside, and the dialog closes. A test that only waits for React to detach the option does not reach this failure in jsdom
23. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.integration.test.tsx -t mention.pick`. The report shows 1 passed for that token. Zero tests is a failed gate.
24. If it passes, keep the `composedPath()` check from step 21. If it fails, count the press as inside when `composedPath()` includes the dialog. Do not add a capture-phase listener. Re-run until PASS. Refactor while green.

25. Write the outside-reopen test. This is not a RED cycle.
    Test file: `client/src/features/notifications/NotificationBellPopover.integration.test.tsx`
    Level: integration
    Test intent: Given detail for notification 42 was opened from Belum dibaca, When `mousedown` fires outside the dialog, Then the dialog closes. When the bell opens again, Then Semua is selected and notification 42 is not current
    Exercise through: the popover and an outside node
    Test doubles: api mock for notification 42
    Expected RED: not applicable. Task 4 step 36 clears the filter and the selected id on every close, and this outside listener must call that same close. The first run passes. A failure means the listener hides the dialog without that clear, and the values still live on the mounted popover, so the next open is still the Belum dibaca detail. If those values lived in a child that unmounted, the first run also passes. Do not move them onto the popover to create a failure
26. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.integration.test.tsx -t reopen.outside`. The report shows 1 passed for that token. Zero tests is a failed gate.
27. If it passes, do not add a second clear. If it fails, route the outside close through the Task 4 clear. Re-run until PASS. Refactor while green.

28. Write the workspace-reopen test. This is not a RED cycle.
    Test file: `client/src/features/notifications/NotificationBellPopover.integration.test.tsx`
    Level: integration
    Test intent: Given detail for notification 42 was opened from Belum dibaca in workspace 3, When `activeWorkspaceId` becomes 8, Then the dialog closes. When the bell opens in workspace 8, Then the Semua tab is selected and notification 42 is not current. The workspace 8 list includes a different notification and omits 42. Absence of 42 is not the proof: `notifications.find` already yields nothing for a missing id. The proof is that Semua is selected rather than Belum dibaca
    Exercise through: the mocked `useWorkspace` and the real provider
    Test doubles: the mutable `useWorkspace` mock. The workspace 8 list resolves one other notification and omits 42
    Expected RED: not applicable. Step 6 closes on the id change, and Task 4 step 36 clears the filter and the selection on that close. The first run passes. A failure means the workspace close skips that clear, so the next open is still on Belum dibaca
29. Run test — verify PASS: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.integration.test.tsx -t reopen.workspace`. The report shows 1 passed for that token. Zero tests is a failed gate.
30. If it passes, do not add a second clear. If it fails, use the Task 4 clear when the workspace id changes. Re-run until PASS. Refactor while green.

31. Write failing test for: Bell press closes without reopening
    Test file: `client/src/features/notifications/NotificationBellPopover.integration.test.tsx`
    Level: integration
    Test intent: Given the dialog is open, When `mousedown` and then `click` fire on the bell, Then the dialog stays closed and focus is the bell. A `mousedown` listener that closes, followed by the click handler that toggles, would reopen it
    Exercise through: the bell button
    Test doubles: api mock
    Expected RED: step 3 closes on the bell `mousedown`, and the click handler then toggles the dialog open. Step 21 ignores the dialog only, so a press on the bell is still outside that check
32. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/NotificationBellPopover.integration.test.tsx -t bell.press`
33. Ignore `mousedown` on the bell, and let the click handler own the toggle. Run the same command and verify PASS. Refactor while green.

34. Run the existing regressions: `npm run test --workspace=client -- src/layout/sidebar/Sidebar.test.tsx` and `npm run test --workspace=client -- src/pages/InboxPage.test.tsx`. Both must pass without edits to those sources.
35. Commit: `git commit -m "feat(notifications): dismiss the bell popover without leaving the inbox page behind"`

## REFERENCES LOADED

Spec outside-press, workspace, mark-all, tab-id, page-selection, and sidebar scenarios.
`client/src/shared/ImageUploadPopover.tsx` — `mousedown` closes and does not `preventDefault`. Its test uses `fireEvent.mouseDown`.
`client/src/shared/useAnchoredPopover.ts` — do not call it. Its Escape listener is capture-phase and stops the event. Copy only the outside-`mousedown` idea: close, and do not `preventDefault` or `stopPropagation`.
`client/src/layout/sidebar/navItems.ts` — `KANBAN_NAV` includes `/inbox` labeled Inbox.
`client/src/layout/AppLayout.test.tsx` — sidebar is mocked, so it cannot prove this click.
`client/src/features/notifications/useNotifications.ts` — `markAllAsRead` updates the shared snapshot. The hook constructs `EventSource`, and `loadMore` calls `getNotifications` with `{ cursor, limit: 50 }`.
`client/src/features/comments/MentionPicker.tsx` — an option's `onMouseDown` calls `preventDefault` and `onChoose`, which removes the option.
`client/src/shared/WorkspaceContext.tsx` — `WorkspaceProvider` calls `api.getWorkspaces`, `api.getSettings`, `api.ticketIntake`, and `api.focus`.
`client/src/pages/InboxPage.tsx` — the list panel's `aria-labelledby` is `inboxTabId(filter)`.
`client/src/pages/InboxPage.test.tsx` — mocks `react-router`. Do not copy that mock into the integration file.
`@testing-library/react` 16.3.2 — `fireEvent`. user-event is not installed; Context7 had no matching user-event result. The `defaultPrevented` assertion is the jsdom stand-in for "the following browser click is not cancelled."
`react-router` 7.18.2 — a `Link` click updates `MemoryRouter` location.

## WHY THIS APPROACH

Complexity: standard
Justification: These scenarios are true only when the popover, the page, the router, and the workspace id collaborate. One integration file owns that harness. The `[test-risk]` marker records the jsdom click-through limit and the provider boundary.

## SANDWICH CONTEXT

[CRITICAL: Do not mock NotificationsProvider, InboxPage, or the popover in this harness. Do not edit navItems.ts or InboxPage.tsx.]
You are proving dismiss and shared snapshot behavior.
Spec: `docs/pocket/spec/2026-12-09-notification-bell-popover/bell-popover.md`
Design decision: Option A. Outside dismiss matches the `mousedown` idea in `ImageUploadPopover`: close without `preventDefault`. Do not call `useAnchoredPopover`; its Escape listener is capture-phase.
Files in scope: `NotificationBellPopover.tsx`, `NotificationBellPopover.integration.test.tsx`, and `NotificationBellList.tsx` or `bellDetailState.ts` if an earlier task extracted the panel id, the list, or the close reset there.
Available after: T4 detail dialog.
Architecture rule: one shared `NotificationsContext`. No new API.
[RESTATE: Do not mock NotificationsProvider, InboxPage, or the popover in this harness. Do not edit navItems.ts or InboxPage.tsx.]

## DELIVERABLE

Given the dialog is open on `/my-work`, When the sidebar Inbox link is pressed, Then the dialog closes, the path becomes `/inbox`, and focus is not on the bell
Given the dialog is open in workspace 3, When the workspace becomes 8, Then the dialog closes
Given the dialog is open, When `activeWorkspaceId` becomes null, Then the dialog closes and a later activation shows no list
Given the page and dialog are both open, When mark-all runs in the dialog, Then the badge hides and the page rows are read
Given both surfaces are mounted, When both Semua tabs exist, Then the dialog tab id is `bell-tab-all` and unique, its `aria-controls` points at a node inside the dialog, and that node's `aria-labelledby` is `bell-tab-all`. Each Semua tab's `aria-controls` id matches exactly one element in the document. The page tab stays `inbox-tab-all`
Given `/inbox` is on Sebutan with notification 15 selected, When the dialog opens, Then the page selection is unchanged
Given the dialog is open, When mousedown fires on a row and on the composer textarea, Then the dialog stays open
Given a mention option is open inside the dialog, When a native mousedown listener removes that option before the event reaches document, Then the dialog stays open
Given detail for notification 42 opened from Belum dibaca, When an outside mousedown closes the dialog and the bell opens it again, Then Semua is shown and notification 42 is not current
Given detail for notification 42 was opened from Belum dibaca in workspace 3, When the workspace becomes 8 and the dialog is opened again, Then Semua is selected and notification 42 is not current
Given the dialog is open, When mousedown then click fires on the bell, Then the dialog stays closed and focus is on the bell
Given the sidebar Inbox item, When its existing tests run, Then `/inbox` still renders the full page

Format: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED

## QUALITY BAR

Must-have:
- Outside `mousedown` leaves `defaultPrevented === false`
- The integration link is built from the Inbox entry in `KANBAN_NAV`, not a hard-coded path that can drift from the sidebar
- `Sidebar.test.tsx` and `InboxPage.test.tsx` pass with no source edits in those folders

Must-not-have:
- `user-event` as a new dependency
- A capture-phase listener
- A second notifications fetch client
- Removing or retargeting the sidebar Inbox item
- A toast

Open question risks:
- If product later wants the outside press to swallow the click, this task's outside scenario is wrong → report NEEDS_CONTEXT

Rollback note:
- Revert this commit. List and detail from T3 and T4 remain.

Red flags:
- Proving the outside click only inside the mocked `AppLayout` sidebar → STOP
- Mocking `useNotificationsContext` in the integration file → STOP

## STOP CONDITIONS

Done when: the eleven integration tests pass and the existing sidebar and inbox page suites pass. `page.filter` passes on the first run. `workspace.cleared` passes on the first run because step 6 already closes on any id change. `mention.pick` passes on the first run because step 21 already uses `composedPath()`. `reopen.outside` and `reopen.workspace` pass on the first run because Task 4 step 36 already clears on every close
Uncertain when: mounting real `InboxPage` beside the popover pulls in a provider the harness cannot fake with the page's existing `useBoard` mock
Escalate when: shared read state seems to require a new context field or a server change
