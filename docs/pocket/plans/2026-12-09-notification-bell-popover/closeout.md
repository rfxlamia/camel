# Pocket Closeout — Notification bell popover

- **Plan:** docs/pocket/plans/2026-12-09-notification-bell-popover
- **Type:** flat
- **Started:** 2026-12-10
- **Baseline:** ed84a489

This journal records phase outcomes as they are closed. Each section separates verified work, review evidence, documented obstacles and decisions, and optional recommendations. Read the phase sections for current progress.

## Phase 1 of 1 — Notification bell popover
<!-- pocket-closeout:phase-1 -->

**Status:** Complete — `REVIEW` → `DONE`
**Closed:** 2026-12-10T09:06:05Z

### What was completed

- **T1 — Prepare shared inbox pieces for a second surface:** shared inbox rows, tab ids, and the optional back control are ready for a second surface (`5c92e798`)
- **T2 — Replace the header bell link with a list toggle:** the header bell opens and closes the notification dialog (`eb9e3400`)
- **T3 — Show inbox list states in the popover:** the dialog shows the inbox list states, including empty, error, load-more, and day headings (`37fb0f32`)
- **T4 — Open notification detail inside the popover:** a row opens detail inside the dialog, and Kembali returns to the list (`9cc2487a`)
- **T5 — Prove dismiss and the shared inbox snapshot:** outside press, workspace change, mark-all, and the shared page snapshot are proved (`bc52fe83`)

### Review and verification

- Task verdicts: T1 through T5 are current `REVIEW_PASS`. Each `reviewed_sha` equals that task's `done_sha`. No phase corrections are recorded.
- Phase-level review: `PHASE_PASS_CLEAN`, recorded in the phase notes.
- The phase notes record a client suite of 195 files and 1854 tests, plus client typecheck, `check:feature-modules`, and `check:mutation-routing`, at `bc52fe83` on Node 22.23.4. They also record the T5 correction gate at the layout test path.
- Carried forward from the current verdicts, none of which blocked the close:
  - T1: assigned and mentioned chips use the same fill as an unread row; selected and unread rows share `bg-primary-100`.
  - T2: the review forwarded the temporary panel id and the "no heading" assertion to later tasks. Those two were not re-raised. Still recorded: the AppLayout workspace double has no `activeWorkspaceId`; the zero badge case matches the loading name; placement is untested in a browser; the chat button can cover the panel corner; the dialog may show the browser focus ring; Escape can also reach the card panel; the test helper still accepts the old name Inbox.
  - T3: focus falls to `body` after a successful Coba lagi; list copy is duplicated with the inbox page; tabs stay visible with empty or stale counts; the list split may not have been required for the line limit; day-group tests check headings, not which rows sit under them.
  - T4: focus falls to `body` when detail is replaced without a Coba lagi action; a vanished detail can reopen after Muat lagi; Buka kartu leaves focus on the bell; a card outside the board columns lands on `/board`; Escape shielding, retry heading focus, and scroll reset are untested; BellDialog repeats page logic; desktop padding applies inside the 360px panel; a modifier-click on Buka board still closes the popover.
  - T5: keyboard Tandai semua sudah dibaca drops focus to `body`; BellDialog grew to about 180 lines inside a 281-line file.

### Obstacles and resolution

- Unread-row hover text was below the 4.5:1 contrast floor. Unread non-deleted time and body use `text-neutral-700` in `5c92e798`. The T1 re-audit passed. Source: phase notes.
- The T5 integration test imported `pages/InboxPage` from inside the notifications feature, so the feature-module guard failed. The test moved to `client/src/layout/` and imports notifications and board through their barrels in `bc52fe83`. The T5 re-audit passed. Source: phase notes.
- The controller shell's default Node 26 left `localStorage` undefined, so AppLayout tests failed before a product assertion. The gates were rerun on Node v22.23.4. Source: phase notes.

### Decisions

- The user chose detail inside the popover: Kembali returns to the list, and Buka kartu still goes to the board. Source: phase notes, from the grinding choice.
- The user authorized one more spec-review window for the corrected Task 4 cycles. Source: phase notes.
- Four advisory notes from the confirmation review were not edited into the plan. Source: phase notes.
- The integration harness lives in `client/src/layout` and reaches feature modules through their barrels. Source: phase notes and the T5 fix instructions.

### Suggestions

- Suggestion, from the T5 Minor and the phase-pass reviewer note that was kept out of the pass record: after keyboard Tandai semua sudah dibaca, move focus somewhere inside the dialog. On `/inbox` with a selected notification, the drop can land on the page detail heading behind the dialog. Escape still closes the dialog.
- Suggestion, from the phase-pass evidence limit and the T5 `[test-risk]` marker: check placement, outside click-through, and Kembali at 1280px in a real browser before release. The recorded proof uses the Kembali class and `defaultPrevented`.

### Next

All phases are complete; the plan is being finalized.

## Plan closed
<!-- pocket-closeout:plan-closed -->

**Result:** Complete — all 1 phases are `DONE`
**Closed:** 2026-12-10
**Work reviewed:** 5 tasks — all current verdicts are `REVIEW_PASS`

The phase-by-phase record above contains completed work, review outcomes, documented obstacles and decisions, and evidence-based suggestions.
