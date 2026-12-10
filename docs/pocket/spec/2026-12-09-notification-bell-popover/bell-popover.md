# Notification bell popover

**Date:** 2026-12-09
**Status:** draft
**Author:** brainstorm session
**Spec path:** docs/pocket/spec/2026-12-09-notification-bell-popover/bell-popover.md

---

## Summary

The header bell stops navigating to `/inbox` and instead toggles a notification popover. The popover shows the current inbox list, then replaces that list with the existing detail when a row is activated. The `/inbox` page and the sidebar Inbox item stay, so the notification UI can later live only in the popover when that page becomes chat.

---

## Context

### Current State

`AppHeader` renders the bell as a `Link` to `/inbox` (`InboxLink` in `client/src/layout/AppHeader.tsx`). The badge is hidden while loading or when `unreadCount` is 0, and shows `9+` above 9. `client/src/layout/AppLayout.test.tsx` asserts that this control is a link.

`NotificationsProvider` wraps the app layout. `useNotifications` loads `GET` notifications, pages with a cursor, and applies SSE `notification.created`, `notification.read`, and `notifications.read-all`. Mark-read and mark-all are optimistic; a failed write calls `retry()`, which refetches. `workspaceId === null` skips the fetch and the stream.

`InboxPage` is a two-pane reader. Below the `md` breakpoint the detail replaces the list. `InboxDetailPane` hides **Kembali** at `md` and above (`md:hidden`) because the desktop page shows both panes. Row activation marks a notification read unless `sourceDeleted` is true or `readAt` is already set. Comment, mention, and reply details include `CommentsSection` when the card still exists. **Buka kartu** currently calls `navigate(`/board?card=${cardId}`)`. The board does not read that query. The card panel is the child route `/board/card/:cardId` (`client/src/App.tsx`, `BoardPageSurface`).

`CommentComposer` consumes Escape only while its mention list is open (`options.length > 0`), and then stops the event so a parent surface does not close. Unread rows use `bg-primary-100/40`, which puts text on a translucent wash.

The client has no Radix, Floating UI, or other popover package. `computePopoverPosition` and `ImageUploadPopover` already implement anchored placement and outside-`mousedown` dismiss without cancelling the following click. `ImageUploadPopover` also listens for Escape in the capture phase; this popover must not copy that part.

### Problem / Motivation

The bell is the notification entry point, but it navigates to a page that is reserved to become chat. Notifications need a surface that can hold the full list and detail without that route.

### Related Areas

- `client/src/layout/AppHeader.tsx`, `client/src/layout/AppLayout.test.tsx`
- `client/src/features/notifications/` (`InboxPage` composition, detail, filters, rows, context)
- `client/src/pages/InboxPage.tsx` (stays; its `?card=` navigation is not changed)
- `client/src/features/comments/CommentComposer.tsx`
- `client/src/shared/popoverPlacement.ts`, `client/src/shared/ImageUploadPopover.tsx`
- `docs/pocket/rule/creative-brief.md`
- Sidebar `/inbox` in `client/src/layout/sidebar/navItems.ts`

---

## Scope

### In-Scope

- Header bell toggles a popover and does not itself change the route.
- Popover list: filters Semua / Belum dibaca / Sebutan, day groups, mark all, load more, skeleton, load error and retry, load-more error, empty states.
- Row activation replaces the list with the existing detail. **Kembali** is visible at every viewport width and restores the same filter.
- **Buka kartu** goes to `/board/card/<cardId>` and closes the popover. **Buka board** (welcome detail and empty state) goes to `/board` and closes the popover.
- Dismiss: Escape (after the mention list), outside pointer down without cancelling the underlying click, and activating the bell again.
- Shared `NotificationsContext` with the inbox page. Unique tab ids when both are mounted.
- Brand surface: opaque white, `rounded-xl` (24px), `shadow-lg`, `primary-600` focus ring. Unread rows use an opaque fill.
- Notification UI stays in `client/src/features/notifications`.

### Out-of-Scope

- Turning `/inbox` into chat, and any change to the chat module.
- Removing the sidebar Inbox item or the `/inbox` page.
- Changing `InboxPage`'s existing `navigate(`/board?card=`)` call, and any board routing change to honor `?card=`.
- New notification types, APIs, or schema.
- Focus mode chrome. That route already renders no header.
- A new toast for mark-read or mark-all failure.

---

## Architecture Constraints

- Layers this work may touch: `client/src/layout/AppHeader.tsx` and its tests, `client/src/features/notifications/` and inbox row/detail/filter components those tests cover, `client/src/pages/InboxPage.test.tsx` only if a shared row class assertion changes.
- Layers this work must not touch: server notification routes, chat, board route matching, board/tracker mutation paths.
- Patterns: public feature API through `features/notifications/index.ts`. Layout may import that barrel; `AppHeader` already imports `useNotificationsContext` from it. New `.tsx` files stay at or under 300 lines. Reuse `NotificationsContext`, inbox list/detail components, and `computePopoverPosition`. Do not add a popover library.
- Creative brief: text-bearing surfaces are opaque white; popovers use `shadow-lg`; focus ring is `primary-600`. Tokens live in `client/src/index.css` (`--radius-xl: 24px`, `--shadow-lg`).
- Architecture validation result: PASS

### Validation Evidence

Context7 was not available (MCP handshake failed). External behavior was checked from vendor docs on 2026-12-09.

| Claim or constraint | Codebase evidence | External source | Result and finding |
|---|---|---|---|
| Bell is a link to `/inbox` and tests require that link | `InboxLink` in `client/src/layout/AppHeader.tsx`; `AppLayout.test.tsx` "links to Inbox..." | not applicable | PASS — the bell control and those assertions must change |
| List, detail, mark-read, and SSE already exist and are shared through context | `InboxPage.tsx`, `useNotifications.ts`, `NotificationsContext` | not applicable | PASS — popover reuses them; no new API |
| Card panel route is `/board/card/:cardId`; `?card=` is unread | `App.tsx` child route `card/:cardId`; `BoardPageSurface` `useMatch("/board/card/:cardId")` and `navigate(`/board/card/${card.id}`)`; `InboxPage` still navigates to `?card=` | not applicable | PASS — popover uses the child route; page query stays out of scope |
| Desktop detail hides Kembali | `InboxDetailPane.tsx` back button class includes `md:hidden` | not applicable | PASS — popover needs an explicit always-visible back control |
| Tab ids collide if two inboxes mount | `inboxTabId` returns `inbox-tab-${filter}` | not applicable | PASS — each surface needs its own prefix |
| Unread row wash violates the brief | `InboxNotificationItem.tsx` `bg-primary-100/40`; brief "no glass/alpha behind text"; `primary-100` is opaque | creative brief, repo | PASS — shared row uses opaque `bg-primary-100`, hover `bg-primary-200` |
| Mention list owns the first Escape | `CommentComposer.tsx` `open = options.length > 0`; Escape `stopPropagation` only in that branch | not applicable | PASS — dialog Escape listener is bubble-phase, not capture |
| Outside press must still activate the target | `ImageUploadPopover.tsx` `mousedown` calls `onClose` and does not `preventDefault` | not applicable | PASS — copy that dismiss contract, not the capture-phase Escape listener |
| Layout may render a notifications feature component | `AppHeader.tsx` already imports `useNotificationsContext` from `features/notifications` | not applicable | PASS — popover component is exported from that barrel |
| No installed client popover library | `client/package.json` has no Radix, Floating UI, or Base UI. `camel-lottie` Radix packages are a separate workspace | Radix Popover docs, https://www.radix-ui.com/primitives/docs/components/popover, fetched 2026-12-09. Non-modal is the default (`modal` defaults to `false`). `onEscapeKeyDown` and `onPointerDownOutside` can cancel dismissal. Dismissable Layer `disableOutsidePointerEvents` defaults to `false`, so an outside press is not forced into a second click (https://github.com/radix-ui/primitives/blob/dae8ef4920b45f736e2574abf23676efab103645/packages/react/dismissable-layer/src/DismissableLayer.tsx). | PASS — library option is viable but not adopted; see Design Decision |
| Native modal dialog fails the outside-activation scenario | `GlobalSearch.tsx` uses `<dialog>` and `showModal()`, which makes the rest of the page inert | MDN popover attribute, updated 2026-11-12, https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/popover. Documents light dismiss, not click-through. | PASS for rejection — `showModal()` fails the sidebar scenario. `popover="auto"` click-through is UNVERIFIED and is not part of the chosen design |
| No schema or rollout flag | UI-only; `/inbox` remains | not applicable | PASS — rollback is reverting the client change |

---

## Dependencies

### Existing (to leverage)

- React 18 and react-router 7 — bell button, `/board/card/:cardId`, `/board`
- `NotificationsContext` / `useNotifications` — list, paging, mark-read, SSE
- Inbox list, filter, detail, and empty-state components
- `computePopoverPosition` — keep a 360px panel inside the viewport, aligned to the bell's right edge
- Creative-brief tokens in `client/src/index.css`

### New (proposed)

none. A popover library is the commodity alternative and is rejected in the design decision. Placement and outside-dismiss already exist in the client. This is not a crypto, auth, parsing, retry, date, or validation problem.

---

## Stories + Scenarios

### Story: Read notifications from the header

> As a signed-in workspace member, I want the header bell to open my notifications in a popover, so that the notification surface can later live entirely there when the inbox page becomes chat.

**Rule 1: The bell toggles a popover and does not navigate.**
- On `/my-work`, activate the bell → path stays `/my-work`, dialog opens on Semua.
- Activate the open bell → dialog closes, focus returns to the bell.

```gherkin
Scenario: Bell opens the list without navigation
  Given a member on /my-work with workspace 3 and 2 unread notifications
  When they activate the header bell
  Then the path stays /my-work
  And a dialog named Notifikasi is open on filter Semua
  And focus is inside the dialog
  And the bell aria-expanded is true

Scenario: Activating the open bell closes it
  Given the Notifikasi dialog is open on /board
  When they activate the bell again
  Then the dialog is gone
  And the path stays /board
  And focus returns to the bell
```

**Rule 2: A fresh open always starts at the Semua list.**
- Close from a detail, open again → Semua list, nothing selected.
- The inbox page keeps its own filter and selection.

```gherkin
Scenario: Reopen resets to the list
  Given the dialog is showing detail for notification 42
  When they press Escape
  Then the dialog closes, the path is unchanged, and focus is on the bell
  When they open the bell again
  Then the list is shown with filter Semua and notification 42 is not preselected

Scenario: Page selection stays independent
  Given /inbox is on filter Sebutan with notification 15 selected
  When the bell opens the dialog on Semua with nothing selected
  Then the page remains on Sebutan with notification 15 still selected
```

**Rule 3: The list keeps today's inbox capabilities.**
- Load error shows the existing alert and **Coba lagi**.
- Zero notifications shows "Inbox kamu kosong" and **Buka board**.
- Filter Belum dibaca with only read items shows "Tidak ada yang belum dibaca".
- Both surfaces mounted: each tab's `aria-controls` points at that surface's own panel.

```gherkin
Scenario: Load failure can be retried
  Given getNotifications failed and loadError is true
  When the dialog is open
  Then it shows "Notifikasi gagal dimuat. Periksa koneksi dan coba lagi." and Coba lagi
  When the retry succeeds with one notification
  Then that notification is shown in the list

Scenario: Empty inbox action opens the board
  Given notifications is empty and loadError is false
  When they activate Buka board in the empty state
  Then the path is /board
  And the dialog is closed

Scenario: Filter empty copy
  Given two read notifications and filter Belum dibaca
  When the list is shown
  Then the title is "Tidak ada yang belum dibaca"

Scenario: Tab ids are unique per surface
  Given /inbox is showing its list and the Notifikasi list is open
  When both Semua tabs are present
  Then each tab aria-controls points at that surface's own panel
```

**Rule 4: A row opens detail and follows today's read rules.**
- Unread assignment 42, card 7, not deleted → detail, marked read, badge drops by one.
- `sourceDeleted` → "Kartu sudah tidak tersedia", no **Buka kartu**, `readAt` stays null.
- Mention of a live card includes that card's comment thread.
- Failed mark-read uses `retry()`: skeleton while loading, existing load-error alert if the refetch fails, no new toast.

```gherkin
Scenario: Unread assignment opens detail and marks read
  Given notification 42 type card_assigned, cardId 7, readAt null, sourceDeleted false, unreadCount 2
  When they activate that row
  Then the detail replaces the list and shows title, body, and Buka kartu
  And Kembali is visible at a 1280px viewport
  And notification 42 is marked read
  And the badge count is 1

Scenario: Deleted source stays unread and has no card action
  Given notification 9 sourceDeleted true, readAt null, cardId 7
  When they activate that row
  Then the detail shows "Kartu sudah tidak tersedia"
  And there is no Buka kartu control
  And readAt stays null
  And the badge count is unchanged

Scenario: Mention detail keeps the comment thread
  Given notification 15 type mentioned, cardId 4, sourceDeleted false
  When they activate that row
  Then the detail includes the comment thread for card 4

Scenario: Failed mark-read refetches without a new toast
  Given markNotificationAsRead rejects and the following refetch fails
  When a row was activated
  Then the dialog shows the inbox skeleton while loading
  And then the load-error alert
  And no new toast is added
```

**Rule 5: Back returns to the same filter and restores focus.**
- **Kembali** is visible at 1280px.
- If the row is still in the filter, focus returns to it. If it was the only unread row, focus moves to the list and the empty-filter copy shows.

```gherkin
Scenario: Back restores the same filter and row focus
  Given filter Sebutan is active and detail for notification 15 is open
  And notification 15 still matches Sebutan
  When they activate Kembali
  Then the Sebutan list is shown
  And focus is on the notification 15 row
  And the path is unchanged

Scenario: Back from the last unread row focuses the list
  Given the only unread notification was opened from filter Belum dibaca and is now read
  When they activate Kembali
  Then the list shows "Tidak ada yang belum dibaca"
  And focus is on the list
```

**Rule 6: Card and board actions leave the popover on the real route.**
- **Buka kartu** for card 7 from `/tracker` → `/board/card/7`, dialog closed. Board code is unchanged.
- Welcome **Buka board** → `/board`, dialog closed.

```gherkin
Scenario: Open card leaves the popover on the card route
  Given detail for cardId 7 is open while the path is /tracker
  When they activate Buka kartu
  Then the path is /board/card/7
  And the dialog is closed
  And no board code is changed to understand ?card=

Scenario: Welcome notice opens the board
  Given detail for a welcome notification
  When they activate Buka board
  Then the path is /board
  And the dialog is closed
```

**Rule 7: Dismiss keeps the mention list and the underlying click.**
- Escape with the mention list open closes only that list and keeps the draft.
- The next Escape closes the dialog and discards the draft.
- Pointer down on the sidebar Inbox link closes the dialog and the click still navigates to `/inbox`.
- Focus returns to the bell for Escape and for a second bell activation, not when another control takes the click.

```gherkin
Scenario: Escape closes the mention list before the dialog
  Given detail is open and the mention list has one member
  When they press Escape
  Then the mention list closes
  And the dialog stays open
  And the draft text remains
  When they press Escape again
  Then the dialog closes
  And the path is unchanged

Scenario: Outside press on Inbox still navigates
  Given the dialog is open on /my-work
  When the pointer goes down on the sidebar Inbox link and the click completes
  Then the dialog closes
  And the path becomes /inbox
```

**Rule 8: Badge and name stay, without `aria-current`.**
- `unreadCount` 12 → badge `9+`, name "Notifikasi, 12 belum dibaca".
- `unreadCount` 0 → no badge, name "Notifikasi".
- The control is a button. `aria-expanded` follows the dialog. `aria-current` is absent.

```gherkin
Scenario: Badge cap and name
  Given loading is false and unreadCount is 12
  Then the badge text is 9+
  And the bell accessible name is "Notifikasi, 12 belum dibaca"
  Given unreadCount is 0
  Then the badge is absent
  And the accessible name is "Notifikasi"
  And the bell has no aria-current
```

**Rule 9: Both surfaces share one snapshot.**
- Mark all in the dialog updates the page rows and hides the badge.
- An open detail stays open after it is marked read on the Belum dibaca filter.
- If that id leaves the snapshot, the popover returns to the list.
- SSE `notification.created` for id 99 prepends it on the Semua list.

```gherkin
Scenario: Mark all updates the page
  Given /inbox is showing 2 unread rows and the dialog is also open
  When they activate Tandai semua sudah dibaca in the dialog
  Then unreadCount is 0
  And the bell badge is hidden
  And the /inbox rows show as read

Scenario: Read item stays in detail on the unread filter
  Given the only unread notification is open from filter Belum dibaca
  When the mark-read completes
  Then the detail remains open

Scenario: Missing snapshot item returns to the list
  Given detail for notification 42 is open
  When notification 42 is no longer in the snapshot
  Then the list is shown

Scenario: Live create while list is open
  Given the dialog list is open on Semua
  When an SSE notification.created for id 99 arrives
  Then id 99 appears in the list and the badge includes it
```

**Rule 10: Workspace identity closes or blocks the dialog.**
- Switch from workspace 3 to 8 closes it.
- `activeWorkspaceId` becoming null closes it.
- With no workspace, the bell does not open a list.

```gherkin
Scenario: Workspace switch closes the dialog
  Given the dialog is open in workspace 3
  When the active workspace becomes 8
  Then the dialog is closed

Scenario: Clearing the workspace closes the dialog
  Given the dialog is open
  When activeWorkspaceId becomes null
  Then the dialog is closed
  And activating the bell shows no list
```

**Rule 11: The panel matches the creative brief.**
- Opaque white, radius 24px, `shadow-lg`, focus ring `primary-600`.
- Unread row fill is opaque `primary-100`; hover is opaque `primary-200`. Title is not on a translucent wash. The shared row component uses these classes on `/inbox` as well.
- Width 360px, shrunk to the viewport, content scrolls inside the panel.

```gherkin
Scenario: Opaque branded panel
  Given the dialog is open
  Then its surface is opaque white, radius 24px, and shadow-lg
  And a focused control shows the primary-600 focus ring

Scenario: Unread row fill is opaque
  Given an unread row is shown in the dialog
  Then its fill is opaque primary-100
  And its hover fill is opaque primary-200
  And the title is not painted over a translucent wash
```

**Rule 12: The inbox page remains reachable.**

```gherkin
Scenario: Sidebar Inbox still opens the page
  Given the popover behavior above
  When they activate the sidebar Inbox item
  Then the path is /inbox
  And the full inbox page still renders
```

---

## Acceptance Criteria

```
ACCEPTANCE CRITERIA — notification bell popover
Date: 2026-12-09 | Scope confirmed: yes

Rule: Bell toggles and does not navigate
  ✓ Given a member on /my-work, When they activate the bell, Then the path stays /my-work, the Notifikasi dialog opens on Semua, and focus is inside it
  ✓ Given the dialog is open, When they activate the bell again, Then it closes and focus returns to the bell

Rule: Fresh open resets; the page keeps its own selection
  ✓ Given detail was open, When the dialog is closed and opened again, Then Semua is shown and nothing is selected
  ✓ Given /inbox is on Sebutan with notification 15 selected, When the dialog opens, Then the page selection is unchanged

Rule: List capabilities
  ✓ Given loadError, When the dialog is open, Then the existing alert and Coba lagi are shown
  ✓ Given a successful retry, When it returns one notification, Then that row is shown
  ✓ Given an empty list, When they activate Buka board, Then the path is /board and the dialog closes
  ✓ Given only read items on Belum dibaca, When the list is shown, Then the title is "Tidak ada yang belum dibaca"
  ✓ Given both surfaces are mounted, When both Semua tabs exist, Then each aria-controls points at its own panel

Rule: Detail and read state
  ✓ Given unread card_assigned 42 for card 7, When the row is activated at 1280px, Then detail replaces the list, Kembali is visible, the item is marked read, and the badge drops by one
  ✓ Given sourceDeleted, When the row is activated, Then "Kartu sudah tidak tersedia" is shown, Buka kartu is absent, and the badge is unchanged
  ✓ Given a mention of a live card, When the row is activated, Then that card's comment thread is shown
  ✗ Given mark-read rejects and the refetch fails, When the row was activated, Then the skeleton and then the load-error alert are shown and no new toast is added

Rule: Back
  ✓ Given Sebutan detail for a row that still matches, When Kembali is activated, Then that list is shown and focus is on that row
  ✓ Given the last unread row was opened and is now read, When Kembali is activated, Then the empty-filter copy is shown and focus is on the list

Rule: Leave for a card or the board
  ✓ Given card 7 detail on /tracker, When Buka kartu is activated, Then the path is /board/card/7 and the dialog is closed
  ✓ Given a welcome detail, When Buka board is activated, Then the path is /board and the dialog is closed

Rule: Dismiss
  ✓ Given the mention list is open, When Escape is pressed, Then only the list closes and the draft remains
  ✓ Given the mention list is closed, When Escape is pressed, Then the dialog closes even if a draft is unsent
  ✓ Given the dialog is open on /my-work, When the sidebar Inbox link is pressed, Then the dialog closes and the path becomes /inbox

Rule: Badge
  ✓ Given 12 unread, When the bell is shown, Then the badge is 9+ and the name is "Notifikasi, 12 belum dibaca"
  ✓ Given 0 unread, When the bell is shown, Then there is no badge, the name is "Notifikasi", and aria-current is absent

Rule: Shared snapshot
  ✓ Given the page and dialog are both open, When mark-all runs in the dialog, Then the badge hides and the page rows are read
  ✓ Given an unread-filter detail, When mark-read completes, Then the detail stays open
  ✓ Given an open detail, When that id leaves the snapshot, Then the list is shown
  ✓ Given the Semua list is open, When SSE creates id 99, Then the row and badge include it

Rule: Workspace
  ✓ Given the dialog is open in workspace 3, When the workspace becomes 8 or null, Then the dialog closes
  ✓ Given no workspace, When the bell is activated, Then no list dialog opens

Rule: Brand
  ✓ Given the dialog is open, When it is shown, Then the surface is opaque white, radius 24px, shadow-lg, with a primary-600 focus ring
  ✓ Given an unread row, When it is shown, Then the fill is opaque primary-100 and the hover fill is opaque primary-200

Rule: Inbox page remains
  ✓ Given the sidebar Inbox item, When it is activated, Then /inbox still renders the full page

OPEN QUESTIONS (risks if unresolved):
  - none blocking
  - Fresh open resets to Semua → assumed, recorded below
  - Shared unread-row class also updates /inbox → assumed from the brand rule

OUT-OF-SCOPE (remind pocket-planning):
  - Do not turn /inbox into chat or edit the chat module
  - Do not remove sidebar Inbox or InboxPage
  - Do not change InboxPage's /board?card= navigation
  - Do not teach the board to read ?card=
  - Do not add a notification API, schema, or toast
```

---

## Design Decision

**Chosen option:** Option A — anchored panel on the existing popover helper

**Summary:** Add a notification popover in `features/notifications`, anchored to the header bell with `computePopoverPosition` (360px, right-aligned, clamped to the viewport). Dismiss on outside `mousedown` without cancelling the following click, matching `ImageUploadPopover`. Listen for Escape in the bubble phase so `CommentComposer` can consume it while the mention list is open. Style the panel with the brief's opaque white surface, `rounded-xl`, and `shadow-lg`.

**Rejected options:**

- Option B — `@radix-ui/react-popover` (or the `radix-ui` package export). Official docs fetched 2026-12-09: non-modal by default, Escape returns focus to the trigger, and outside pointer events are not disabled unless `disableOutsidePointerEvents` is set. It can satisfy the scenarios, but the client does not depend on it, and the mention-list Escape order would still need a custom `onEscapeKeyDown` guard. The repo already has the placement and dismiss behavior this spec requires.
- Option C — native `<dialog>.showModal()` or `popover="auto"`. `GlobalSearch` uses `showModal()`, which makes the page underneath inert and fails "outside press on Inbox still navigates". MDN (popover attribute, updated 2026-11-12) documents light dismiss for `popover="auto"` and does not guarantee that the underlying control receives the click, so that option stays unverified against a required scenario.

**Key tradeoffs accepted:**

- Focus moves into the panel and returns to the bell on Escape or a second bell press. There is no modal focus trap, so Tab can reach the page.
- The shared unread-row classes become opaque, so `/inbox` rows change with the popover.
- `InboxDetailPane` needs a way to show **Kembali** at desktop widths without showing it on the desktop inbox page.
- Filter tab ids need a per-surface prefix.

---

## Open Questions / Assumptions

| Question | Resolution | Risk if Wrong |
|---|---|---|
| Does a fresh open restore the last detail? | Assumed no. Every open starts on Semua with nothing selected. | Users who expect the last detail back must open the row again. |
| Does the outside click also activate the control underneath? | Assumed yes, matching `ImageUploadPopover`. | A later request to swallow the outside click would change the sidebar scenario. |
| Does the first Escape close an open mention list? | Assumed yes, matching `CommentComposer`. The next Escape closes the dialog and discards an unsent draft. | A capture-phase listener would close the dialog too early. |
| Must the inbox page's unread wash change too? | Assumed yes when the shared row component is the only renderer. Opaque `primary-100` / hover `primary-200`. | A popover-only variant would leave the page on a translucent wash. |
| Does **Buka kartu** keep `/board?card=`? | Resolved no for the popover. It uses `/board/card/<cardId>`. The page keeps the old query. | The page action still does not open the card panel. That fix is out of scope. |

---

## Implementation Notes

- Put the popover component in `client/src/features/notifications/` and export it from `index.ts`. `AppHeader` replaces `InboxLink` with a button that toggles it.
- Pass a prop into `InboxDetailPane` so **Kembali** is visible at every width in the popover only. Leave the page on `md:hidden`.
- Extend `inboxTabId` (or the filter component) with a surface prefix. The page and the popover must not share `inbox-tab-all`.
- Replace `bg-primary-100/40` and `hover:bg-primary-100/70` on unread rows with opaque `bg-primary-100` and `hover:bg-primary-200`.
- Do not copy `ImageUploadPopover`'s capture-phase Escape listener. Bubble-phase only.
- Close the dialog when `activeWorkspaceId` changes, including to null. Do not open it when `activeWorkspaceId` is null.
- On **Buka kartu**, **Buka board**, and the empty-state board action, close the dialog and navigate. Card target is `/board/card/<cardId>`.
- Update `AppLayout.test.tsx`, which currently requires the bell to be a link.
- New files stay at or under 300 lines. Do not take a non-trivial edit into a file that is already over 300 without extracting it. Tests are exempt.

---

## Rollback Plan

- Revert the client commit. No migration, feature flag, or server deploy is involved.
- `/inbox` remains available from the sidebar for the whole lifetime of this change, so notifications are still reachable if the popover is reverted.
