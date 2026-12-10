# EXECUTION PLAN — Notification bell popover

**Date:** 2026-12-09
**Spec:** docs/pocket/spec/2026-12-09-notification-bell-popover/bell-popover.md
**Status:** draft
**Review:** Spec review of Tasks 2–5 approved after the test-strategy audit. Advisory notes from that approval are not applied.
**Total tasks:** 5

---

## Preflight

Codebase scanned: `client/src/layout/AppHeader.tsx`, `AppLayout.test.tsx`, `client/src/features/notifications/`, `client/src/pages/InboxPage.tsx`, `InboxPage.test.tsx`, `client/src/shared/popoverPlacement.ts`, `ImageUploadPopover.tsx` and its test, `client/src/layout/sidebar/navItems.ts`, `Sidebar.test.tsx`. Recent header commits are star and icon-tile work; inbox comment-thread work is `4714199b` and `d3360e9c`.

Test framework: Vitest 4.1.10 and `@testing-library/react` 16.3.2, jsdom, `fireEvent`. Client has no `@testing-library/user-event`. Run from the repo root with Node 22 (`.nvmrc`): `npm run test --workspace=client -- <workspace-relative-path>`. Do not pass a quoted multi-word `-t` filter; npm strips the quotes. Vitest 4.1.10 compiles `-t` as a case-sensitive regular expression. Put the token in the test name exactly: `bell.opens` does not match `Bell opens`. A token that matches nothing can exit 0. `load.more` also matches `load.more.error`; the success token is `load.more.next`.

File conventions: notification UI lives in `client/src/features/notifications` and is exported from `index.ts`. `AppHeader` already imports `useNotificationsContext` from that barrel. New `.tsx` files stay at or under 300 lines. `InboxPage.tsx` is 294 lines; this plan does not edit it. `useNotifications.ts` is 219 lines and already applies SSE. Tests may exceed 300 lines.

Existing helpers: `computePopoverPosition` (right align, viewport clamp), `ImageUploadPopover` outside-`mousedown` without `preventDefault`, `inboxTabId`, `InboxFilterTabs`, `InboxDetailPane`, `InboxNotificationItem`, `INBOX_EMPTY_COPY`, `NotificationsProvider`. `useNotifications.test.ts` already stubs `EventSource` and `api.markAllNotificationsAsRead` / `notification.created`.

Library docs checked:
- `react-router` 7.18.2, Context7 `/remix-run/react-router` (docs served from 7.18.7): `MemoryRouter` takes `initialEntries`; `useLocation()` returns the current location. A control that is not a `Link` or `navigate()` call does not change that location.
- `@testing-library/react` 16.3.2 is the installed renderer. Context7 user-event query returned no match, and the client does not depend on user-event. Outside-press tests use `fireEvent`, matching `ImageUploadPopover.test.tsx`. jsdom does not turn `mousedown` into `click`, so a test must also assert the outside `mousedown` is not `defaultPrevented` and is not stopped. That is the part which, in a browser, lets the following click reach the link.
- No new popover library. Radix was rejected in the spec.

Unverified: user-event's click sequence. The plan does not depend on it.

---

## Execution Overview

### Recommended Order

```
T1 → T2 → T3 → T4 → T5
```

> Dependency order above is **recommended** — pocket skill enforces actual parallelism and sequencing based on its routing logic.

### Parallelizable Groups

None. T3, T4, and T5 edit `NotificationBellPopover.tsx`. They stay sequential so two implementers do not write the same file.

### Constraints Reminder

**Architecture:** Popover component and shared inbox tweaks stay in `client/src/features/notifications`, exported through `index.ts`. The header may import that barrel. Do not add a popover dependency. Do not edit server routes, chat, board routing, or `InboxPage`'s `/board?card=` navigation.
**Out-of-scope:** Inbox-as-chat, removing sidebar Inbox or `InboxPage`, teaching the board to read `?card=`, new notification APIs or toasts, focus-mode chrome.
**Assumptions at risk:** A fresh open resets to Semua. Outside `mousedown` must not cancel the following click. The first Escape closes an open mention list. The shared unread row becomes opaque on `/inbox` too.
**Sequencing:** Dependency order is recommended. T2 cannot render filters until T1's id prefix exists. T4's detail cannot mount until T2's dialog exists. Fresh-open reset is a T4 cycle because T3 has no selected notification. T2 leaves the dialog tabs on `panelId="inbox-filter-panel"` so T5's unique-panel test is actually red.

### File Structure Map

```
Rule: Unread row fill is opaque
  Modify: client/src/features/notifications/InboxNotificationItem.tsx
  Test:   client/src/features/notifications/inboxSurface.test.tsx  (created by: T1)

Rule: Tab ids are unique per surface
  Modify: client/src/features/notifications/InboxFilterTabs.tsx
  Modify: client/src/features/notifications/index.ts
  Test:   client/src/features/notifications/inboxSurface.test.tsx  (created by: T1)
  Test:   client/src/features/notifications/NotificationBellPopover.integration.test.tsx  (created by: T5)

Rule: Kembali is visible at every width in the popover
  Modify: client/src/features/notifications/InboxDetailPane.tsx
  Test:   client/src/features/notifications/inboxSurface.test.tsx  (created by: T1)

Rule: Bell toggles and does not navigate
  Create: client/src/features/notifications/NotificationBellPopover.tsx  (created by: T2)
  Modify: client/src/layout/AppHeader.tsx
  Modify: client/src/features/notifications/index.ts
  Test:   client/src/features/notifications/NotificationBellPopover.test.tsx  (created by: T2)
  Test:   client/src/layout/AppLayout.test.tsx
  Do not modify: client/src/shared/useAnchoredPopover.ts
  Do not call `useAnchoredPopover` from the popover. Its Escape listener is capture-phase.

Rule: Fresh open resets to Semua
  Modify: client/src/features/notifications/NotificationBellPopover.tsx
  Test:   client/src/features/notifications/NotificationBellPopover.test.tsx

Rule: Live create and branded panel
  Modify: client/src/features/notifications/NotificationBellPopover.tsx
  Test:   client/src/features/notifications/NotificationBellPopover.test.tsx

Rule: List capabilities and empty board action
  Modify: client/src/features/notifications/NotificationBellPopover.tsx
  Create: client/src/features/notifications/NotificationBellList.tsx  (created by: T2 if the shell exceeds 300 lines, otherwise by T3 if the list body would exceed 300 lines)
  Test:   client/src/features/notifications/NotificationBellPopover.test.tsx

Rule: Detail, back, deleted source, mention thread, failed mark-read, card and board routes, fresh reopen
  Modify: client/src/features/notifications/NotificationBellPopover.tsx
  Create: client/src/features/notifications/bellDetailState.ts  (created by: T4 only if the popover would exceed 300 lines)
  Test:   client/src/features/notifications/NotificationBellPopover.test.tsx

Rule: Outside press still activates Inbox; workspace switch closes the dialog
  Modify: client/src/features/notifications/NotificationBellPopover.tsx
  Test:   client/src/features/notifications/NotificationBellPopover.integration.test.tsx  (created by: T5)

Rule: Shared snapshot with the inbox page, and the page keeps its own filter
  Test:   client/src/features/notifications/NotificationBellPopover.integration.test.tsx

Rule: Badge and accessible name
  Modify: client/src/layout/AppHeader.tsx
  Test:   client/src/layout/AppLayout.test.tsx
  Test:   client/src/features/notifications/NotificationBellPopover.test.tsx

Rule: Sidebar Inbox and /inbox remain
  Test:   client/src/layout/sidebar/Sidebar.test.tsx  (existing; no source edit)
  Test:   client/src/pages/InboxPage.test.tsx  (existing; no source edit)
```

---

## Pocket Packets

---

### Task 1: Prepare shared inbox pieces for a second surface [prereq]

## OBJECTIVE

Add the three shared-inbox changes the popover needs, without rendering the popover. `inboxTabId(filter, prefix?)` keeps today's `inbox-tab-${filter}` when the prefix is omitted, and returns `${prefix}-tab-${filter}` when a prefix is passed. `InboxFilterTabs` gains an optional `idPrefix` and passes it into `inboxTabId`. `InboxDetailPane` gains `showBack?: boolean`; when true, **Kembali** does not have `md:hidden`. When omitted, the page button keeps `md:hidden`. `InboxNotificationItem` unread rows use opaque `bg-primary-100` and `hover:bg-primary-200`, not `bg-primary-100/40` or `hover:bg-primary-100/70`.

Do not edit `InboxPage.tsx`. The page keeps the default tab ids and the hidden desktop back button.

Steps:
1. Write failing test for: Unread row fill is opaque
   Test file: `client/src/features/notifications/inboxSurface.test.tsx`
   Level: unit
   Test intent: Given an unread notification whose source is not deleted, When `InboxNotificationItem` renders, Then the row button class contains `bg-primary-100`, contains `hover:bg-primary-200`, and contains neither `bg-primary-100/40` nor `hover:bg-primary-100/70`
   Exercise through: `InboxNotificationItem`
   Test doubles: none
   Expected RED: the row still uses the translucent `primary-100/40` wash
2. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/inboxSurface.test.tsx -t opaque.row`
3. Change the unread row classes. Run the same command and verify PASS. Refactor while green.

4. Write failing test for: Tab ids accept a surface prefix
   Test file: `client/src/features/notifications/inboxSurface.test.tsx`
   Level: unit
   Test intent: Given two `InboxFilterTabs` with `idPrefix` omitted and `idPrefix="bell"`, When both render, Then the first Semua tab id is `inbox-tab-all` and the second is `bell-tab-all`, and those ids differ
   Exercise through: `InboxFilterTabs` and `inboxTabId`
   Test doubles: none
   Expected RED: `inboxTabId` accepts one argument, so a prefix cannot change the id
5. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/inboxSurface.test.tsx -t tab.prefix`
6. Add the optional prefix. Run the same command and verify PASS. Refactor while green.

7. Write failing test for: Popover back button is not desktop-hidden
   Test file: `client/src/features/notifications/inboxSurface.test.tsx`
   Level: unit
   Test intent: Given `InboxDetailPane` with `showBack` true and a card_assigned notification, When it renders, Then a button named Kembali is present and its class does not contain `md:hidden`. Given `showBack` omitted, When it renders, Then Kembali's class contains `md:hidden`
   Exercise through: `InboxDetailPane`
   Test doubles: mock `useBoard` to `{ refreshTick: 0 }` the way `InboxPage.test.tsx` does. Do not mock `InboxDetailPane`
   Expected RED: `showBack` does not exist and Kembali always includes `md:hidden`
8. Run test — verify FAIL: `npm run test --workspace=client -- src/features/notifications/inboxSurface.test.tsx -t show.back`
9. Add `showBack`. Run the same command and verify PASS. Refactor while green.
10. Run the existing page suite with no source edit: `npm run test --workspace=client -- src/pages/InboxPage.test.tsx`. It must pass, including the assertion that **Buka kartu** navigates to `/board?card=99`.
11. Commit: `git commit -m "refactor(notifications): prepare inbox rows and tabs for a second surface"`

## REFERENCES LOADED

`docs/pocket/spec/2026-12-09-notification-bell-popover/bell-popover.md` — rules for opaque rows, unique tab ids, and Kembali at 1280px.
`client/src/features/notifications/InboxNotificationItem.tsx` — unread class `bg-primary-100/40`.
`client/src/features/notifications/InboxFilterTabs.tsx` — `inboxTabId` and `InboxFilterTabs`.
`client/src/features/notifications/InboxDetailPane.tsx` — back button `md:hidden`.
`client/src/pages/InboxPage.test.tsx` — `useBoard` mock shape. Do not copy its router mock into this unit file.
`docs/pocket/rule/creative-brief.md` — no alpha behind text. `primary-100` and `primary-200` are opaque tokens.

## WHY THIS APPROACH

Complexity: standard
Justification: Three small APIs in one feature module. They are independently testable and the later popover must not invent a second row, tab id, or back button.

## SANDWICH CONTEXT

[CRITICAL: Do not edit InboxPage.tsx, server routes, chat, or board routing.]
You are preparing shared notification pieces for the bell popover.
Spec: `docs/pocket/spec/2026-12-09-notification-bell-popover/bell-popover.md`
Design decision: Option A, reuse the inbox components.
Files in scope: `InboxNotificationItem.tsx`, `InboxFilterTabs.tsx`, `InboxDetailPane.tsx`, `inboxSurface.test.tsx`, and `index.ts` only if an export is missing.
Available after: none (prereq)
Architecture rule: public types stay on the feature barrel. No new dependency.
[RESTATE: Do not edit InboxPage.tsx, server routes, chat, or board routing.]

## DELIVERABLE

Given an unread row, When it renders, Then its fill is opaque `primary-100` and its hover fill is opaque `primary-200`
Given two filter tablists, When one passes `idPrefix="bell"`, Then its Semua id is `bell-tab-all` and the other remains `inbox-tab-all`
Given `showBack`, When the detail renders, Then Kembali has no `md:hidden` class
Given `showBack` omitted, When the detail renders, Then Kembali keeps `md:hidden`

Format: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED

## QUALITY BAR

Must-have:
- Default `inboxTabId(filter)` stays `inbox-tab-${filter}` so current page tests keep passing
- `npm run test --workspace=client -- src/pages/InboxPage.test.tsx` still passes

Must-not-have:
- A popover component
- An edit to `InboxPage.tsx` or its `/board?card=` navigation
- A new dependency
- A toast or API change

Open question risks:
- Opaque row classes also change `/inbox` → if the product must keep the translucent wash on the page, report NEEDS_CONTEXT

Rollback note:
- Revert this commit. No migration.

Red flags:
- Work outside the listed files → DONE_WITH_CONCERNS
- Changing the page's card query → STOP

## STOP CONDITIONS

Done when: the three new tests pass and step 10's `InboxPage.test.tsx` run still passes
Uncertain when: the page tests assert the old translucent class
Escalate when: the only way to show Kembali is a viewport hack or a board-route change

---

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

---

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

---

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

---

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

---

## Plan Summary

| Task | Name | Depends | Complexity | Key Verification |
|------|------|---------|------------|------------------|
| T1 | Prepare shared inbox pieces | prereq | standard | Opaque row, tab prefix, `showBack` |
| T2 | Header bell toggles the list | T1 | standard | Path unchanged, button name, SSE create, no workspace |
| T3 | List states in the popover | T2 | standard | Skeleton, empty title, cursor load more, close while already on `/board` |
| T4 | Detail inside the popover | T3 | standard | `/board/card/7`, skip already-read, attachment stays, reopen after Escape and bell |
| T5 | Dismiss and shared snapshot | T4 | standard | Outside link navigates, inside press stays, mention option stays, reopen after outside and workspace |
