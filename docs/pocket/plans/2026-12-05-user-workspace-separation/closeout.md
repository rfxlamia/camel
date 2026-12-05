# Pocket Closeout — My Work cross-workspace create

- **Plan:** docs/pocket/plans/2026-12-05-user-workspace-separation
- **Type:** flat
- **Started:** 2026-12-05
- **Baseline:** `73593c7`

This journal records phase outcomes as they are closed. Each section separates verified work, review evidence, documented obstacles and decisions, and optional recommendations. Read the phase sections for current progress.

## Phase 1 of 1 — New task from My Work
<!-- pocket-closeout:phase-1 -->

**Status:** Complete — `REVIEW` → `DONE`
**Closed:** 2026-12-05 10:28 UTC

### What was completed

- **T1 — New-task defaults and remembered target:** picks the default workspace (remembered, then active, then first) and the first non-done board column. Remembers the last target per user. (`26ef580`)
- **T2 — Create-outcome error and visibility classifiers:** maps create failures to WIP, field, validation, missing-column, not-found, session and network outcomes. Decides whether a new task is hidden by the current filters. Extracts a shared session-error predicate. (`7271999`)
- **T3 — New-task form state, column loading and submit hook:** handles target switching, column loading with a stale-response guard, a pending lock, and board and tracker payloads with the creator auto-assigned. Detects lost workspace access. (`a2356ff`)
- **T4 — New-task dialog UI:** workspace picker and Board/Tracker toggle, column field, metadata fields, a success panel with Open, stale-selection pruning, a focus trap, and layered Escape handling. (`a107d0f`)
- **T5 — Wire New task into My Work page:** adds a "New task" button, refreshes the list after create, and routes Open through the existing workspace-switch navigation guard. (`f7cfb23`)

### Review and verification

- Task verdicts: all five current verdicts are `REVIEW_PASS`, and each `reviewed_sha` matches its `done_sha`.
- Phase-level review: `PHASE_PASS_CLEAN`.
- Corrections: none recorded.
- Recorded checks at `f7cfb23` (Node 22):
  - Full client suite: 144/144 files, 1328/1328 tests.
  - `check:feature-modules`: passed.
  - `check:mutation-routing`: passed.

### Obstacles and resolution

- **Client tests failed under the default Node 26.** jsdom `localStorage` breaks there. All gates ran on Node 22 instead, matching `.nvmrc`.
- **T2: two error-handling problems in the first audit.** A plain 400 was treated as a retryable network error, and session detection was duplicated. One fix round added a non-retryable validation outcome and a shared `myWorkSessionPredicate.ts`.
- **T3: board submit could create a tracker item.** The first audit found that a board submit with an unresolved column fell through to a tracker create. Fixed by an early guard with no fallback (`f688d8d`).
- **T4: oversized components, and the dialog could close during submit.** The first audit flagged three components over the ~50-line heuristic. A refactor round split them and locked the close controls while a create is pending.
- **T5: the planned page-test path broke the feature-module guards.** The test moved to `features/my-work` and uses a harness that mirrors `pages/MyWorkPage.tsx`.
- **T5: the page performance test regressed.** It lacked `WorkspaceContext`. With user approval, a mock was added to the test (`f7cfb23`).

### Decisions

- **User:** workspaces are projects of one team, so "project Z" means workspace Z. Recorded during pitching.
- **User:** when creating a task, the user chooses Board or Tracker, and Board is the default. Recorded during grinding.
- **User:** approved editing `MyWorkPage.performance.test.tsx` to add a `WorkspaceContext` mock. Recorded during development.
- **Implementation:** the success confirmation stays inside the dialog instead of a toast, because toasts have no action support. Source: the plan.
- **Implementation:** a ref bridge connects the form hook to the metadata catalog provider, and the dialog owns stale-selection pruning. Source: T4 packet and report.

### Suggestions

- **Suggestion:** render a Retry action for retryable network errors so the dialog fully matches S12. Evidence: phase-level Minor observation that `error.retryable` is not read by the dialog.
- **Suggestion:** add an end-to-end test that a remembered tracker target is preselected on reopen (S15). Evidence: phase-level Minor observation.
- **Suggestion:** use the `onOpen(created)` argument instead of duplicating `lastCreated` state. Evidence: phase-level Minor observation.
- **Suggestion:** add `workspaces` to the `MyWorkPage.test.tsx` context mock and drop the `workspaces = []` default. Evidence: T5 review Minor observation.

### Next

All phases are complete; the plan is being finalized.

## Plan closed
<!-- pocket-closeout:plan-closed -->

**Result:** Complete — all 1 phases are `DONE`
**Closed:** 2026-12-05
**Work reviewed:** 5 tasks — all current verdicts are `REVIEW_PASS`

The phase-by-phase record above contains completed work, review outcomes, documented obstacles and decisions, and evidence-based suggestions.
