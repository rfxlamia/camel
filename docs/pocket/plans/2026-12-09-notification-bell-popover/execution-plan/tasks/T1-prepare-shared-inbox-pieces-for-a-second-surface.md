# Task T1 — Prepare shared inbox pieces for a second surface

**Phase:** 1
**Depends:** none
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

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
