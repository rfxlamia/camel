# Hotfix Loop — #478: Transfer project work atomically

- Issue: https://github.com/rfxlamia/camel/issues/478 (Parent #464)
- ADRs: [Project planning in Camel](../adr/2026-12-project-planning.md), "Transfer within a workspace" · [Work items live in one table](../adr/2026-12-work-items-single-table.md)
- Branch: feat/478-transfer-work
- Baseline SHA: c7b6fc54
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch (AGENTS.md standing authorization)
- Limit from the owner: no schema change or migration on this branch.

## Acceptance Criteria (frozen 2026-12-25)

Issue text: **I1** "Teams can move related work together. Preview descendants, placement and incompatible Epic, phase, dependency and current sprint links. Require confirmation, preserve unplaced work, identity, metadata and closed history." **I2** "Test valid Epic scope, standalone and grouped moves, cancellation, stale versions, authorization, cross-workspace rejection and transaction rollback." Also: "Reject unsupported transitions until their corresponding outcome ships."

A *move* is a change that takes a Task out of the project it is in: into another project, or into none. Giving a project to a Task that has none is not a move (assumed: it has no Epic, phase, sprint or dependency to lose, and no project it leaves), so it saves directly as today. Deleting a project, which releases its Tasks through a route of its own, is out of scope.

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | (I1 "Preview … Require confirmation") A move sent without a confirmation, through `PATCH /cards/:id` for a board card or `PATCH /work-items/:key` for a Task without a column, alone or with other fields, also when only a `phaseId` of another project is sent to `/work-items`, answers 409 `project_move` and changes nothing: no card, dependency, sprint log or activity row. The answer lists the Task's live Subtasks, the column it stays in (or that it has none), and by name the Epic, the phase, the current sprint (running or planned, also when the project has sprint planning off) and each dependency (with its direction) that the move removes. Check: server integration test on both routes. | PASS | `tracker-project-move.integration.test.ts`, both routes; full integration run on d5e09ff: 1374 passed, 1 skipped |
| AC2 | (I1 "move related work together", "preserve …"; I2 "valid Epic scope, standalone and grouped moves") The same request with the confirmation of that preview moves the Task, with or without Subtasks, in one transaction. The Task and its Subtasks keep id, key, title, description, column and position (or none), status, priority, comments, attachments, checklist, labels, assignees, estimates and time source, dates and earlier activity (`plan_position` is re-ranked per project), and the Subtasks report the new project. The links named in the preview are gone; a dependency on a deleted Task is removed too, without being listed; nothing else is. An Epic or phase of the target project in the same request is accepted, the old one is refused. The move and each listed dependency are recorded as activity; a running sprint logs the removal; the history of an ended sprint is unchanged; other open clients are told of the move. Giving a project to a Task that has none saves directly, without `project_move`; its Subtasks report the new project and every other field is unchanged. Check: server integration test on both routes. | PASS | `tracker-project-move*.integration.test.ts`, `tracker-sprint-*`; same run |
| AC3 | (I2 "stale versions", ADR "A stale preview requires a fresh review") A stale `version` answers 409 `version_conflict`, with or without a confirmation. A confirmation of a preview that no longer matches (a Subtask was added or removed; the Epic, phase, sprint, a dependency or the column changed; or another target was chosen) answers 409 with the new preview, also when the request has no `version`. Neither changes anything. Check: server integration test. | PASS | `tracker-project-move.integration.test.ts`; same run |
| AC4 | (I2 "authorization, cross-workspace rejection and transaction rollback"; "Reject unsupported transitions") Any member of the workspace may move a Task, as on `main` since #515; someone who is not a member gets 404, as on every workspace route. On both routes a project of another workspace, a deleted project, and a Subtask on its own are refused with a 4xx, also when confirmed. A request to change an Epic's project is refused with a 4xx and changes nothing. When any step of a confirmed move fails, the Task, its Subtasks, its links, the sprint log and the activity log stay as they were. Check: server integration test. | PASS | `tracker-project-move-safety.integration.test.ts`; same run |
| AC5 | (I1 for the member; I2 "cancellation") Wherever a member can change a Task's project (project chip and detail panel of a board card, Task detail page, List row menu, also on the project page), a move first shows a dialog with the content of AC1. Cancel or Escape sends nothing more and the shown project goes back to the stored one (a detail panel keeps its unsaved draft). Confirming sends the same change once more. A changed preview is shown again with a note. When the move also needs a Done Epic reopened, both questions are asked in turn. Check: client tests. | PASS | `apiRequest.moving.test.tsx`, `projectMove.test.tsx`, `ContextPanel`, `CardPlacementChips`, `BoardContext.saveCard`; in `make test-gate` on d5e09ff: exit 0 |
| AC6 | In a real browser, starting from the project page (`TrackerProjectPage`), a member moves a Task with a Subtask, an Epic and a dependency to another project: cancel keeps everything, confirm moves both items and removes the links. Check: e2e in the CI `ui-screenshots` job. | FAILING | waits for the CI `ui-screenshots` job on the PR |
| AC7 | (I1 "Teams can move related work together", ADR "or move the valid hierarchy together") An Epic, with or without Tasks, moves to another project together with its Tasks and their Subtasks. Not possible on this branch: the trigger `cards_check_epic` refuses it (`cards_epic_project_fixed`), and changing it is a schema change. | DEFERRED → #478 (A1) | — |

Because AC7 stays open, the PR says `Refs #478`, not `Closes`, and #478 stays open for it.

## Coverage

| AC | Advanced by | Completed by |
|----|-------------|--------------|
| AC1 | C1 | C2 |
| AC2 | C1 | C3 |
| AC3 | C1 | C2 |
| AC4 | C1, C2 | C3 |
| AC5 | — | C4 |
| AC6 | — | C5 |
| AC7 | — | none (needs schema) |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | `PATCH /cards/:id` previews a move and applies the confirmed one | — | AC1-AC4 | DONE | c17ceec |
| C2 | `PATCH /work-items/:key` does the same for a Task without a column | AC1, AC3 | AC2, AC4 | DONE | a87db45 |
| C3 | Prove metadata, history, refusals and rollback; live event | AC2, AC4 | — | DONE | 425cae8 |
| C4 | Client asks before it moves | AC5 | — | DONE | b31a411 |
| C5 | e2e of a grouped move | AC6 | — | DONE | d5e09ff |

## Log

- 2026-12-25 AC list returned once by an independent reviewer (non-member status, hidden sprint, phase-only move, deleted-task dependencies, metadata list, `TrackerProjectPage`, AC7 split), all points taken over. advisor approval: approved with those wordings; the "first project is not a move" reading is a fair stated default.
- Reviewers run on this session's model: `sonnet`, which AGENTS.md names, could not be started here.

- 2026-12-25 C1 plan reviewed, APPROVED round 1 (no CRITICAL). Plan:

  > 1. **Tests first** — new `server/src/modules/tracker/tracker-project-move.integration.test.ts` on `subtask-harness.test-support.ts` (kind `board`; C2 adds kind `tracker` through the same `describe.each`): unconfirmed move (project→project, project→none, with other fields, with nothing to lose) = 409 `project_move`, preview content, database unchanged; confirmed = links gone, `epic_id`/`phase_id`/`sprint_id` null, Subtasks report the new project, activity rows; stale version; outdated confirmation with and without `version`; first project of a project-less Task saves directly; new Epic/phase of the target accepted, old Epic refused. Red first.
  > 2. **New `server/src/lib/project-move.ts`** — `confirmMoveField` (zod: optional string, max 64); `type ProjectMove` = `{ token, task:{key,title}, from:{id,name}, to:{id,name}|null, column:string|null, subtasks:[{id,key,title}], epic:{key,title}|null, phase:string|null, sprint:string|null, dependencies:[{id,key,title,direction:"blocks"|"blocked_by"}] }`, `token` = sha256 of the rest as JSON; `settleTaskPlacement(trx, {workspaceId, actor, card, projectId, epicId, confirmed})` = `{error}` | `{move}` | `{leftProject, clearsEpic}`. A move is `card.project_id !== null && projectId !== undefined && projectId !== card.project_id`. Order: Epic check, target project live (read under the workspace lock), build preview, compare `confirmed` with `token`, else return `{move}`; on a match delete the Task's `tracker_dependencies` rows (`RETURNING`) and record `tracker_dependency_removed` for those the preview listed. The sprint is cleared and logged by the existing triggers. "Live" sprint = not ended, not deleted, also when `sprints_enabled` is false. Live dependency = same rule as `selectLiveLinks`.
  > 3. **Reuse, remove** — `recordChange` in `tracker-dependency-store.ts` moves to `lib/work-item-dependencies.ts` as `recordDependencyChange` (both use it); `leavesLinkedTasks`/`LINKED_MOVE_MESSAGE` and `EPIC_MOVE_MESSAGE` go once C2 is done; in `taskEpicError` the unchanged pair (same Epic and same project) returns null and everything else is validated, so the old Epic in a new project gives the existing "Choose an Epic from this task's project."
  > 4. **Wire `/cards`** — `resolveCardPlacement` calls `settleTaskPlacement` (only when the version matches, as now) and adds `epic_id: null` when it clears the Epic; `writeCardUpdate` returns `{kind:"move", move}` before any write, and `ok` gets `leftProject`; the activity's `changed` also names `epic` then; `cards-update.ts` parses `confirmMove` next to `reopenAncestors` and answers 409 `{error, code:"project_move", move}`.
  > 5. **Existing tests** that move a card between projects (`tracker-dependency-moves`, `tracker-epic-links`, `cards-taxonomy`, sprint suites) are changed to the new contract through one small helper in the harness (`moveCard`: sends, confirms the preview, expects 200); tests that asserted the old 400 now assert the 409 preview. No schema change.

  Taken over from the review: on a move without an `epicId` the Epic is cleared before the Epic check (W1); the Tracker route keeps its old refusal until C2 (W2); link rows and linked Tasks are locked with NOWAIT, so the retry and not a deadlock settles a race (W3); the "nothing changed" proof also covers links and the sprint log (W4); a test for a move into a Done Epic (W5); the token hashes ids in a fixed order (W6); `selectLiveLinks` moves to `lib` and is shared (W7); `confirmMove` test helper takes a `send` callback (W8); `leftProject` waits for its reader in C3 (I6); keys may be null (I5).
- 2026-12-25 C2 plan reviewed, APPROVED round 1 (no CRITICAL). Plan:

  > 1. **Tests first** — add kind `tracker` to the `describe.each` of `tracker-project-move.integration.test.ts` (made in C1: 409 `project_move` preview, unchanged database, confirmed move, stale version, outdated confirmation, first project saves directly, old Epic refused); plus only here: `{phaseId}` of another project alone is a move, `{statusId, projectId}` together keep working after the confirmation, a column-less Subtask with `projectId`/`phaseId`/`epicId` gives 400 (`SUBTASK_PLACEMENT_MESSAGE`) instead of a database error, and a target project deleted between parse and write gives 400. Red first.
  > 2. **`tracker-item-update-write.ts`** — `placementRefusal` becomes `resolvePlacement`: same locks and stale-version skip as now, selects `item_type` too, refuses a Subtask, then calls C1's `settleTaskPlacement` (`lib/project-move.ts`). It returns `{error}`, `{move}` or `{leftProject, clearsEpic}`; `writeTrackerUpdate` returns `{kind:"move", move}` before any write, sets `epic_id: null` when the Epic goes, names `epic` in `changed`, and puts `leftProject` on `ok`.
  > 3. **`tracker-item-update.ts`** — parses `confirmMove` next to `reopenAncestors` and answers 409 with the same body helper as `/cards`. `isStatusOnlyUpdate` and `updateBoardCardViaTracker` stay as they are (no project there).
  > 4. **Clean up** — `leavesLinkedTasks`, `LINKED_MOVE_MESSAGE` and `EPIC_MOVE_MESSAGE` lose their last caller and are removed; the tracker halves of the existing suites follow the new contract with the C1 harness helper. No schema change.

  Taken over from the review: `plan_position` is derived from the locked row, not the one read before the transaction (1); project and phase are checked again inside the transaction (2); `parsed` is never changed, because the attempt can run again (3); the mocked suite `tracker-items.write.test.ts` gets a realistic row (4); the Done Epic sequence is tested on both routes (5). No route gives a column-less Task a column, so "the column changed" of AC3 is tested for Board cards only.
- 2026-12-25 C3 plan reviewed, APPROVED round 1 (no CRITICAL). Plan:

  > 1. **Tests first**, in a new `tracker-project-move-safety.integration.test.ts` (the C1 file is long), both routes: a Task and its Subtask with description, dates, priority, label, assignee, checklist item, comment, attachment row and time estimate keep all of it, their ids, keys, columns, positions and earlier activity after a confirmed move; the history of an ended sprint (`GET /tracker/sprints/:id/history`) is equal before and after moving a finished Task of it.
  > 2. **Refusals**: a member who is neither Owner, Admin nor project manager can move; a non-member gets 404; a project of another workspace, a deleted project, and a Subtask on its own get 4xx, also with a `confirmMove`; an Epic's key on `PATCH /work-items/:key`, its id on `PATCH /cards/:id` and `projectId` on `PATCH /tracker/epics/:id` get 4xx. Each compares everything stored before and after.
  > 3. **Rollback**: a test-only trigger on `card_events` that raises for one event type (created and dropped in the test) makes a confirmed move fail at the dependency record and, separately, at the final update record; Task, Subtasks, links, sprint log and activity are unchanged and nothing is published.
  > 4. **Live event (red test first)**: after a confirmed move both routes also publish `tracker.project.updated`, once, next to `card.updated` / `tracker.updated`, because the old project's Epics, links and Subtask rows changed for other open clients, which reload on that event already. `settleTaskPlacement` returns `leftProject`, the write results carry it on `ok`, the two route files publish. No event for a first project or any other edit. `tracker-sprint-live` expectation for the project change gets the second event.
  > 5. No schema change; no new abstraction. If a proof in 1-3 fails, the fix is part of this chunk when it is small, else a new chunk.

- 2026-12-25 C4 plan reviewed, BLOCKED round 1, APPROVED round 2. Plan as approved:

  > Server contract: a PATCH that takes a Task out of its project answers 409 `{ code:"project_move", error, move:{ token, task:{key,title}, from:{id,name}, to:{id,name}|null, column:{id,name}|null, subtasks:[{id,key,title}], epic:{id,key,title}|null, phase:{id,name}|null, sprint:{id,name}|null, dependencies:[{id,key,title,direction:"blocks"|"blocked_by"}] } }`; the same body with `confirmMove: token` applies it; a changed preview answers the 409 again.
  > 1. **Tests first** — new `client/src/shared/apiRequest.moving.test.tsx` with the real client and `renderPromptHost` (content of a grouped move and of one with nothing to lose, taking a Task out of its project, confirm resends once with the token, Cancel/Escape send nothing, a changed preview asks again with the note, move then reopen asked in turn with both answers sent, no host or a 409 without `move` = refusal passed on). New `client/src/features/tracker/projectMove.test.tsx` in the style of `trackerCompletion.test.tsx` (real client + host): row menu (`createTrackerItemChanges`, shared by the project page and the Board's List) and Task detail page. `boardCompletion.test.tsx`-style tests for `saveCard`, the project chip and the detail panel (Escape on the question keeps the panel open with its draft and URL). Red first.
  > 2. **`shared/workItemPrompts.ts`** — `type ProjectMove` and prompt kind `move`. **`shared/apiRequest.ts`** — `ApiError.move`; `sendAskingToReopen` becomes one loop that knows both questions, collects the answers (`reopenAncestors`, `confirmMove`) and sends them with the original body; `changed` is per question. One decline error for both: `reopen_declined` is renamed `change_declined`; it and `project_move` are in `REFUSAL_CODES`.
  > 3. **`shared/WorkItemPromptHost.tsx`** + new `shared/MoveTaskText.tsx` — "Move CA-8 to Release?" / "Take CA-8 out of Launch?": the Task, "Column: In Progress (stays the same)" or "No column (stays the same)", Subtasks that come along, links that are removed. Only the lists scroll, as one focusable labelled region; title, note and buttons stay in view. The "changed in the meantime" paragraph of `ReopenText` is shared. Cancel has the focus; primary "Move task" / "Take out".
  > 4. **What is shown while the question is open and after a no** — `trackerItemChanges.changeProject`: when the Task has a project already, no optimistic change and no rollback (`optimistic: c`, `rollback: (l) => l`), so the row stays, and a newer row that arrives meanwhile survives; a first project stays optimistic as today. `UnifiedListMetadata` closes its menu on a project pick, so its "More properties" button is what the dialog returns the focus to. `TrackerRow`'s own project picker goes through the same `changes`. `useContextPanelEditor.save` ignores a second click while a save runs. `BoardProvider.saveCard` shows `refusalMessage(err)` before its connection text. The outdated comment in `trackerItemPatch.ts` goes.
  > 5. No other caller changes: chip and detail page are not optimistic, and `WorkItemPromptHost` is mounted in both layouts. Files stay under 300 lines.

  Taken over from the review and the red tests: the row menu is always rendered, so it can give the focus back, and it closes only on a pick that leaves the project.
- 2026-12-25 C5 plan reviewed, APPROVED round 1 (no CRITICAL). Plan:

  > 1. New subtest at the end of the one test in `scripts/e2e/serial/planning-epics.e2e.mjs`? No: that file asserts counts of its own project. Instead extend `scripts/e2e/serial/subtasks.e2e.mjs`, whose signed-in page, Task, two Subtasks and Epic are exactly the group needed: no new sign-in and no page load (navigation inside the app), so the CI login budget is unchanged.
  > 2. After the last subtest (state: Task in progress, one Subtask done, one open, Epic in progress) the setup creates over the API a second project and a second Task of the first project, and a dependency from that Task to the group's Task.
  > 3. "move the Task with its Subtasks to another project": open the project page (`TrackerProjectPage`), List; row menu → Project → the second project; the dialog "Move <key> to <name>?" lists both Subtasks, the Epic and "Blocked by"; Cancel → dialog gone, focus on the row's "More properties" button, row still there, stored Task, Epic and dependency unchanged; again, "Move task" → answer 200; stored: same id and key, new project, no Epic, both Subtasks report the new project, the first project's dependencies are empty; the row leaves the first project's List and is on the second project's List.
  > 4. Clean-up deletes the second Task and the second project too, best effort like the rest. The header comment names #478.
  > 5. Playwright cannot run in this container: check with `node --check`, Biome and by comparing every name and selector with the components; the CI `ui-screenshots` job runs it. That job is the red/green evidence of AC6.

  Deviation: the blocking Task starts in Backlog, so it takes no room in the Task's column. The API steps of the subtest were run against a real server in a throwaway integration test (same answers as the e2e expects).

## Amendments

- A1 2026-12-25 AC7 deferred, it stays on #478 — user: "yang perlu perubahan schema dan migrasi, biar aku saja." (schema changes and migrations are the owner's).
- A2 2026-12-25 (advisor approval) AC2's `plan_position` re-ranking applies to a Task without a column only; a Board card has none. AC3's "the column changed" is tested for Board cards only, because no route gives a column-less Task a column. The targets do not change.
