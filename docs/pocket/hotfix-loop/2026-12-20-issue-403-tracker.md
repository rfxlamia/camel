# Hotfix Loop — #403 Retire Tracker navigation

- Issue: https://github.com/rfxlamia/camel/issues/403
- Branch: wt/403-tracker
- Baseline SHA: 7e3a3185
- Education: implement-by-agent
- Sync: off
- Pacing: batch authorized by AGENTS.md
- advisor approval: wording-only amendments to AC1–AC4 (testable procedure, tab=projects carve-out on index redirect, AC3 hold as valid outcome)

## Acceptance Criteria (frozen 2026-12-20)

| AC | Statement | Status | Evidence |
|---|---|---|---|
| AC1 | Keep /tracker/:key detail and title, /tracker/p/:projectId project with view and hash, /tracker?tab=projects directory, TrackerDetailPage, LegacyProjectRedirect and tracker items API. Compare wrong-workspace behavior for all three with baseline. | FAILING | — |
| AC2 | Start Focus on a columnless task before upgrade and return to the same key and detail afterward. Verify global search result and cold bookmark. | FAILING | — |
| AC3 | At 390×844 search, create and edit. Compare status, priority, phase, assignee, label, date and project. Hold retirement for essential gaps and ask user on borderline actions. List can ship separately. | FAILING | — |
| AC4 | After #400–402 pass and AC3 clears, redirect only /tracker to Workspace List except tab=projects to Projects. Test against prefix redirects. Remove desktop and mobile Tracker navigation including NAV_ITEMS and KANBAN_NAV. | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C1 | Mobile parity | AC3 | AC4 | BLOCKED | — |
| C2 | Index and compatibility | AC1, AC2 | AC4 | TODO | — |
| C3 | Menu retirement | AC4 | — | TODO | — |

## Reviews and evidence

### C1 APPROVED round 1
- Check mobile Workspace List against Tracker in PR demo at 390×844.
- Search, create a columnless task, edit and reload it. Compare status, priority, phase, assignee, label, date and project controls.
- Record results in the ledger and hold retirement on an essential gap. Run UnifiedBoardList tests and make check.

Warning accepted: check empty search, missing groups and alternate creation paths.

C1 BLOCKED at 7e3a3185. No implementation draft. Product decision required for direct creation without a column or project. Hold both retirement steps to keep Tracker reachable. #400–402 closed. No issue sync.

Ardia PR demo, 390×844 same-origin iframe (viewport command rejected the profile tab). Search PD-1, create from its project group, search Review welcome, change Backlog to Todo, reload and reopen List. Output excerpts:

    Tanpa kolom
    PD-5
    Review welcome draft
    Todo
    Properties
    Close
    Set date
    Set project
    Set phase
    Priority
    Assignees
    Labels

Search PD-2 under Project grouping:

    No project
    PD-2
    Ship the welcome copy

No group creation button. Empty search result and toolbar:

    No tasks match your search.
    New task
    Column
    Select a column
    To do
    Done

BoardToolbar.tsx:117 requires a column. UnifiedBoardList.tsx:241 requires a named project group and useTrackerCreateModal.ts:84 locks the project. TrackerPage.tsx:142 opens without defaults. Mobile Tracker New item shows:

    Project
    Phase
    Create more
    Cancel
    Create item

make test-focused WORKSPACE=client FILE=src/features/board/UnifiedBoardList.test.tsx && make check (exit 0)

    Test Files  1 passed (1)
    Tests  12 passed (12)
    Work item mutation routing check passed.
    Event write routing check passed.
    Feature module check passed.

## Amendments

A1, 2026-12-20. Original AC3: At 390×844 search, create and edit. Compare status, priority, phase, assignee, label, date and project. Hold retirement for essential gaps and ask user on borderline actions. List can ship separately.

User approval (later clarification supersedes the earlier column and status selectors):
> sekalian di #403. semua jalur pembuatan tugas wajib memilih kolom.
> bukan kolom. lebih tepatnya status. karena dari status itu, menentukan tugas masuk ke kolom mana
> selalu masuk ke kolom dengan status backlog saja. jauh lebih sederhana
> iya betul. pipeline agent itu bukan tugas jadi jangan disamakan

AC3 (amended A1, FAILING): repeat the mobile flow with automatic Backlog creation and edit after reload. Retiring columnless creation is intentional. Retain the hold for other essential gaps.

AC5 (A1, FAILING): New workspace tasks start in Backlog without a status or column picker, including Board quick add, List, Project and My Work. Resolve the first effective human Backlog by position and ID. Never create a columnless task or silently fall back to another role. Preserve existing task edits. Agent pipeline output cards are outside scope.

Resume at 00483251: clean branch, no draft, no DONE chunks. Issue comments unchanged. Baseline make test-gate exited 0:

    Test Files  189 passed | 11 skipped (200)
    Tests  1894 passed | 91 skipped (1985)
    Test Files  301 passed (301)
    Tests  2944 passed (2944)
