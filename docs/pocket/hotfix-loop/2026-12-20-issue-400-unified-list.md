# Hotfix Loop — #400: Unified workspace List

- Issue: https://github.com/rfxlamia/camel/issues/400
- Branch: feat/400-unified-list
- Baseline SHA: aeab7fef
- Education: guard skipped (project has no Pocket Education section)
- Sync: off
- Pacing: batch authorized by AGENTS.md
- Advisor approval: Sonnet accepted the revised criteria on round two with wording pins incorporated below. The issue explicitly identifies Board → List as the entry point.

## Acceptance Criteria (frozen 2026-12-20)

| AC | Statement | Status | Evidence |
|---|---|---|---|
| AC1 | Board → List uses one listWorkItems request per load as its sole row source. Mixed workspaces render each key exactly once, including after refresh through either card or Tracker events. With zero Board columns or failed column loading, a successful unified request still renders. Verify through BoardPageSurface. | PASS | Focused client suites and make check |
| AC2 | Client-side title and key search and Status, Project, and Priority grouping work for both sources. Column grouping uses occupied physical column IDs, including distinct groups for equal names, puts known groups in Board order and remaining groups in name then ID order, and shows null column IDs in Tanpa kolom (localized where applicable). A populated ID without a name uses an unnamed-column label. Fixtures distinguish status from column and match both sources in search. Legacy Tracker options and preferences are preserved. | PASS | Focused client suites and make check |
| AC3 | Row navigation uses source to open the existing Board or Tracker detail. The first committed render after workspace switch shows no previous rows. Test both response orders and A→B→A without cached A or late B rows. Show distinct initial and post-switch loading, failure with retry, empty workspace, and no search results. Retry loads only unified items. Same-workspace refresh failure retains accepted rows and surfaces a toast. Test List failure while Board columns load successfully. | PASS | Focused client suites and make check |

## Chunks

| Chunk | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C1 | Unified source, exact rows, and workspace isolation | AC1 | AC3 | DONE | 27ec8472 |
| C2 | Search and grouping | AC2 | — | DONE | d25bad8c |
| C3 | Detail and load states | AC3 | — | DONE | 849c00ca |
| C4 | Preserve existing List column moves | — | — | DONE | 98099330 |
| C5 | Preserve access to active List filters | — | — | DONE | 9f96e62e |

## Log

- 2026-12-20: C1 plan submitted for independent review. Implementation is pending the verdict.
- C1 approved in round one, no critical findings.
  - Add BoardPageSurface tests for mixed and zero-column workspaces, column failure, exact keys, request counts, both event families, out-of-order responses and workspace transitions.
  - Mount a minimal unified List with workspace identity as its React key and use a latest-request token with cleanup. Keep accepted rows on refresh failure and reload on SSE reconnection.
  - Keep BoardPageSurface as wiring, isolate Board loading/error displays from List, and preserve Board filters using the corresponding fields from unified rows. Keep legacy ListView pending the subsequent presentation chunks.
  - Run focused client tests and make check. Detailed navigation, grouping and final loading/error presentation are covered by later chunks.

- C1 DONE 27ec8472. `make test-focused WORKSPACE=client FILE=src/features/board/BoardPageSurface.filters.test.tsx` → `Tests  11 passed (11)`. `make test-focused WORKSPACE=client FILE=src/features/board/UnifiedBoardList.test.tsx` → `Tests  1 passed (1)`. `make check` → `Feature module check passed.` Mutation and event routing and inline-400 guards exited 0. `make typecheck` exited 0.

- C2 plan approved with no critical findings.
  - Write focused fixtures for titles and keys across both sources and the four grouping axes, including distinct same-name columns and columnless items.
  - Add a Board-local projection using embedded status and priority, catalog project titles when ready, and deterministic fallback labels. Sort known columns by Board order followed by unknown names and IDs. Render occupied groups and order rows by position and ID.
  - Add shared styled controls with List-local state, retaining existing Board filters and Tracker preferences. Use the literal issue label Tanpa kolom.
  - Run focused client tests and make check.

- C2 DONE d25bad8c. `make test-focused WORKSPACE=client FILE=src/features/board/UnifiedBoardList.test.tsx` → `Tests  2 passed (2)`; `make test-focused WORKSPACE=client FILE=src/features/board/BoardPageSurface.filters.test.tsx` → `Tests  11 passed (11)`. `make check` → `Feature module check passed.` `make typecheck` exited 0.

- C3 plan approved with no critical findings.
  - Extend focused tests for Board and Tracker link targets, initial and switched loading, List-only failure and retry, empty workspace versus search results, and refresh-error toast with retained rows.
  - Use native links to /board/card/:id and /tracker/:key by source. Wrap standalone tests with router and toast providers.
  - Make retry call the current effect's loader, clear the initial error while pending, and invalidate the retry closure on cleanup. Use accepted rows to distinguish initial failure from refresh failure.
  - Run focused tests, make check and make typecheck.

- C3 DONE 849c00ca. `make test-focused WORKSPACE=client FILE=src/features/board/UnifiedBoardList.test.tsx` → `Tests  2 passed (2)`; `make test-focused WORKSPACE=client FILE=src/features/board/BoardPageSurface.filters.test.tsx` → `Tests  12 passed (12)`. `make check` → `Feature module check passed.` `make typecheck` exited 0.

- Full gate on a160786a found seven BoardPage failures. Opened C4 hardening; AC wording unchanged. C4 approved with no critical findings.
  - Retain the existing move and queue assertions in BoardPage tests and add stable subscriptions, router context, and authoritative unified fixtures.
  - Extract the existing column picker and reuse it for unified Board rows backed by a live Board card. Delegate moves to the existing drag-interactions hook.
  - Overlay only physical column metadata of accepted Board rows for optimistic grouping. Refresh unified items after a settled Board refresh tick.
  - Verify focused Board and List suites, make check, make typecheck and the full gate.
  - The unified row layout currently omits legacy collapse, inline assignee and due date, and completed-row styling.

- C4 DONE 98099330. Focused BoardPage: `Tests  21 passed (21)`, view mode: `Tests  4 passed (4)`, UnifiedBoardList: `Tests  3 passed (3)`, BoardPageSurface filters: `Tests  12 passed (12)`, drag: `Tests  5 passed (5)`, ListView and CardEditingPresence: `Tests  10 passed (10)` each. `make check` and `make typecheck` exited 0.

- Full gate on 7565c303 passed (163 guards, 1894 server tests, 2930 client tests). Build passed. The independent audit marked AC1–AC3 MET. The proactive hunt confirmed a Medium regression: an active List filter could become impossible to clear after column loading failed. Reproduced with `TEST_NAME=lets.users.clear` → `Unable to find an accessible element with the role "button" and name "Clear all"`.
- C5 plan approved without critical findings. Keep both the filter controls and active badges available in List independently of column loading, using one shared predicate. Cover a failed column load, zero columns, and the Board-only failure case. Rerun focused tests, checks, and the final gate.
- Proactive hunt notes: connection and Board refresh each trigger a snapshot reload by design; latest-request wins. Tracker rows without a dueDate do not match the existing due-date filter. The old ListView remains for legacy test coverage. No evidence was found for toast spam in the exercised flows.

- C5 DONE 9f96e62e. `make test-focused WORKSPACE=client FILE=src/features/board/BoardPageSurface.filters.test.tsx` → `Tests  15 passed (15)`. `make check` → `Feature module check passed.` `make typecheck` exited 0.

## Final verification

- Code HEAD: 9f96e62e. Verified on f086988d.
- `make test-gate` retry exited 0: 163 guard tests, 1894 server tests passed (91 skipped), and 2933 client tests passed.
- The first run hit an intermittent server validation test. The isolated rerun passed all 50 cases. Tracked separately in #416.
- `make check`, `make typecheck`, and `make build` exited 0.
- Independent closing re-audit: AC1 MET, AC2 MET, AC3 MET. The auditor independently reran both List suites, 15/15 and 3/3, and found no closing keywords in the commit messages.
