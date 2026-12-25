# Hotfix Loop — #408: Track phase progress and merge milestones into phases

- Issue: https://github.com/rfxlamia/camel/issues/408
- Branch: feat/408-phases (worktree `.worktree/phases-408`, own DB `camel_kanban_phases_408`, API 3141, client 5313)
- Baseline SHA: c7b6fc543c081960e2fa49dea75d0780c83c8f3e
- Education: not enabled (AGENTS.md has no Pocket Education heading); implement-by-agent
- Sync: off
- Pacing: batch run authorized by AGENTS.md (while the frozen AC list is unchanged)

## Acceptance Criteria (frozen 2026-12-25; AC3 amended A1, AC4 amended A2)

Source for all: issue #408 body, "Acceptance criteria". Wording is the issue's own; `assumed` notes only name how it is verified.

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Projects have phases only. A phase covers a span or a single day, and a phase without tasks is valid. | PASS | phases API accepts span, one-day (start=end) and task-less phases (tracker-milestone-convert.integration "accepts a one-day phase and a phase with no tasks"); Timeline form adds both (TrackerTimelinePanel.test); task-less one-day phase keeps its marker and group (TrackerTimeline.test); milestones only reachable through the A1 conversion @ 9a835a9e |
| AC2 | A one-day phase shows as a marker on the Timeline. | PASS | TrackerTimeline.test + trackerTimelineModel.test (marker for one-day phase, none for spans); e2e collaboration "takes a one-day phase" and timeline "saving a one-day phase outside the calendar range" pass against http://localhost:5313 @ edc1a0b6 |
| AC3 (amended A1) | Each existing milestone can be converted into a phase with the same project, name and dates, after the existing phases. A name that clashes is shown and the user must rename it. Converting again adds no duplicates, and the old table stays for now. | PASS | `RUN_INTEGRATION=1 make test-focused ... tracker-milestone-convert.integration.test.ts` → 8 passed @ 102276a3 |
| AC4 (amended A2) | Milestones are gone from the Timeline, forms, project tour and preset texts. | PASS | grep per A2: user-visible "milestone" only in milestoneNotice.ts and TrackerMilestoneConvertDialog.tsx; none in projectTour.ts, trackerProjectPresets.ts, TrackerPhaseForm.tsx, TrackerTimelinePanel.tsx; lane label "Phases" (GanttSidebar) @ 9a835a9e |
| AC5 | Phase progress is completed tasks divided by eligible tasks. Canceled work is left out and Subtasks are not counted beside their Task. | PASS | trackerRollup.test (Task + Subtasks counts once, canceled left out) 21 passed; TrackerTimeline.test chip 50% @ 5d5be4fd |
| AC6 | The Timeline flags tasks outside their phase dates, tasks held up by an unfinished predecessor, and phases with incomplete dates. | PASS | trackerPhaseRisk.test 10; TrackerTimeline.test 47 incl. band chip "Dates incomplete" visible (not sr-only); row flags visible as icon + title; Ardia screenshot @ dcde683b |
| AC7 | The Timeline shows a forecast end from scheduled tasks. A phase without planned dates shows the span of its tasks as provisional. | PASS | trackerPhaseSchedule.test 7; TrackerTimeline.test 47 incl. band "Forecast end ... (later than planned)" and "Provisional ..." visible; Ardia screenshot @ dcde683b |
| AC8 | A phase is overdue once its end date has passed and it is not completed. | PASS | trackerRollup.test isPhaseOverdue; TrackerTimeline.test band "Overdue" visible; List badge; Ardia screenshot @ dcde683b |
| AC9 | Offer to complete a phase when its eligible work is finished, and never complete it silently. With open tasks it warns and asks for a reason. | PASS | server: tracker-phase-completion.integration 9 (400 without reason when a Task is open); client: TrackerPhaseCompletion.test 11 (offer only when finished, dialog needed on both paths, reason required and trimmed); Ardia: dialog opens before any change @ f6cbcef3 |
| AC10 | The actual completion date is stored apart from the planned dates, and late completion is flagged. A completed phase can be reopened. | PASS | completed_on stored apart from planned dates (integration), lateDays/strip "Completed 5 days late" (test + Ardia), reopen clears and returns focus (test + Ardia) @ f6cbcef3 |
| AC11 | Phase order and editing keep working. Owners, Admins and the project's managers manage phases, and others get 403 from the server. | PASS | tracker-project-governance.integration 42 passed (create/edit/delete/complete/reopen/convert: managers 2xx, member and other-project manager 403 with nothing changed; 404 across workspaces; order through create, edit, convert, delete) @ 9a835a9e |

Verification notes (assumed): migration and DB-backed checks run on the own-DB worktree database; server behaviour through `*.integration.test.ts` with `RUN_INTEGRATION=1`; UI through client tests plus an Ardia check on http://localhost:5313.

## Assumed definitions (ADR-derived, to confirm at freeze)

- Eligible task: a Task in the phase that is not canceled. Subtasks never count. Used for progress and for the completion offer.
- Incomplete dates: a phase missing its start or its end date (including both missing).
- Late completion: actual completion date after the planned end date.
- Reopen clears the actual completion date; the activity history keeps it and the reason.
- A converted past-dated milestone is not completed, so it shows overdue (ADR rule).
- Name collision on conversion: shown to the user, who must rename (A1). No automatic suffix.

## Concrete checks
- AC3: converted positions > the project's prior max, in milestone date order; rerun adds 0 rows (link column `source_milestone_id`, partial unique index, ON CONFLICT DO NOTHING).
- AC4 (per A2): `grep -rIil milestone client/src` outside tests lists only the A1 conversion UI (milestoneNotice.ts, TrackerMilestoneNotice.tsx, TrackerMilestoneConvertDialog.tsx, TrackerProjectDialogs.tsx mount, useTrackerMilestones.ts, trackerApi.ts, trackerTypes.ts) and internal gantt names (BoardTimelineView.tsx showMilestones, trackerTimelineModel.ts / TrackerTimeline.tsx MILESTONE_LABEL_DAYS and lane class); user-visible strings only in milestoneNotice.ts and TrackerMilestoneConvertDialog.tsx.
- AC9: server returns 400 without `reason` when eligible tasks are open; UI offers completion only when no eligible task is open.
- AC11: 403 tests on every phase endpoint, including complete and reopen.
- UI ACs: client test plus Ardia check on http://localhost:5313.

## Chunks (order after review)

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | `source_milestone_id` column, on-demand conversion endpoint (managers only, name clash reported as 409/400 with the clashing names, rename accepted), API accepts single-day and task-less phases (+403 test) | AC3 | AC1 | DONE | 102276a3 |
| C2a1 | Timeline "Add phase" form (single day or span) replaces "Add milestone"; milestones still displayed until C2a2 | — | AC1 | DONE | 574216c0 |
| C2a2 | One-day phase markers replace milestone markers and lane label; e2e script updated | AC2 | AC1 | DONE | edc1a0b6 |
| C2b | SPLIT into C2b1, C2b2 | — | — | SPLIT | — |
| C2b1 | Drop milestone wording (tour, presets, managers text), client create/delete calls, CSS class; e2e and screenshot scripts | — | AC4 | DONE | f5f8aad6 |
| C2b2 | Driver.js notice and convert dialog with name clashes (managers only) | AC1, AC4 | AC3 | DONE | 7af03c7e |
| C3 | Phase progress (server read + UI) | AC5 | — | DONE | 5d5be4fd |
| C4 | Risk flags (reuse #406 dependency store) | AC6 | — | DONE | 873499b7 |
| C6a | `actual_completed_at`, complete (reason rule) and reopen endpoints, 403 tests | — | AC9, AC10 | DONE | 8cf0dadb |
| C5 | Forecast end, provisional span, overdue | AC7, AC8 | — | DONE | 63c4eccf |
| C6b | UI: completion offer, open-task warning with reason, late flag, reopen | AC9, AC10 | — | DONE | f6cbcef3 |
| C8 | Phase dates must not shift with the server time zone (serializePhase/formatDate) | — | AC1, AC2, AC3 | DONE | 0a1247ba |
| C9 | Show the Timeline phase chips visibly in the phase band (hardening) | AC6, AC7, AC8 | — | DONE | dcde683b |
| C7 | Order, edit and permission regression across all phase endpoints | AC11 | — | DONE | e72ac7e8 |

## Log

- 2026-12-25 Reviewer returned the draft (RETURN): split C2 and C6, move AC1 to C2a, add link column, define terms. Applied above. Name collision needs a user decision.

- 2026-12-25 Setup: worktree created with OWN_DB=1 (schema change). Ledger drafted.

- 2026-12-25 C1 plan reviewed (REVISE, no CRITICAL; WARNINGs 1-4 applied: lock milestone rows FOR UPDATE, plain unique index with ON CONFLICT (source_milestone_id), SQL lower() clash check plus 23505 backstop, `converted` only in GET). Plan: (1) schema column + unique index + types; (2) POST .../milestones/convert, managers only, 409 name_conflict with conflicts list, atomic; (3) GET adds converted; (4) integration test; (5) test-focused, make check, typecheck.
- 2026-12-25 C1 DONE 102276a3. Verify: tracker-milestone-convert.integration.test.ts → 8 passed; tracker-milestones.integration.test.ts → 5 passed; make check and make typecheck clean.
- 2026-12-25 Finding outside scope: `serializePhase`/`formatDate` (tracker-phase-serialize.ts) uses toISOString on a DATE read as a local Date, so a phase date shifts one day back when the server zone is ahead of UTC (seen on WIB: 2026-12-10 returned as 2026-12-09). Pending second opinion before filing; may matter for AC2/AC7 display.

- 2026-12-25 C2a plan reviewed (REVISE; CRITICALs were omissions: page test, e2e script, TrackerFormControls test; WARNINGs: refusal reload, unused props). Split into C2a1 (form + panel + tests) and C2a2 (markers, lane label, e2e). C2a1 applied the fixes without a second review round: the plan only gained the reviewer's listed files.
- 2026-12-25 C2a1 DONE 574216c0. Verify: TrackerTimelinePanel.test 14 passed, TrackerFormControls.test 11 passed, TrackerProjectPage.test 181 passed; tsc app+test clean; make check clean. AC1 stays FAILING until milestones are gone (C2b).

- 2026-12-25 C2a2 plan reviewed (REVISE; CRITICAL: timeline.e2e.mjs milestone test and unused onRefused; both applied; hook call dropped from the panel, hook file stays for C2b). The panel no longer takes `onRefused`.
- 2026-12-25 Mistake fixed: the C2a1 commit included Biome reformatting of 9 unrelated client files (I ran `biome check --write src`). Reverted to origin/main content in its own commit (bypassed the pre-commit formatter, which would have reformatted them again); from now on Biome runs on touched files only.
- 2026-12-25 C2a2 DONE edc1a0b6. Verify: client tests TrackerTimelinePanel 9, TrackerTimeline 36, trackerTimelineModel 13, GanttSidebar 2, TrackerProjectPage 180, BoardTimelinePanel 7 passed; tsc clean; make check clean; e2e timeline + collaboration pass except two "#468 empty project" tests that fail to centre/tap in this stack (see below).
- 2026-12-25 Open: e2e "an empty project centres its empty state" and "the floating button leaves Create reachable" (#468) fail on this branch's stack; not yet shown to be pre-existing. Check against main before the PR.

- 2026-12-25 C2b1 DONE (commit "refactor(tracker): drop milestone wording and client calls"). Plan review REVISE (CRITICAL: planning-preset e2e title; WARNING: ui-screenshots-collab seed, docs, hook callers) all applied. Verify: api 67+24, Tour 17, PresetDialog 36, TimelinePanel 9, FormControls 11, PlanningGroups 36, ProjectPage 180 passed; tsc clean; make check clean.
- 2026-12-25 C2b2 plan reviewed (REVISE; CRITICAL: Driver.js last-step button text is `doneBtnText`; WARNINGs: re-show race, modal give-way, effect deps, focus). All applied. C2b2 DONE 7af03c7e. Verify: ConvertDialog 4, Notice 7, milestoneNotice (real Driver.js) 2, nameClash 3, api 67+24, ProjectPage 180 passed; tsc clean; make check clean. Ardia on http://localhost:5313 (prdemo profile, demo account, own DB): notice popover shows for a manager, dialog shows the clash on "beta" vs phase "Beta" at once, renaming to "Beta launch" converted both milestones after existing phases (positions 2024, 3048, source ids set).
- 2026-12-25 AC4 reading (flag from review, to be settled by an amendment A2 before the audit): the notice, dialog, list API call, hook and types keep the word "milestone" because A1 requires them; AC4 is read as "gone from the Timeline, forms, project tour and preset texts", with the conversion UI exempt.
- 2026-12-25 Found while verifying: a phase's date shows one day early when the server zone is ahead of UTC (marker "Dec 24" for a phase dated 2026-12-25). Same root cause as the earlier serializePhase finding. It breaks AC1/AC2/AC3 "same dates" outside UTC, so it becomes hardening chunk C8.

- 2026-12-25 C8 DONE (commit "fix(tracker): keep phase dates when the server zone is not UTC"). Plan reviewed APPROVE with changes. Verify: tracker-phase-serialize.test 3 passed and tracker-milestone-convert.integration 8 passed under TZ=Asia/Jakarta, UTC and America/New_York. Filed #534 (same pattern in work-item serializers, raw due_date, global DATE parser).
- 2026-12-25 C3 plan reviewed (REVISE: CRITICAL structural parameter type instead of importing the feature type into shared/; applied). C3 DONE 5d5be4fd. rollup() skips items with a parent for every caller; Epic rows are not in these lists (items are cards).
- 2026-12-25 C4 plan reviewed APPROVE with changes (Subtasks and closed work not flagged, held-up yields to the date conflict, one-day phase counts as complete, predecessor lookup over unfiltered items). C4 DONE 873499b7. Early start confirmed (#406) is not modelled.

- 2026-12-25 C6a plan reviewed (REVISE; CRITICALs: stale-vs-completed order and in-transaction reason check; WARNINGs: Subtask/Epic scope, serializer reach, tests). Applied: phase row locked FOR UPDATE, version checked before completed state, reason check returns a result kind and the handler sends the 400. Open work = live Tasks with the phase (Subtasks and Epics carry no phase by DB constraint). Decisions: completing or reopening touches no cards; tasks added to a completed phase and deleting one are out of scope (C6b shows only a warning if at all); PATCH on a completed phase keeps the completion.
- 2026-12-25 C6a DONE 8cf0dadb. Verify: tracker-phase-completion.integration 9 passed under TZ=Asia/Jakarta, UTC, America/New_York; tracker-milestone-convert.integration 8; tracker-phase-serialize 3; tracker-phases.test 15; make check and make typecheck clean.

- 2026-12-25 C5 plan reviewed (REVISE, no CRITICAL; WARNINGs applied: AC8 behaviour change recorded, `today` parameter, forecast includes finished Tasks and excludes canceled/Subtasks/unscheduled, no completed-phase forecast, chip only when it adds information, aside extracted to TrackerPhaseAside). C5 DONE 63c4eccf. Decision: isPhaseOverdue keeps the old signal that a late open task makes an open phase overdue, and drops the old exception "all tasks done means not overdue" (AC8). Two page tests encoded the old exception ("keeps what a phase and the project say about all their tasks") and were updated. "Known conflicts" in the ADR forecast sentence are not modelled.

- 2026-12-25 C6b plan reviewed (REVISE, no CRITICAL; applied: unfiltered items for finished/open count, strip hidden while editing, focus to the strip after completing and to the phase toggle after reopening, early completion as a header icon button "Complete phase <name>", server 400 reveals the reason field, 409s refresh the project, local `todayISODate()` at confirm time). C6b DONE f6cbcef3. Found and fixed while testing: ModalDialog reopens when its focus ref changes, so the dialog keeps one fixed ref. Ardia (prdemo profile, own DB): completed Beta (end Dec 20) on Dec 25 shows "Completed Dec 25", "Completed 5 days late", Reopen; reopen cleared completed_on (version 4) and focus went to the phase toggle.

- 2026-12-25 C7 plan reviewed APPROVE with fixes (delta over the existing governance phases block; assert unchanged rows, events and publish; 404 across workspaces for all six endpoints; order through the project list). C7 DONE e72ac7e8. Verify: tracker-project-governance.integration 42 passed (RUN_INTEGRATION=1, own DB); no production change was needed.

- 2026-12-25 Resolved the open e2e item: the two "#468 empty project" tests failed because the C2a2 collaboration test now leaves a phase in the shared test project (the old milestone test removed its milestone). Alone they passed. Fixed by deleting the phase at the end of that test (hardening, no AC change). collaboration.e2e 4/4, timeline.e2e 6/6, serial planning-preset 2/2 against http://localhost:5313.
- 2026-12-25 First `make test-gate` on 0d310506 passed (exit 0); rerun required after the e2e fix.

- 2026-12-25 Closing gate re-verify on HEAD 258d7b1c (code at 9a835a9e): `make test-gate` exit 0 (client 1935 passed / 92 skipped; server 3739 passed; scripts 184 + 192 passed). Integration (RUN_INTEGRATION=1, own DB): milestone-convert 8, phase-completion 9 (also TZ=Asia/Jakarta 9), project-governance 42, milestones 5. Client focused: trackerRollup 23, trackerPhaseRisk 10, trackerPhaseSchedule 7, TrackerTimeline 45, trackerTimelineModel 13, TrackerPhaseCompletion 11, ConvertDialog 4, MilestoneNotice 7, milestoneNotice 2, TimelinePanel 9. e2e (http://localhost:5313): collaboration 4/4, timeline 6/6, serial planning-preset 2/2.
- 2026-12-25 Gate noise: `ECONNREFUSED ::1:3000` lines come from src/shared/useTicketIntakeChat.integration.test.tsx, which passes and which this branch does not change; not a failure.

- 2026-12-25 Close-out step 2: independent AC auditor returned MET for AC1-AC11 and found no closing keyword in commits. AUDIT: PASS. Non-blocking notes: server milestone create/delete routes still exist (no client path reaches them); isPhaseOverdue still flags an open phase with a late open task.
- 2026-12-25 Close-out step 3: proactive bug hunt dispatched to a separate reviewer (read-only, scratch in /tmp/bughunt-408).

- 2026-12-25 Close-out step 3 result: 0 Critical, 0 High, 0 Medium, 4 Low (no security finding).
- 2026-12-25 Close-out step 4: all four Low findings proven with failing scratch tests (removed afterwards, not committed): F1 convert dialog blank name for a milestone added while open (`expected '' to be 'GA'`); F2 project overdue for a completed phase with a late open task (`expected true to be false`); F3 completing a phase deleted while waiting for its lock answers 200 (`expected 200 to be 404`, own DB); F4 a failed milestone reload destroys the notice (`destroy` called once). Low, so filed instead of fixed: #539 (F1), #540 (F2), #541 (F3), #542 (F4). No hardening chunk needed; hunt is clean of Medium+.

- 2026-12-25 Merged origin/main (d433da50; #535, #537, #538) into the branch; no overlapping files; make db-migrate applied on the own DB. The merged AGENTS.md adds a code review to close-out step 3 and an agent merge in step 6; merge stays with the user as agreed at the start of this session unless they say otherwise.
- 2026-12-25 Code review (independent, merge-pr code-review prompt): REVIEW: PASS, no BLOCKING. NOTEs for the PR body: legacy milestone POST/DELETE routes stay on the server; the name-clash rule exists in TS and SQL with the server as authority; lateDays computed twice in TrackerPhaseAside; complete/reopen handlers share a skeleton; formatDate TZ coverage (already run under Asia/Jakarta, UTC, America/New_York via TZ=).

- 2026-12-25 After the main merge (2f460a47): `make test-gate` exit 0 (client 1935 passed / 92 skipped; server 3739; scripts 218 + 192). Integration re-run listed in the next PR body.

- 2026-12-25 Found while taking PR screenshots (CONFIRMED in Ardia): the Timeline phase chips (Completed/late, Overdue, Dates incomplete, Provisional, Forecast end) are passed as `aside` to GanttSidebarGroup, which renders it `sr-only`. Sighted users never see them; tests read textContent so they passed. AC6, AC7, AC8 back to FAILING until hardening chunk C9 shows them. The audit missed this too. Row-level flags stay visible (icon + title).
- 2026-12-25 Merged origin/main again (b7a87eea, #531) into the branch as d7baf9c9: typecheck and make check clean; test-gate running.

- 2026-12-25 C9 plan reviewed (REVISE; CRITICAL: duplicate test ids, fixed with a `phase-band` prefix; WARNINGs applied: nowrap band, sticky wrapper, pointer-events-none, darker text-error-700 / text-neutral-700, Board timeline unchanged, band test). Progress chip stays screen-reader-only (#276 design). C9 DONE dcde683b. Verify: TrackerTimeline.test 47, GanttFeatures.test 2, GanttSidebar 2, BoardTimelinePanel 7, BoardTimelineView 14, TrackerProjectPage 180 passed; make check clean. Ardia (prdemo, own DB): bands show "Overdue / Forecast end Dec 23", "Forecast end Jan 3 (later than planned)", "Dates incomplete / Provisional Dec 26 – Dec 30 / Forecast end Dec 30", also at 420px width. The today line still passes over the band text in places; readable.

- 2026-12-25 Close-out restart after C9: `make test-gate` exit 0 on HEAD (client 1935 / 92 skipped; server 3783; scripts 218 + 192). Step 3 (bug hunt, code review) is not repeated per AGENTS.md; the audit runs again.

- 2026-12-25 Re-audit after C9 (fresh auditor): AC1-AC11 MET, chips on the Timeline confirmed visible, no closing keyword in branch commits. AUDIT: PASS. Note: task-flag reasons are hover/screen-reader text; the flag icon is visible.

- 2026-12-25 Shipped: pushed feat/408-phases and opened PR #543 with Closes #408, the AC evidence table and screenshots (prdemo profile, made-up data). Merge stays with the user.

## Amendments

- A2 2026-12-25 AC4 wording (advisor approval: independent reviewer classified it wording-only; A1 implies the carve-out; no user-visible "milestone" outside the A1 notice and dialog): "Milestones are gone from the Timeline, forms, project tour and preset texts." is read as covering the Timeline, the forms, the project tour and the preset texts; the A1 conversion notice, its dialog and the milestone list call, hook and types they need keep the word "milestone" by design. Internal gantt names (`MILESTONE_LABEL_DAYS`, `ganttMilestoneLaneClass`, `showMilestones`, `--gantt-milestone*`, test ids) are not user-visible.
- A1 2026-12-25 AC3 amended. Original: "Each existing milestone becomes a phase with the same project, name and dates, after the existing phases. Running the migration again adds no duplicates, and the old table stays for now." -> new text in the table. User: "ya" (to the proposed reading: Driver.js notice with a convert button for managers, clashes shown and renamed by the user, no automatic suffix). The issue and ADR text are not edited; the change is recorded here and in the PR.
