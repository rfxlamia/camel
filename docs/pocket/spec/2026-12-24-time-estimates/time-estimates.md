# Optional time estimates

**Date:** 2026-12-24
**Status:** approved
**Issue:** [#410](https://github.com/rfxlamia/camel/issues/410), parent [#238](https://github.com/rfxlamia/camel/issues/238)
**ADR:** [Project planning in Camel](../../adr/2026-12-project-planning.md), "Estimates, capacity and reporting"

## Summary

A project can turn on time estimates in hours and minutes. Each assignee has their own part of a Task, or the Task adds up its Subtasks. Nothing ever requires an estimate, and every total says how much work has none.

## Decisions by the product owner (2026-12-24)

1. An estimate always belongs to an assignee. A Task without assignees cannot be estimated and counts as not estimated.
2. Only managers switch a Task between its assignees and its Subtasks.
3. Managers ask for estimates from the Task page for one Task, and from a sprint on Planning for its Tasks. Each person gets one notification per request.
4. A short spec, then `hotfix-in-loop` in one pull request.

## Terms

- "Manager": a manager of the project, or a workspace Owner or Admin. "Member": any member of the workspace.
- "Part": the time one assignee estimates for one Task or Subtask, in whole minutes, from 0 to 599,999 (9,999 h 59 min). A missing part is unknown, which is not 0.
- "Estimate" of a Task or Subtask: `minutes`, the sum of its known parts, or unknown when none is known; and `missing`, how many parts are unknown. An item that has no assignees has unknown minutes and 1 missing. When a Task adds up its Subtasks, its parts are its live Subtasks that are not canceled, and one counts as missing when anything in it is missing. Without such Subtasks the Task has unknown minutes and 1 missing.
- "Fully estimated": `missing` is 0.
- "Open": neither completed nor canceled.

## Acceptance criteria

### R1 Optional per project

- E1.1 Given a project that never turned estimates on, Then no estimate, total or request shows anywhere, its ended sprints show no estimates, item reads report `estimate: null`, and the estimate endpoints answer 409.
- E1.2 Given estimates are on with values, When a manager turns them off, Then parts, live totals, requests and reminders disappear and the endpoints answer 409, and the values stay. A running sprint keeps recording, and an ended sprint's recorded estimates stay visible in its history. When they are turned on again, the same values, sources, drafts and unanswered requests are back.
- E1.3 A Task without a project has no estimate. A Task that moves to another project keeps its stored parts, which show when that project has estimates on. A Subtask follows its Task's project. An Epic has no estimate (404).

### R2 Parts

- E2.1 Given an assignee, When they save 2 h 30 min, change it to 0, or clear it, Then their part is 150, 0 or unknown, and a reload shows 0 apart from unknown. Values below 0, above the maximum, not whole, or minutes above 59 in the form are refused (400 from the server).
- E2.2 Given a member, When they save the part of someone else, Then 403, unless they manage the project. Nobody can save a part for a person who is not an assignee of the item (400).
- E2.3 Given two people change the same part, When the second sends an outdated previous value, Then 409 and the first stays. Two assignees who each save their own part never conflict.
- E2.4 Every change of a part records who changed it, whose part it is, and the old and new value, in the item's activity, in the same transaction. The activity shows it in words.
- E2.5 Given an assignee is removed, Then their part no longer counts. When they are assigned again, it is back.
- E2.6 Given a Task that adds up its Subtasks, When anyone saves a part of the Task itself, Then 409 and nothing changes.

### R3 One time source

- E3.1 A Task counts either its assignees' parts or its Subtasks' estimates, never both. It starts with its assignees; adding Subtasks never switches it. A Subtask always counts its assignees' parts (switching one is refused with 400).
- E3.2 Given a manager chooses the other source, Then a preview shows the estimate now and after, and which people or Subtasks have none. Nothing changes until they confirm. The parts of the source that is left are kept and return on switching back.
- E3.3 Given anything the preview shows changed after it was loaded, in either source, including who is assigned and which Subtasks count, When the manager confirms, Then 409, nothing changes, and a fresh preview shows.
- E3.4 Given a member who is not a manager, When they switch, Then 403. The UI does not offer it.
- E3.5 The switch and its old and new estimate are recorded in the Task's activity.

### R4 Divide equally

- E4.1 Given an item with 3 assignees, When a manager enters 10 h and chooses to divide it equally, Then a preview shows each person's part, and confirming saves 200 minutes each. Minutes that do not divide go one each to the first people by name, so that the parts always add up to what was entered.
- E4.2 Dividing replaces known parts; the preview names each old value. An outdated preview gets 409 as in E3.3. A member who is not a manager gets 403. An item without assignees, or one that adds up its Subtasks, is refused (400, 409).
- E4.3 Nothing else ever fills in a part: assigning people, removing them or adding Subtasks leaves unknown parts unknown.

### R5 Requests

- E5.1 Given a Task, When a manager picks some of the people with missing parts and an optional deadline, Then each of them is asked for their missing part, and gets one notification that opens the Task. When the Task adds up its Subtasks, the people are those with missing parts in its open Subtasks, whether or not they are assigned to the Task, and they are asked for those parts.
  A part can be asked for only while it counts in its Task's estimate: the parts of a Subtask only while its Task adds up its Subtasks.
- E5.2 Given a planned or running sprint on Planning, When a manager asks for estimates, Then they choose among the people with missing parts in its open Tasks, and each chosen person gets one notification with the number of tasks, which opens the project's Planning.
- E5.3 Asking a person again for the same item updates the deadline and notifies them again; it never creates a second request for it. People without a missing part are not asked. A deadline before today in the workspace time zone gets 400. A member who is not a manager gets 403. A request that would ask nobody gets 400. The manager who asks themself gets no notification.
- E5.4 Given a person was asked, When they save a draft, Then only they see it, no total changes, and it is there after a reload. When they submit, the value becomes their part and the request is answered. Anything else that makes the part known also answers it: the person's own field, a manager's edit, or dividing. Clearing the part later does not ask again.
- E5.5 Given open requests, Then Planning lists "Estimates asked of you" to that person, with each item, its deadline, their draft, and fields to save a draft or submit. The Task page offers the same for its own request.
- E5.6 Given unanswered requests whose deadline is today in the workspace time zone, Then the person gets one reminder for the project once that day has begun, also when several server processes run or the server was down at midnight. It opens the project's Planning. A request made today for today sends no reminder, because the person was just asked.
- E5.7 A request no longer counts, shows or reminds while its person is not an assignee of the item, the item is deleted or closed, the item's source does not count that part, or the project has estimates off. It counts again when that ends, if it is still unanswered.
- E5.8 Given a planned sprint with unanswered requests, When a manager starts it, Then the UI says whose answers are missing and offers to start anyway. The start itself is never refused because of estimates.

### R6 Sprints

- E6.1 Given a sprint starts, Then the log stores each original Task's estimate (`minutes` and `missing`) with its original scope. A Task added later stores its estimate as it is when the change that adds it is saved, with the people that change assigns.
- E6.2 Given a running sprint, When the estimate of one of its Tasks changes on any path, Then the log gets one row with the new estimate, the time, and the person who made the change. The paths are: a part, dividing, switching, assigning and removing people (also by a signable column and by leaving the workspace), and, for a Task that adds up its Subtasks, adding, deleting, canceling and reopening a Subtask and changing its people or parts. A change that leaves the estimate the same writes nothing. Concurrent changes end with the right last value, also when a change is saved while the sprint starts or the Task joins it.
- E6.3 Given an ended sprint, Then its history shows, per Task, the estimate it started or joined with and its last one in the sprint, and in total the original scope's estimate and the estimate at the end, each with how many Tasks were not fully estimated. The end total leaves out removed and canceled Tasks. Later edits, reopening, deletion, or turning estimates off do not change it. A sprint shows no estimates when none of its Tasks had a known time, or when its project had estimates off for the whole time it ran, also if a Task brought parts from another project. That includes every sprint from before this change. A change saved at the same moment as the end may be left out.
- E6.4 An outcome in the history is never changed by an estimate, also when an estimate changes while the sprint ends, and neither request fails with 500.

### R7 Totals

- E7.1 Planning shows, for each sprint and for "No sprint", the sum of its Tasks' known minutes, and how many of these Tasks are not fully estimated. Canceled Tasks are left out. When no Task has a known time, it says that nothing is estimated instead of 0.
- E7.2 Each Task on Planning, and each Subtask on the Task page, shows its estimate, or that it has none. A Task that has only some of its parts says so. A zero estimate shows as "0m".
- E7.3 No form or action requires an estimate: creating a Task, assigning, completing, planning, starting and ending a sprint work the same with and without.
- E7.4 A change by one person shows to others on the Task page and on Planning without a reload.

## Out of scope

- Story points; availability, weekly hours and overload (#414); sprint capacity and progress (#411); burndown and reports (#413); time logging
- Estimates on Board cards, in List and Timeline, in My Work, on Epics and phases
- Estimates in the create forms
- Telling the manager that someone has answered

## Design decision

**Parts in their own table; the estimate computed by one database function; the sprint log written by the database.**

- `card_time_estimates (card_id, user_id, minutes)`: a row is a known part, no row is unknown. It counts only while `card_assignees` has the pair (E2.5).
- `cards.time_source` is `assignees` or `subtasks`, the latter only on a Task.
- `card_estimate(card_id)` returns `minutes` and `missing`. Item reads, the endpoints and the sprint log all use it, so there is one definition. Work item reads call it only for projects with estimates on.
- Writes of a part send the value the person saw. Dividing and switching send a fingerprint of everything they previewed, both sources included. The card's `version` stays, because two assignees must not conflict (E2.3). The writes lock the item, and before it the Task of a Subtask.
- `tracker_sprint_events` gains `estimate_minutes`, `estimate_missing` and the kind `estimated`. Deferred constraint triggers on `card_time_estimates`, `card_assignees`, `cards` (source, status, deletion, Subtasks coming and going, hard deletes included) and on new `in_scope` and `added` rows run at commit. They take one advisory lock per workspace (single-bigint key), then read the Task's estimate and its sprint in a later statement. They fill in a new `in_scope` or `added` row, or add an `estimated` row when the value differs from the last one. This covers every write path (E6.2) and the races with a start or a join.
- One lock per workspace instead of one per Task, because a transaction that changes several Tasks would need an order. It is taken after all row locks and held only while committing. After it the trigger takes only key-share locks through its foreign keys, so it cannot wait for a row that a sprint endpoint holds.
- `tracker_sprints.estimates_used` is set when a sprint starts in a project with estimates on, and when they are turned on while it runs. History shows estimates only then (E6.3).
- A trigger does nothing when the card, Task, sprint or workspace is gone, as in cascades.
- A trigger on `card_events`, which only `recordActivity` writes, names the actor for the transaction (`camel.actor_id`), so every user change that is recorded also names one in the log; a path without activity sets it itself, and removing a member sets it after its focus-session activity.
- The history reads outcomes from the other kinds, and a Task's last estimate from the rows before its closing row (E6.4).
- `card_estimate_requests (card_id, user_id, requested_by, due_date, draft_minutes, reminded_on, answered_at)` holds at most one unanswered request per item and person. Whether it still applies is decided when it is read (E5.7).
- Revisions live in `card_events` through `recordActivity`, like every other change of a card (E2.4).

**Rejected**

- *One total on the card.* It cannot say whose part is missing, and #414 needs the time per person.
- *Logging from each write path.* About ten paths change assignees or Subtasks; #409 rejected the same for the same reason.
- *Immediate triggers.* Two people who change two Subtasks at once would each log a total without the other's change.

## Implementation notes

- `SET CONSTRAINTS ALL IMMEDIATE` at the start of the migration, or the deferred triggers block its later `ALTER TABLE cards`.
- The settings and preset dialogs say "Estimates are still being built"; update both when this ships.
- The `kind` check of `tracker_sprint_events` must be dropped and added again. Give existing `in_scope` and `added` rows `estimate_missing = 1`: nothing could be estimated before.
- UI follows the [creative brief](../../rule/creative-brief.md).

## Rollback

The change adds tables, columns, a function and triggers. After reverting the code, first drop the deferred triggers, then delete the `estimated` rows of `tracker_sprint_events`: the history reader of #409 does not know that kind. The rest can stay unused.
