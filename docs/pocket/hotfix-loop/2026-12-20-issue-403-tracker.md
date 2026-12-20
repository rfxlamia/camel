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
| AC1 | Keep /tracker/:key detail and title, /tracker/p/:projectId project with view and hash, /tracker?tab=projects directory, TrackerDetailPage, LegacyProjectRedirect and tracker items API. Compare wrong-workspace behavior for all three with baseline. | MET | C2 |
| AC2 | Start Focus on a columnless task before upgrade and return to the same key and detail afterward. Verify global search result and cold bookmark. | MET | C2 |
| AC3 (amended A1) | At 390×844 search, create automatically in Backlog and edit after reload. Compare status, priority, phase, assignee, label, date and project. Hold retirement for other essential gaps. | MET | C1a–f |
| AC4 | After #400–402 pass and AC3 clears, redirect only /tracker to Workspace List except tab=projects to Projects. Test against prefix redirects. Remove desktop and mobile Tracker navigation including NAV_ITEMS and KANBAN_NAV. | MET | C2, C3 |
| AC5 (A1) | New workspace tasks start in the first effective Backlog by position and ID without a status or column picker. Preserve metadata and legacy edits. No fallback when missing or WIP-full. Exclude agent output cards. | MET | C1a–f |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C1 | Original mobile parity | — | — | SPLIT (superseded by A1) | — |
| C1a | Shared destination | — | AC5 | DONE | 2342e03f |
| C1b | Board API | — | AC5 | DONE | 0ec04fbf |
| C1c | Work item and Tracker APIs | — | AC5 | SPLIT | — |
| C1d | GitHub issues | — | AC5 | DONE | 1af07ab5 |
| C1e | Board, List and Project forms | — | AC3, AC5 | SPLIT | — |
| C1f | My Work and mobile parity | AC3, AC5 | — | DONE | 7886feed |
| C2 | Index and compatibility | AC1, AC2 | AC4 | DONE | c056f795 |
| C3 | Menu retirement | AC4 | — | DONE | 9c330eea |

## Reviews and evidence

H13 DONE at 5cf6d9e2. Independent audit PASS for AC3, AC5 and #438. make test-gate passed (1902 server, 2944 client, 163 and 192 additional checks). 46 focused tests passed. 17 files against main.

### H13 — PR #432 UI checks

The failed run 156270884306 looked for the obsolete Board Column dialog. Merged main at f042c180 to take the reviewed Board test from #428 while retaining the My Work changes. All 22 screenshots were captured without warnings and the Board test passed.

The same job reproduced #438 locally at collaboration.e2e.mjs:155 (GET returned [] before the comment was saved). Approved plan: await the card-specific POST, require 201 and exact rendered list text, and retain the GET assertions. Isolated verification passed 44 main browser tests, 4 Focus tests and 2 invite tests after supplying the isolated DATABASE_URL to the invite runner. Focused comment and My Work tests, make check and make typecheck passed.

H12 DONE at f8dc2534. AC5 forms MET, independent audit PASS. Final make test-gate exited 0 with 1902 server and 2947 client tests passed, plus 163 and 192 checks. 16 changed files against main.

### H12 — PR #428 CI and base update

Merged main at e1948246 and retained the verification notes from both sides. Plan approved: update only the retired Board dialog checks, keep Tracker checks until retirement and wait for exact focus targets after React effects.

Red CI jobs 156230616385 and 156230687696: obsolete Column dialog timeout and premature focus comparisons. Green: 32 focused tests, Node 22 full client 2947 passed, make check and make typecheck passed. Isolated npm run test:e2e passed 42 plus 1 serial, one empty notification fixture skip. Independent flakes under parallel load passed on replay and are tracked in #437 and #438.

### H11 — deterministic project and phase removal tests

AC5 verification at a4b72fd7: independent audit PASS. Fresh UTC DB integration run with no test cache: 110 files passed, 759 tests passed and 1 skipped. make test-gate exited 0 with 1902 server and 2944 client tests passed.

CI run 50637001373: both work-items races sometimes returned 409 before exercising reference deletion. Plan approved: queue each operation first in turn, check pg_blocking_pids against the holder, release safely, seed Backlog with a status slot and verify the committed state.

Both create-first tests failed with 409 before the fixture change. Afterward the 4 phase and 3 project tests passed. Removal first requires 400 without artifacts. Creation first requires a version 2 Backlog card with the deleted references cleared and create/update events. make check and make typecheck passed.

### DB re-audit for #424

AC5 layer audit PASS at 5caba78b. make test-gate passed (1902 server and 2944 client). With TZ=UTC on a fresh isolated PostgreSQL and Redis, npm run test:integration:routes --workspace=server -- --no-cache $(node scripts/list-integration-tests.mjs) passed all 110 files, 757 tests passed and 1 skipped. Cached suite ordering separately reproduced users_pkey collisions tracked in #396. No application or agent changes.

### H9 — DB integration follow-up for #424

Plan approved including the fresh workspace addendum. Model a real Backlog and slot for the membership race. Require 400 with no artifacts or 201 with exactly one Backlog row, one create event and no removed assignee. Verify both create endpoints share the same Backlog column, status and key sequence.

Red: unexpected 409 and stale board/tracker source expectation. Green: 3 concurrency and 1 fresh workspace checks passed. Settings (39) and workload (2) passed on isolated replay after a serial collision (#396) and timeout. make check and make typecheck passed.

### H10 — Board validation placement

AC5 verification at f3472508: independent audit PASS. Fresh UTC DB integration run with no test cache: 110 files passed, 749 tests passed and 1 skipped. make test-gate exited 0 with 1902 server and 2944 client tests passed.

Approved plan: move the existing signable-assignee helper extraction and its mock from layer two into the Board layer to keep the amended layer within 20 files. No cumulative production change. Focused validation 17 passed, Backlog 4 passed. make check and make typecheck passed.

### H8 — DB integration follow-up for #422

**Verification**

AC5 layer audit PASS at ff2a3d21. make test-gate passed (1902 server and 2944 client). With TZ=UTC on a fresh isolated PostgreSQL and Redis, npm run test:integration:routes --workspace=server -- --no-cache $(node scripts/list-integration-tests.mjs) passed all 110 files, 749 tests passed and 1 skipped. Cached suite ordering separately reproduced users_pkey collisions tracked in #396. No application or agent changes.

Plan: reproduce the selected CI tests, verify first Backlog for all hints, set up other roles through versioned moves and test auto-assignment on the first Backlog. Round 1 REVISE for started_at on entry into Todo. Round 2 and role fixture addendum APPROVED. Preserve the Todo timestamp through a WIP rejection and Review move.

Red: eight obsolete creation assumptions across four suites. Green: 19 unified, 9 identity, 5 notification, 2 role and 5 merged read tests passed with TZ=UTC. Local date expectations differed in Asia/Jakarta. make check and make typecheck passed.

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

### C1a

Round 1 REVISE: test first and verify scope and effective role after locking. Round 2 plan:

- Write `task-create-backlog.test.ts` first and run `make test-focused WORKSPACE=server FILE=src/lib/task-create-backlog.test.ts` to confirm failure. Cover ordering, Done exclusion, missing, changed role, full first of two Backlogs and live counts.
- Add `server/src/lib/task-create-backlog.ts` for callers holding workspace and metadata locks in the insert transaction. Use `getHumanColumns` and `firstColumnForSlot`.
- Lock the selected ID with workspace, null board, non-Done and Backlog filters. Apply `checkWipLimit` to live cards. Return ready, missing or full without fallback.
- Rerun focused tests and `make check`.
Round 2 APPROVED, 0 CRITICAL, 0 WARNING.

Verification @ 2342e03f, focused suite then make check (exit 0):

     Test Files  1 passed (1)
          Tests  4 passed (4)
    Checked 1668 files in 775ms. No fixes applied.
    Work item mutation routing check passed.
    Event write routing check passed.
    Feature module check passed.

### C1b APPROVED round 1

- Add failing Board validation tests for omitted and legacy column IDs, automatic Backlog selection, missing and full responses.
- In `card-create-validation.ts` and `card-create-types.ts` accept optional integer column hints, discard them, preserve status rejection and lock metadata before `lockTaskBacklog`.
- Use the locked column for identity, position, insert and activity in `card-create-persistence.ts`. Return 409 for missing or full Backlog in `card-create.ts`. Preserve attachments, signable checks and metadata.
- Run focused Board tests, typecheck and `make check`.

Warning accepted: make integration Backlog fixtures explicit and update omitted-column expectations. Keep malformed ID rejection.
GitHub decision (user): “Lewati pembuatan kartu dan catat alasannya. Jangan pindah ke status lain.”

Verification @ 0ec04fbf, make test-focused WORKSPACE=server FILE=src/modules/board/card-create-validation.test.ts, make check and make typecheck (exit 0). Integration tests pending isolated database.

     Test Files  1 passed (1)
          Tests  17 passed (17)
    Checked 1668 files in 834ms. No fixes applied.
    Work item mutation routing check passed.
    Event write routing check passed.
    Feature module check passed.
    > @camel/server@0.1.0 typecheck
    > @camel/client@0.1.0 typecheck

### Scope review after C1b

Paused before C1c implementation. The original eight-chunk estimate grouped independent changes. Ten hotfix-sized slices are now identified. C1a and C1b are committed. The remaining slices are:

| Chunk | Verification | Advances | Completes |
|---|---|---|---|
| C1c1 | Legacy columnless fixtures retain reorder, delete, edit and old-key coverage without using the changed create endpoints | AC1, AC5 | — |
| C1c2 | Both work-item POST routes create Board rows with Backlog identity, Board position, plan position, metadata, activity and live events | AC5 | — |
| C1d | GitHub opening or recovering an unlinked issue uses Backlog only and logs missing/full skips | AC5 | — |
| C1e1 | Board toolbar and inline add use automatic Backlog and show destination errors | AC3, AC5 | — |
| C1e2 | Shared List and Project form omits the status picker and retains project and phase | AC3, AC5 | — |
| C1f | My Work removes remembered Tracker fallback and destination selectors. Repeat mobile parity | — | AC3, AC5 |
| C2 | Index and compatibility, including pre-upgrade Focus | AC4 | AC1, AC2 |
| C3 | Menu retirement | — | AC4 |

Evidence: tracker-writes.merged.integration.test.ts:151–249 relies on POST producing columnless rows for unrelated legacy operations. tracker-item-create-queries.ts filters plan positions to null columns. BoardToolbar and BoardPageSurface manage column selection separately from TrackerCreateModal and My Work. The branch already changes ten files including this ledger. Separate PRs are needed to keep each at or below twenty files. No PR or push yet. Baseline full suite predates the code changes. Integration tests have not run against the shared database.

## Stacked delivery

User override: “lanjut hotfix-in-loop saja. pecah jadi beberapa PR stacked”
Batch resumed beyond eight chunks. Each intermediate PR references #403, retains the remaining AC list and targets its predecessor. Only the final PR may claim completion. First layer: C1a and C1b, Board creation only.

### C1c1 IN_PROGRESS, wt/403-work-items based on 0fd4fae8

- Run the existing merged Tracker integration suite on the isolated database and add a failing test for a directly seeded legacy task before implementing the fixture.
- In `tracker-writes.merged.integration.test.ts`, create legacy rows with stable keys, Backlog status and plan positions, and use `recordActivity` for historical creation events.
- Keep both POST contracts separately covered. Use fixtures for legacy edits, stale writes, reorder, delete and status changes. Verify with the isolated focused suite and `make check`.

Round 1 APPROVED. Use allocateWorkItemKey and recordActivity in one transaction. Preserve POST metadata checks and use fixtures for all legacy-only tests.

    Tests  8 passed (8)
C1c1 DONE @ 091b03da. Isolated focused merged suite, make check and make typecheck:
     Test Files  1 passed (1)
          Tests  10 passed (10)
    Checked 1668 files in 898ms. No fixes applied.
    Work item mutation routing check passed.
    Event write routing check passed.
    Feature module check passed.
    > @camel/server@0.1.0 typecheck
    > @camel/client@0.1.0 typecheck

### C1c2 IN_PROGRESS, APPROVED round 1

- Start with failing tests for both POST routes, Backlog placement, WIP and missing errors, valid non-Backlog hints, metadata, and live events.
- After existing validation and locks, use `lockTaskBacklog` and `allocateCardIdentity` in `tracker-item-create.ts`. Preserve metadata and dates, merge signable assignments, and reject stale automatic assignees. Return 409 if missing or full.
- Insert at the Board tail with a project/phase plan position across sources. Record one `create` activity and publish `card.created` after commit. Preserve response adapters and legacy edit behavior.
- Verify focused write tests, isolated merged and metadata suites, `make check` and typecheck.

Warnings: share signable validation, preserve legacy position semantics, test mixed ordering and automatic assignees.
C1c2 DONE @ b726991a. Board dates use due_date for Tracker endDate. Focused suites, make check and make typecheck:
    tracker-item-create-metadata.integration:      Tests  13 passed (13)
    tracker-items.write:      Tests  20 passed (20)
    tracker-validation:      Tests  48 passed (48)
    tracker-writes.merged.integration:      Tests  13 passed (13)
    Work item mutation routing check passed.
    Event write routing check passed.
    Feature module check passed.
    > @camel/server@0.1.0 typecheck
    > @camel/client@0.1.0 typecheck

### C1d IN_PROGRESS

Round 1 REVISE for recovery fixture capacity. Round 2 APPROVED:

- First test missing Backlog with Todo still present and full Backlog in `issue-opened.integration.test.ts`. Assert acknowledgement, skip reason, no new card, link or event.
- In `issue-state.integration.test.ts`, set capacity two only for the two recovery cases requiring a second card. Keep WIP one for full and reopen scenarios. Confirm failures before implementation.
- Keep deduplication in `issue-opened.ts`, lock workspace then call `lockTaskBacklog`. Log and skip missing or full. Leave linked transitions and agent output unchanged.
- Run both isolated suites, `make check` and typecheck.
C1d DONE @ 1af07ab5. Isolated webhook suites, make check and make typecheck:
    issue-opened:      Tests  8 passed (8)
    issue-state:      Tests  10 passed (10)
    Work item mutation routing check passed.
    Event write routing check passed.
    Feature module check passed.
    > @camel/server@0.1.0 typecheck
    > @camel/client@0.1.0 typecheck

### H1 IN_PROGRESS — advances — completes — APPROVED round 1

- Reproduce the two failures with the focused Board validation suite.
- Partially mock `task-create-backlog` in `card-create-validation.test.ts` so the real signable validator runs and only the destination lookup is mocked.
- Rerun the focused suite, `make check` and the full gate.

    Tests  2 failed | 15 passed (17)
H1 DONE @ c5de145d
     Test Files  1 passed (1)
          Tests  17 passed (17)
    Work item mutation routing check passed.
    Event write routing check passed.
    Feature module check passed.
    > @camel/server@0.1.0 typecheck
    > @camel/client@0.1.0 typecheck

### H3 IN_PROGRESS — advances AC5 — completes — APPROVED round 1

- Reproduce both CI integration suites on the isolated database. Add a failing legacy POST test for Board identity, date alias and the explicit Board edit routing response.
- Update `tracker-items.integration.test.ts` and `my-work.merged.integration.test.ts` to seed Backlog and use historical fixtures for columnless operations, retaining membership, metadata, SSE and CRUD coverage.
- Preserve `source` and `endDate` for newly created Board tasks on the legacy API, keep Board mutations on `/cards`, and test live events and follow-up reads.
- Rerun focused integration suites, `make check`, typecheck and the full gate.

Warnings accepted: keep canonical serialization and historical task behavior; assert routing code and live identity.

    Tests 15 failed | 4 passed (19)
    Tests 1 failed | 7 passed (8)

H3 round 2 APPROVED after reproducing the composed route's canonical flag on both URLs:

- Extend the failing composed-router test to compare legacy and canonical POST and GET dates, identity and edit routing.
- Preserve existing canonical dispatch and mark the original legacy path before rewriting in `work-items.ts`. Apply the date alias only to legacy Board responses. Use `recordTrackerItemActivity` for fixture events.
- Rerun isolated tests, `make check`, typecheck and the gate.

    - "endDate": "2027-01-02"
    + "endDate": null
H3 DONE @ 17b96adc. Isolated integration and write suites, make check, make typecheck:
    x-issue-opened:      Tests  8 passed (8)
    x-issue-state:      Tests  10 passed (10)
    x-my-work.merged:      Tests  8 passed (8)
    x-tracker-item-create-metadata:      Tests  13 passed (13)
    x-tracker-items:      Tests  20 passed (20)
    x-tracker-writes.merged:      Tests  13 passed (13)
    x-write:      Tests  20 passed (20)
    xcheck:Work item mutation routing check passed.
    xcheck:Event write routing check passed.
    xcheck:Feature module check passed.
    xtype:> @camel/server@0.1.0 typecheck
    xtype:> @camel/client@0.1.0 typecheck

Hunt disposition: M1 reproduced and addressed. M2 reproduced as board_item_use_card_api; this is the required source-specific mutation contract. Legacy POST now exposes Board identity and a date alias (L1), with coverage for GET, list and 409. L2 assignment notifications are tracked by #106, confirmed by the absence of CARD_ASSIGNED in the Tracker create path. L3 dismissed: a future independent event may recover an unlinked issue only if Backlog accepts it. The skipped delivery never retries or falls back. L4 tracked in #423.


### C1e1 IN_PROGRESS wt/403-forms based on 67e4ac3f

- Write failing `BoardPage` and `BoardFormControls` tests for direct Backlog creation from every view, plus on another column, full or missing Backlog and draft preservation.
- Select the first non-Done Backlog by position and ID in a shared Board helper using unfiltered columns. Use it in `BoardToolbar` and `BoardPageSurface` to open the existing composer directly.
- Pass the destination through `ColumnView` to `AddCard` for submission and capacity. Explain the Backlog destination and disabled states while retaining draft and focus behavior.
- Verify focused tests, `make check`, typecheck and Ardia before/after views.

APPROVED round 1. Test full first Backlog without fallback and guard submit/retry after capacity changes.
C1e1 DONE @ b5866b5a. Focused tests, make check and typecheck:
    -BoardPage:      Tests  23 passed (23)
    -BoardFormControls:      Tests  12 passed (12)
    -ColumnView:      Tests  32 passed (32)
    formcheck:Work item mutation routing check passed.
    formcheck:Event write routing check passed.
    formcheck:Feature module check passed.
    formcheck:> @camel/server@0.1.0 typecheck
    formcheck:> @camel/client@0.1.0 typecheck

### C1e2 IN_PROGRESS

Round 1 REVISE: shared picker still used by My Work. Round 2 APPROVED:

- Test automatic Backlog, no status controls or payload, locked project and phase, and preserved drafts for both 409 responses first.
- In `TrackerCreateModal` pass empty statuses, label Backlog and leave the shared picker intact for My Work. In `useTrackerCreateModal` remove initial status, filter status commands, and surface 409 messages.
- Run Tracker and My Work dialog suites, `make check`, typecheck and Ardia.
C1e2 DONE @ a4362be7. Focused tests, make check and typecheck:
    modal:      Tests  32 passed (32)
    mydialog:      Tests  23 passed (23)
    mcheck:Work item mutation routing check passed.
    mcheck:Event write routing check passed.
    mcheck:Feature module check passed.
    mcheck:> @camel/server@0.1.0 typecheck
    mcheck:> @camel/client@0.1.0 typecheck

### H2 IN_PROGRESS — advances — completes — APPROVED round 1

- Reproduce the failing Tracker and Project page tests first.
- In `TrackerPage.test.tsx` and `TrackerProjectPage.test.tsx`, assert no create-time status payload or picker. Keep priority, assignee, label and project/phase checks and leave edit assertions intact.
- Rerun both suites, `make check`, typecheck and `make test-gate`.

    Tests  2 failed | 69 passed (71)
    Tests  1 failed | 57 passed (58)
H2 DONE @ 58c44cca
          Tests  71 passed (71)
          Tests  58 passed (58)
    Work item mutation routing check passed.
    Event write routing check passed.
    Feature module check passed.
    > @camel/server@0.1.0 typecheck
    > @camel/client@0.1.0 typecheck
### C1f IN_PROGRESS wt/403-mywork based on 4c1fce6d

- First test old remembered Tracker targets, Backlog-only selection, unavailable Backlog, workspace changes and retained drafts in My Work.
- Reuse the Board Backlog resolver via the feature export. Keep workspace selection, remove column and destination choices, and always submit through `createCard` with creator assignment.
- Remove obsolete creation status controls and commands, preserve edit controls, and show actionable missing or full messages without losing focus or draft.
- Run focused My Work and shared creation suites, `make check`, typecheck and Ardia.

APPROVED round 1. Show 409 without the removed column control and retain only supported metadata.
C1f implementation DONE @ 7886feed. Focused tests, make check and typecheck:
    -MyWorkNewTaskDialog.test.tsx:      Tests  22 passed (22)
    -myWorkNewTaskDefaults.test.ts:      Tests  14 passed (14)
    -useMyWorkNewTask.test.ts:      Tests  27 passed (27)
    mshared:      Tests  32 passed (32)
    -MyWorkFormControls:      Tests  7 passed (7)
    -TrackerCreateMetadataFields:      Tests  3 passed (3)
    mycheck:Work item mutation routing check passed.
    mycheck:Event write routing check passed.
    mycheck:Feature module check passed.
    mycheck:> @camel/server@0.1.0 typecheck
    mycheck:> @camel/client@0.1.0 typecheck

### C2 IN_PROGRESS wt/403-retire based on f65fa9a9

- Test the exact Tracker index in a memory router with task and project siblings, the Projects tab, delayed workspace readiness, replacement history and persisted Board mode.
- In `App.tsx` replace only the index component with a Tracker feature export. For `tab=projects`, replace to `/projects`. Otherwise select List in workspace context before replacing to `/board`, without writing to a missing workspace.
- Keep detail, project, access and Focus handlers intact. Verify focused routes and Focus tests, isolated access checks, `make check`, typecheck and Ardia legacy links.

Round 1 APPROVED. Verify real App wiring in Ardia. Exercise delayed workspace selection with a Timeline preference.

C2 DONE @ c056f795. Focused client suites via make test-focused (TrackerIndexRedirect 4, LegacyProjectRedirect 2, TrackerDetailPage 23, FocusPage 26), make check and make typecheck passed. Browser evidence from Ardia, demo workspace only:

    :5343 /tracker/PD-5 → Focus → :5363 /focus → Finish focus
    /tracker/PD-5  Review welcome draft
    Cold bookmark and global search "Review welcome draft Task" → /tracker/PD-5  Review welcome draft
    /tracker/p/190?view=timeline#phase-2 → /projects/190?view=timeline#phase-2
    /tracker?tab=projects → /projects
    /tracker → /board  Filters  New task  Column  Status  Project
    GET /api/workspaces/2147483646/tracker/{items/PD-5,projects/190,projects}
    origin/main and C2 each returned 404, 404, 404 (JSON)
    Isolated tracker-items.integration.test.ts TEST_NAME=wrong.workspace on both
    ✓ returns 404 for item in wrong workspace context

C1f mobile proof on :5353, 390×844. Searched PD-5 in List, created and edited PD-6 then reloaded and searched again.

    List rollout demo  New task  PD-6  Proofread launch notes  Backlog
    Done  PD-6  Proofread launch notes  Done  ⋯  Properties  Close
    Set date  List rollout demo  Set phase  Priority  Assignees  Labels

### C3 plan

- Tests first remove Tracker from expected desktop/mobile nav in navItems, Sidebar, myWorkNavigation and remove AppLayout mock Tracker to prove old /tracker/:key header identity preserved.
- Move descriptor to AppHeader header-only fallback for tracker children, remove NAV_ITEMS and KANBAN_NAV tracker.
- Run make test-focused for those suites and routes, make check, make typecheck and Ardia 390x844 + desktop.

Round 1 APPROVED. Use /tracker/CA-1 as the initial detail location and explicitly check both menus.

C3 DONE @ 9c330eea. Red before production edits: 9 failures across four suites. Green via make test-focused WORKSPACE=client FILE=src/layout/... and route replay:

    navItems 14 passed, Sidebar 37 passed, myWorkNavigation 7 passed, AppLayout 47 passed
    TrackerIndexRedirect 4 passed, LegacyProjectRedirect 2 passed, TrackerDetailPage 23 passed, FocusPage 26 passed
    make check && make typecheck exited 0

Ardia on :5363. Desktop and opened mobile menu at 390×844, after /tracker resolved to /board List:

    ["/my-work", "/focus", "/board", "/projects", "/messages", "/dashboard"]
    /tracker/PD-5  Review welcome draft  Header: Tracker  Nav links to /tracker: 0

### H4 plan — page-level creation regression

- Red repro: make test-gate failed four MyWorkPage.newTask tests waiting for Column.
- Give the Todo fixture the Backlog role with WIP null. Assert no Column, visible Backlog and submitted columnId 11 for workspace 2. Keep guarded navigation and filters.
- Run make test-focused WORKSPACE=client FILE=src/features/my-work/MyWorkPage.newTask.test.tsx then make check and full gate.

Round 1 APPROVED. Keep Todo as the display title to distinguish role from title.
H4 DONE @ 502cd466. MyWorkPage.newTask.test.tsx: 5 passed (5). make check passed.

### Layer 3 closing audit

AC5 forms MET @ 58c44cca, audit PASS. make test-gate on 1afc860f: 1902 server passed, 91 skipped, 2947 client passed, 163 and 192 additional checks passed. Earlier workspace-id.strict failure passed all 60 on focused replay and did not recur on this gate. Bug hunt: no Medium or higher. Confirmed loading-state status in BoardPageSurface:152–159 and BoardToolbar:71–89 (#425), stale 409 toast in useBoardPageActions:30–31 (#426), and obsolete group label in TrackerSection:151 (#427, entry retired by C2).

### H5 plan — navigation order regression

- Red make test-gate: TrackerPage.test.tsx expected Tracker at 4, received -1. Other 2947 client tests passed.
- Update only the test. Keep the Board presence check, assert adjacent Board, Projects and Messages and reject /tracker.
- Run make test-focused WORKSPACE=client FILE=src/pages/TrackerPage.test.tsx, make check, make test-gate.

Round 1 APPROVED. Rename the test for the new order.
H5 DONE @ 1e4b816e. Tests 71 passed (71). make check passed.

### Layer 4 closing audit

AC3 and AC5 My Work MET. Audit PASS on a16cdd23, last code 502cd466. make test-gate: 1902 server passed, 91 skipped, 2944 client passed, 163 and 192 other checks passed. Ardia 390×844: searched PD-5, created PD-6 in Backlog, edited to Done, reloaded and searched PD-6. Properties included date, project, phase, priority, assignees and labels.

No Medium or higher findings. Confirmed stale capacity after Create another (#429), existing guarded Open dismissal (#430) and unused defaults plus obsolete 404 fixture (#431). The possible screen-reader ambiguity of the static Backlog text was not established by a screen-reader reproduction. The text itself is visible and present in the DOM.

### H6 plan — keep browser regression checks on the live List

- Red static check: rg 'Search tracker items|name: "Tracker"' scripts/e2e scripts/ui-screenshots.mjs found eight references. Only the unrouted TrackerPage supplies this search label. Both scripts run in ui-screenshots.yml.
- Test /tracker → /board at 320×350, List search, native grouping keyboard behavior and the accessible properties button. Keep the Labels picker and Escape checks.
- Use List and Board tabs for themed and touch regression checks and screenshot capture, including a grouped List shot.
- Verify isolated npm run test:e2e, focused redirect tests, make check and make test-gate.

Round 1 APPROVED. Wait for the destination URL and reset the Board mode after List.

H6 addendum: Board New task no longer opens a Column dialog. Verify the inline Task title, focus, Backlog notice and absence of Column in every theme. Round 1 REVISE: Escape only closes editor layers. Round 2 APPROVED: use Cancel and wait for Task title to detach.
H6 implemented @ be76db1b. TrackerIndexRedirect 4 passed, make check passed. Browser verification follows.

### H7 plan — keyboard access at 320×350

Red isolated npm run test:e2e: 40 passed. Group by top 367 before focus, WebKit binary missing. From Search tasks press Tab, check focus and bounds, press End for priority and keep the properties and Labels checks. Run workspace-a11y then full E2E with WebKit, focused redirect tests, make check and full gate.

Round 1 APPROVED. Check keyboard focus and position before End.
H7 implemented @ 1b47c4b4. Native End did not select Priority on macOS. Keyboard typeahead pri passed, including Tab focus, bounds, picker and Escape checks. workspace-a11y 6 passed, one notification fixture skip. TrackerIndexRedirect 4 passed. make check passed.

### Final audit — layer 5

AC1, AC2, AC3, AC4 and AC5 MET. Independent audit PASS on e3e6e7ae. Last code change 1b47c4b4. No issue-closing keyword in commit history. 15 changed files against wt/403-mywork.

- H6 and H7 DONE. Confirmed Medium obsolete browser locators, including theme and screenshot callers. Replaced them with the live List and inline Backlog composer.
- make test-gate exited 0. Server 1902 passed, 91 skipped. Client 2948 passed. Other checks 163 and 192 passed.
- npm run test:e2e on a clean isolated CI fixture: 43 passed plus 1 serial pass, zero failed or skipped. Chromium and WebKit, including keyboard grouping at 320×350, all toolbar themes and GitHub opened delivery deduplication.
- node scripts/ui-screenshots.mjs produced 22 captures without warnings. Earlier reused fixtures hit the auth budget and duplicate project and mention data. The clean run followed CI order with isolated Redis.
- Back and delete send users to the same List as any Tracker index visit. Persisting List follows AC4. The former Tracker page is unreachable and cleanup is covered by #427. Manual smoke anchor navigation tracked in #433. The route budget landmark is still in the work-items fixture. No missing-workspace regression, view preference race or broken sibling route found.
- Audit history: no Critical or High findings. No outstanding Medium findings. Merge order #422, #424, #428, #432 and the final navigation PR.
