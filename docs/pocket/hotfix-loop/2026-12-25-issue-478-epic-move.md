# Hotfix Loop — #478: Move an Epic with its work to another project

- Issue: https://github.com/rfxlamia/camel/issues/478 (Parent #464)
- ADRs: [Project planning in Camel](../adr/2026-12-project-planning.md), "Transfer within a workspace" and "Hierarchy and lifecycle" · [Work items live in one table](../adr/2026-12-work-items-single-table.md)
- Earlier loop: [transfer work](2026-12-25-issue-478-transfer-work.md) (PR #533). It met AC1-AC6 and deferred AC7 (Epic moves) because it could not change the schema.
- Branch: feat/478-epic-move
- Baseline SHA: 4a719305
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off
- Pacing: batch (AGENTS.md standing authorization)
- Schema: the owner approved additive, idempotent changes on 2026-12-25.

## Acceptance Criteria (frozen 2026-12-25)

These are AC7 of the earlier ledger, split into testable parts. Issue text: "Teams can move related work together. Preview descendants, placement and incompatible Epic, phase, dependency and current sprint links. Require confirmation, preserve unplaced work, identity, metadata and closed history." and "Test valid Epic scope, standalone and grouped moves, cancellation, stale versions, authorization, cross-workspace rejection and transaction rollback."

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| E1 | `PATCH /tracker/epics/:id` with a `projectId` of another project and no confirmation answers 409 `project_move` and changes nothing, also for an Epic without Tasks. The current `projectId` is not a move and needs none. The answer names the Epic, both projects, every live Task of the Epic (completed and canceled ones included) with its column (or that it has none) and its live Subtasks, and every link the move removes: each Task's phase and current sprint (running or planned), and each dependency between a moving Task and a Task that stays. Check: server integration test. | PASS | `tracker-epic-move.integration.test.ts` → 11 passed @ cc68bbbf |
| E2 | The same request with the confirmation of that preview moves the Epic, with or without Tasks, together with its Tasks and Subtasks, in one transaction. All keep id, key, title, description, column and board position (or none; a Task without a column is re-ranked in the target's `plan_position`), status, comments, attachments, checklist, labels, assignees, estimates, dates and earlier activity; Tasks keep the Epic, Subtasks report the new project. The Epic keeps its state; a Done or Canceled Epic moves without being reopened. `title`, `description` and `state` in the same request are applied in the same transaction under the usual rules (Done is judged on all the Epic's Tasks), and a refusal leaves everything unchanged. The Epic and every moved Task get a new `version`. The named links are gone, a dependency on a deleted Task too; a dependency between two moving Tasks stays and counts in the new project. A running sprint logs the removal of each of its Tasks, a planned sprint just loses them, the history of an ended sprint is unchanged. The move is recorded as activity for the Epic and each Task. `tracker.project.updated` is published once after the commit, not for a preview or a refusal. A deleted Task of the Epic stays in its project and loses the Epic. Check: server integration test. | PASS | `tracker-epic-move*.integration.test.ts` → 11 + 22 passed @ 4f4a6a1a |
| E3 | Any member of the workspace, also one who is not Owner, Admin or project manager, can move the Epic. A stale `version` answers 409 `version_conflict`, with or without a confirmation; a confirmation of a preview that no longer matches (a Task or Subtask joined or left, a phase, sprint, dependency or column changed, another target) answers the new preview. A non-member, an Epic of another workspace and a deleted Epic get 404. No project (`null`), a project of another workspace or a deleted project is refused with a 4xx, also when confirmed. A failure at any step leaves Epic, Tasks, links, sprint log and activity as they were. Nothing changes in any of these refusals. Check: server integration test. | PASS | `tracker-epic-move*.integration.test.ts` → 11 + 22 passed @ 4f4a6a1a |
| E4 | The database still refuses an Epic that changes workspace, or that changes project while any card keeps it as its Epic in the old project. A Task that joins or leaves the Epic, or gains a Subtask, while it moves is never split between two projects: it moves with it, stays behind in the old project without it, shows in a new preview, or is refused. The schema change is additive and `make db-migrate` succeeds twice in a row on a database that already has the old trigger. Check: server integration test on the database and on concurrent requests, plus the migration run. | PASS | `tracker-epic-move*.integration.test.ts` → 11 + 22 passed @ 4f4a6a1a |
| E5 | On a project's Planning view a member can move an Epic to another live project of the workspace; only those are offered. A dialog shows everything E1 lists first; Cancel or Escape sends nothing more and the Epic stays; confirming sends the same change once more, and the Epic and its Tasks leave the old project's Planning view; a changed preview is shown again with a note; a refused or failed request shows its message and the Epic stays. Check: client tests. | PASS | `epicMove.test.tsx` → 8 passed with the dialog fix c6664f25; first 7 passed; tracker and shared client tests 1193 passed @ c574abbf |
| E6 | In a real browser a member moves an Epic with a Task and a Subtask to another project: cancel keeps everything, confirm moves all of them. Check: e2e in the CI `ui-screenshots` job. | PASS | local Chromium against the own-DB stack: `subtasks.e2e.mjs` 8 of 8 @ 0e138783; CI `screenshots (UI)` pending |

E1 and E2 replace one clause of the earlier AC4, "A request to change an Epic's project is refused with a 4xx". The existing test of that clause in `tracker-project-move-safety.integration.test.ts` changes with it: `PATCH /cards/:id` and `PATCH /work-items/:key` still refuse an Epic, `PATCH /tracker/epics/:id` now asks.

Stated assumption (E2): a deleted Task loses the Epic instead of moving, because the preview never shows it and keeping the link would leave an Epic of another project on it. No route restores a Task today; a future Trash restore brings such a Task back without its Epic.

## Coverage

| AC | Advanced by | Completed by |
|----|-------------|--------------|
| E1 | — | C1 |
| E2 | C1 | C2 |
| E3 | C1 | C2 |
| E4 | C1 | C2 |
| E5 | — | C3 |
| E6 | — | C4 |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Schema lets an Epic move with its Tasks; the route previews and applies the move | E1 | E2, E3, E4 | DONE | cc68bbbf |
| C2 | Prove preserved details, stale, refused, rollback and concurrent cases | E2, E3, E4 | — | DONE | 4f4a6a1a |
| C3 | Planning view moves an Epic and shows the preview | E5 | — | DONE | c574abbf |
| C4 | e2e of an Epic move | E6 | — | DONE | 0e138783 |
| H1 | hardening: name both projects in the Move Epic dialog | E5 | — | DONE | c6664f25 |

## Log

- 2026-12-25 AC list returned once by an independent reviewer (closed Epics, combined edits, version bumps, plain-member case, event name, migration check); all points taken over.

- 2026-12-25 C1 plan reviewed, APPROVED round 1 (no CRITICAL). Plan:

  > C1: the schema lets an Epic move with its Tasks; PATCH /tracker/epics/:id previews and applies the move (ACs E1, E2 complete; E3, E4 advanced).
  >
  > 1. Tests first (red): new server/src/modules/tracker/tracker-epic-move.integration.test.ts on subtask-harness + project-move-harness: 409 preview content with unchanged database (also an Epic without Tasks); confirmed move with a board Task, a column-less Task (re-ranked plan_position), completed/canceled Tasks, a Subtask, phase, running + planned sprint, an internal and a crossing dependency, a link to a deleted Task, a deleted Task of the Epic (stays, loses epic_id), Done Epic, combined title/description/state, version bumps, activity, one tracker.project.updated, ended sprint history unchanged; database refuses a partial move. The existing "an Epic" case in tracker-project-move-safety.integration.test.ts changes: /cards and /work-items still refuse, /tracker/epics/:id now asks.
  > 2. schema.sql (additive, idempotent): cards_check_epic keeps refusing only a workspace change (constraint cards_epic_project_fixed); new function cards_check_epic_move + DROP TRIGGER IF EXISTS / CREATE CONSTRAINT TRIGGER cards_check_epic_move AFTER UPDATE OF project_id ON cards DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (an Epic's project changed): at commit raise cards_epic_project_fixed if any card (live or deleted) has epic_id = the Epic and a project_id different from the Epic's current one. So the Epic row is written first, then its Tasks, and cards_check_epic on each Task sees the new project (an open Task never sits under a Done Epic, so check_open cannot refuse).
  > 3. lib/work-item-dependencies.ts: removeTaskLinks takes `taskIds` and removes only links with exactly one end in that set, links to deleted Tasks included; same NOWAIT partner locks, records the listed live ones. The single-Task caller in lib/project-move.ts behaves as before.
  > 4. New modules/tracker/tracker-epic-move.ts (<300 lines), run inside updateEpic's transaction. Locks: updateEpic with a projectId takes lockWorkspaceMutation (exclusive, chosen before anything is locked, never upgraded) and the whole transaction runs in retryWhileBusy (busy -> 409 TASKS_BUSY); the Epic row, then its Task rows (read after the Epic lock, ordered by id) are locked FOR NO KEY UPDATE NOWAIT, so a writer that holds a row and then needs the workspace or the Epic loses no deadlock: we retry. Target must be a live project of the workspace (liveProject with lock). Preview = {token, epic, from, to, tasks:[{id,key,title,column,phase,sprint,subtasks}], dependencies:[{task, other, direction}]}, token = sha256 as in lib/project-move.ts; unless confirmed equals token return {move} with nothing written. Else: setSprintLogActor (before any write), set the Epic's project, clear epic_id of its deleted Tasks, removeTaskLinks, set tracker_dependencies.project_id of the links between moving Tasks, update each Task (project_id, phase_id null, plan_position via endOfBucketPosition for column-less ones one at a time in their current order, version+1, updated_at; sprint is cleared and logged by the existing triggers), recordActivity per Task ("update" for a board card, "tracker_item_updated" otherwise, changed ["project","phase"?,"sprint"?]).
  > 5. tracker-epic-store.ts updateEpic + tracker-epics.ts: body accepts projectId (positive int, not nullable) and confirmMove (confirmMoveField); title/description/state in the same request go through the existing code in the same transaction (a refusal rolls back the move: decide state/completion before the move writes anything); the Epic's version is bumped and its activity names "project" in changed. A projectId equal to the current one is no move. Route answers 409 {error, code:"project_move", move}, 400 for a bad target, publishes tracker.project.updated once. Check: focused integration tests, make check, make typecheck, make db-migrate twice on a database that has the old trigger.

  Taken over from the review: `updated_at` only on column-less Tasks; tests compare what is preserved, a refused `state: done` with a confirmed move, and an empty Epic; the Task and Epic previews share one read module; merged `plan_position` order is phase position, then `plan_position`, then id.

- 2026-12-25 C1 DONE cc68bbbf. Verify: epic move suite 11 passed, epics 23, task move 28 + 17, `make check`, `make typecheck`; `make db-migrate` twice on the database that had the old trigger: "Schema applied." both times. E2's proof that comments, attachments, checklist, labels, assignees and estimates survive needs items that have them, so E2 is completed by C2.

- 2026-12-25 C2 plan reviewed, APPROVED round 1 (no CRITICAL). Plan:

  > C2: prove the preserved details, stale, refused, rollback and concurrent cases of an Epic move (ACs E2, E3, E4). Tests only; a failing proof is fixed in this chunk when small.
  >
  > 1. Move `fill` (description, dates, priority, time source, label, assignee, estimate, comment, checklist item, attachment) from tracker-project-move-safety.integration.test.ts into project-move-harness.test-support.ts, unchanged, so both safety suites share it. New tracker-epic-move-safety.integration.test.ts (own BASE): every filled detail of a board Task, a column-less Task and a Subtask is equal after a confirmed move, rows and ids included, earlier activity untouched.
  > 2. Refusals, each compared with `everything()` and no published event: a plain member (not Owner/Admin/manager) can move; a non-member, an Epic of another workspace and a deleted Epic get 404; `projectId: null`, a foreign project, a deleted project and an unknown id get 400, with and without a confirmation; a stale version gets 409 version_conflict with and without one; an old confirmation gets the new preview after each of: a Task joins, a Task leaves, a Subtask is added, a phase, sprint, dependency or column changes, another target is chosen.
  > 3. Rollback: the test-only trigger on card_events used by the Task suite, raising for tracker_dependency_removed, for a Task's "update" and for tracker_epic_updated; each gives 500, nothing changes, and the same request succeeds without the trigger.
  > 4. Concurrency with `during(...)`: an uncommitted link of a Task to the Epic, an unlink, and a new Subtask while a confirmed move runs (it retries, then answers the new preview); on the database, a link held open makes the Epic's raw project change fail at commit, and a link that waits for a moving Epic is refused; several rounds of a confirmed move raced against PATCH /cards linking another Task: never a 500, and no card ever has an Epic of another project.

  Taken over from the review: the link and unlink cases release their holder from the mocked retry delay and assert it ran; the Subtask case waits on the workspace lock instead; the raced rounds are replaced by both forced orders; a removed Subtask is added; link rows are compared with their project; shared setup moves into the harness.

- 2026-12-25 C2 DONE 4f4a6a1a. Verify: safety suite 22 passed, move suite 11, Task move suites 17 + 28, `make check`. With `.noWait()` removed, 5 of the 22 fail (the concurrency cases and the ones after them), so they can fail.
- 2026-12-25 Outside this chunk: `tracker-project-move` "sees a link that is being added, and waits for one being removed" (from #533) failed twice and then passed twice with no change; it releases its holder after a fixed 150 ms.

- 2026-12-25 C3 plan reviewed, APPROVED round 1 (no CRITICAL). Plan:

  > C3: on the project's Planning view a member moves an Epic to another project after the preview (AC E5).
  >
  > 1. Tests first: new client/src/features/tracker/epicMove.test.tsx with the real API client and prompt host (serveWorkItems), rendering TrackerPlanningPanel with the real useProjectEpics: the picker offers only the workspace's projects (none when there is no other); the dialog shows Epic, both projects, each Task with column or "no column", Subtasks, and every lost link; Cancel/Escape send nothing more, the Epic stays, focus returns to the picker; confirm sends the same body plus confirmMove, the Epic leaves the list, Tasks are reloaded, a toast says where it went and focus moves to "New epic"; a second 409 shows the dialog again with the changed note; a refused/failed request toasts its message and the Epic stays.
  > 2. shared/workItemPrompts.ts: type EpicMove, prompt "move" takes ProjectMove | EpicMove; shared/apiRequest.ts types `move` alike (the loop already resends with confirmMove); shared/MoveTaskText.tsx renders the Epic form ("Move CA-1 to Release?", button "Move Epic", same scrolling region and line lists).
  > 3. features/tracker/trackerEpicApi.ts: patch accepts projectId. TrackerEpicSection: in the open body a labelled "Project" shared compact Select (aria-label "Project of CA-1", value = stored project, aria-disabled while saving), shown only when there is another project.
  > 4. TrackerPlanningPanel: moveEpic uses useProjectEpics' `remove` (expose it) so the Epic leaves only on success and the list reloads either way; on success onReload() and toast; errors through versionedSaveError like changeState. TrackerProjectPage passes the workspace's projects (useTrackerProjectData returns `projects`).

  Taken over from the review: existing panel tests pass `projects`; focus moves to "New epic" in an effect and only when it fell to the page; an Epic move is told apart by `tasks`; an Epic without Tasks says so; a save in flight ignores a second pick.

- 2026-12-25 C3 DONE c574abbf. Verify: `epicMove.test.tsx` red (module without picker) then 7 passed; `src/features/tracker` and `src/shared` 1193 passed; `make check`, `make typecheck`.

- 2026-12-25 C4 plan reviewed, APPROVED round 1 (no CRITICAL). Plan:

  > C4: browser check of an Epic move (AC E6).
  >
  > 1. Extend scripts/e2e/serial/subtasks.e2e.mjs (no new sign-in, so the CI login budget is unchanged) with a last subtest "move an Epic with its Task and Subtasks (#478)", after the Task move: create an Epic in the target project over the API, put the moved Task (with its two Subtasks) under it.
  > 2. On the target project's Planning view: open the Epic, choose the first project in "Project of <key>"; assert the dialog "Move <key> to <name>?" lists the Task with its column and both Subtasks; Cancel: dialog gone, focus on the picker, stored Epic/Task/Subtasks unchanged. Choose again, "Move Epic": answer 200, stored Epic, Task and Subtasks report the first project and the Task keeps the Epic; the Epic section leaves the target's Planning and appears on the first project's.
  > 3. Header comment names it; the existing clean-up (Subtasks, Task, then both projects) covers the new Epic.
  > 4. Run the serial file locally against this worktree's own-DB stack (make wt-dev, BASE_URL=http://127.0.0.1:5323, npm run test:e2e:serial for this file); CI's ui-screenshots job runs it too. Red evidence: the picker does not exist on the previous commit's client.

  Taken over from the review: focus the picker before choosing; load Planning with a page load so the Epic list is current; wait for the confirmed PATCH only once the dialog is up; red is the client before C3, not the previous commit.

- 2026-12-25 C4 DONE 0e138783. Verify: `node --test scripts/e2e/serial/subtasks.e2e.mjs` → 8 passed, "move an Epic with its Task and Subtasks (#478)" among them. No red run against the client before C3 was made; the picker it uses did not exist there.

- 2026-12-25 Close-out on 37fcf4cc (last code commit 0e138783): `make test-gate` exit 0 (server 1934 passed, client 3809). `make test-integration`: 3209 passed, 2 failed and 1 suite failed in setup, all outside this change and passing alone: duplicate user id in `members.notification`, dates off by one under UTC+7 in `work-items.merged`, `ECONNRESET` in `work-item-unified` (#321).
- 2026-12-25 Independent audit: E1-E5 MET, E6 MET pending CI, AC1-AC6 not regressed, no closing keyword in a commit (AUDIT: PASS).
- 2026-12-25 Code review by another reviewer: REVIEW: PASS, no BLOCKING and no security finding. Notes are listed in the PR body.
- 2026-12-25 Proactive bug hunt, once, by a third reviewer: nothing Critical, High or Medium. One Low (a busy Epic move says "this task"), filed as #550. The timing dependent test of #533 is filed as #549 (the code reviewer agreed it needs fixing).
- 2026-12-25 PR screenshots (before, after, dialog) added to #551 once Ardia was running.

- 2026-12-25 Merged origin/main (#548) as bc50b6d7, no conflicts. `make db-migrate` on own DB: "Schema applied.". `make test-gate` exit 0; `make test-integration` 3222 passed, 4 failed (UTC+7 date offset, port clash), their files pass alone. Fresh audit: AUDIT: FAIL on E5 only (the dialog named the source project only above lost links).
- 2026-12-25 H1 plan, reviewed by another reviewer (APPROVED, round 1; 2 WARNINGs: redo close-out and refresh the screenshot, add `break-words`): add "From {from} to {to}." under the Epic title in `MoveEpicText`; test first with no Tasks and no links.
- 2026-12-25 H1 DONE c6664f25. Red: 1 failed, 7 passed; green: 8 passed. `make check`, `make typecheck` exit 0. `make test-gate` on c6664f25 exit 0 (server 1934, client 3839). Fresh audit on c6664f25: AUDIT: PASS. Dialog screenshot retaken.

- 2026-12-25 CI on c8891a90: the run that finished was green, but two runs cancelled by the push and body edits left a cancelled matrix check that the merge gate counts as failed. A new ledger commit gives the gate a clean head; code is unchanged since c6664f25.

## Amendments
