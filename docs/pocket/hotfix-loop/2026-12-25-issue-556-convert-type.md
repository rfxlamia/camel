# Hotfix Loop — #556: Convert work between Epic, Task and Subtask

- Issue: https://github.com/rfxlamia/camel/issues/556 (parent #477)
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md), "Hierarchy and lifecycle" · [Work items live in one table](../adr/2026-12-work-items-single-table.md)
- Branch: feat/556-convert-type
- Baseline SHA: 02ae0316
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch through all chunks (authorized 2026-12-25)

## Acceptance Criteria (frozen 2026-12-25)

| AC | Statement | Verified by | Source | Status | Evidence |
|----|-----------|-------------|--------|--------|----------|
| AC1 | A member turns a Task into a Subtask of a chosen Task, a Subtask into a Task, a project Task into an Epic, and an Epic into a Task. | server integration test | issue AC1 | FAILING | — |
| AC2 | Each conversion shows a preview first: parent, placement and column, estimates, and every Epic, phase, sprint and dependency that is lost or taken from the parent. Nothing is written without the preview's token, and Cancel changes nothing. | server integration test, client test, browser test | issue AC2 | FAILING | — |
| AC3 | ID, key, comments, attachments, stored estimates and history stay, and `started_at` and `done_at` stay on the row where the new type and column allow it: a Task placed outside a Done column has no `done_at`, as after a board move (its earlier completion stays in the past figures). | server integration test | issue AC3, #555 note | FAILING | — |
| AC4 | Children are part of the preview. Task to Subtask is refused while it has live Subtasks, unless the same confirmation makes them Tasks. Task to Epic makes its Subtasks Tasks of the Epic. Epic to Task detaches its Tasks or makes them Subtasks; the second is refused if one of them has live Subtasks. | server integration test | issue AC4 | FAILING | — |
| AC5 | Refused with nothing changed: too much depth, an invalid or deleted parent, an agent-board card, a stale preview or version, a non-member, and where a conversion assigns a column, a full (WIP limit) or missing destination column. A type or parent change outside the conversion path is refused by the database. The rules hold under concurrent writes. | server integration and race tests | issue AC5, D3 | FAILING | — |
| AC6 | Open work under a completed parent or Epic previews and confirms the reopening of the whole chain. A closed sprint never reopens and its history does not change. Only Tasks have a direct sprint. | server integration test | issue AC6 | FAILING | — |
| AC7 | Conversions start from the project page. Unsupported ones are not offered and the API refuses them. | client test, browser test | issue AC7 | FAILING | — |
| AC8 | Entries written before a conversion keep the source they had: in `GET /activity/unified` their `source`, and in the item history their event type names and the from and to columns of a move. | server integration test | owner comment (moved from #555) and its item-history note | FAILING | — |

## Settled by the ADR and the issue

- Depth is Epic, Task, Subtask. A Subtask has one Task parent and follows its project, Epic and sprint (not its phase). Only Tasks have a direct sprint; Epics need a project and have no column, phase or Epic.
- Supported: Task to Subtask, Subtask to Task, project Task to Epic, Epic to Task. No direct Subtask and Epic conversion.
- Children rules as in AC4. Preview, confirmation, one transaction, history recorded, stale preview needs a fresh one. Reopening the whole chain; closed sprints stay closed.
- Trigger-recorded past figures (#555) need no write. No new ID or key.

## Details chosen (smallest consistent choice, assumed)

- D1 The new parent of a Task must be a live Task of the same project (both may have none), not on an agent board. Moving to another project stays #478's action.
- D2 A Subtask that becomes a Task keeps what it followed: the parent's project, Epic and current (not ended) sprint, at the end of that sprint. It gets no phase. It keeps its column. The same holds for Subtasks promoted by Task to Subtask and Task to Epic (the latter take the new Epic).
- D3 Epic to Task places the Task in the column of the Epic's status (the Task is not new work, so it does not restart in Backlog). Planned: the first column of the status's slot (To Do or Backlog). In Progress: the first In Progress column. Done: the first Done column, and `done_at` is set when empty, from the completion or last change time of the row, never from now. Canceled: the first Backlog column, status stays. When the workflow has no column for the status (To Do and In Progress are optional), the Task goes to Backlog with the Backlog status, as `reopenTask` falls back; the preview shows the status change. In a column that is not Done, `done_at` is cleared, as a board move does. The column's WIP limit and signable assignee apply.
- D4 A conversion that leaves a card in its column is not a move: the WIP limit is not checked (Subtask to Task, promotions). The preview says when a column ends up over its limit.
- D5 What the new type cannot hold is removed and listed in the preview: column (Epic), phase, sprint, Epic link, dependencies. Stored estimate parts stay; `time_source` returns to `assignees`. The preview names a parent whose Subtask total changes.
- D6 Deleted Subtasks are not part of the preview. Where their Task stops being a Task they become deleted Tasks with its project, and the Epic their Task had (Task to Epic: the new Epic). Deleted Tasks of a converted Epic lose the Epic link (as #478 does).
- D7 A trigger records each conversion in a new table `card_conversions` (card, time, whether it had a column before). The unified feed and the item history judge an entry written before a conversion (strictly earlier than it) only by what was recorded at the first conversion after it, which replaces the `card_flow_absences` test for that entry, so it keeps the source and shape it had, also for entries written before this ships (nothing could be converted until now). No stored row is rewritten or backfilled, and entries of never-converted cards read as today.
- D8 The API accepts a Task without a project for Task and Subtask conversions; the UI offers conversions on the project page only.
- D9 Task to Epic maps the status to an Epic state: backlog and todo to Planned, in progress to In Progress, canceled to Canceled. A completed Task becomes a Done Epic only when the existing completion rule of Epics allows it (at least one completed Task, none open); otherwise In Progress, because empty or canceled scope never implies success (ADR). A custom status without a slot maps by its category: completed as above, canceled to Canceled, started to In Progress, else Planned. The preview shows the state.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Conversion guard in the schema, lock order; Task to Subtask and Subtask to Task: preview, confirm, reopening | — | AC1-AC6 | TODO | — |
| C2 | Task to Epic and Epic to Task with their children | AC1, AC3, AC4, AC6 | AC2, AC5 | TODO | — |
| C3 | Entries written before a conversion keep source and history shape (`card_conversions`) | AC8 | — | TODO | — |
| C4 | Refusals and concurrent writes, race tests | AC5 | — | TODO | — |
| C5 | Project page: convert actions, dialog, browser test | AC2, AC7 | — | TODO | — |

## Log

- 2026-12-25 AC list reviewed (independent reviewer, no advisor tool): RETURNED. D7 conflicted with AC8; no rule for the status of a Done Task turned Epic; gaps in D3, D5, D6; AC5 missed the column refusals; C1 could not complete AC8. All applied above (D7 now needs no backfill; D9 added).
- 2026-12-25 Revised list reviewed by a second reviewer: RETURNED (`done_at` would survive on a Task that is not Done, and count again). Fixed in AC3 and D3; its notes are in D7 (the record replaces the absence test; test both conversion chains and a deletion after conversion) and D9 (custom statuses). It found nothing that needs an owner decision.
- 2026-12-25 Two returns, so the owner confirms the list (AGENTS.md, AC freeze). Not frozen. No product code changed.
- 2026-12-25 AC1-AC8 and D1-D9 frozen as written. The product owner approved, relayed by the orchestrator: "setuju" ("agreed"), after a summary of the four conversions, the preview, what stays, D1, D2, D3 with the Backlog fallback, D4, D9 and the one new table without changes to old data. One PR of about 22 to 25 files is accepted; its template checkbox stays unchecked with that reason.
- 2026-12-25 Orchestrator instructions for the chunks: test D7 with a chain of two conversions, a deletion after a conversion and a never-converted item; show with EXPLAIN on a populated own database that the feed lookup does not scan all cards; deleted cards' titles stay hidden in every activity reader; #472 part 1 adds `columns.retired_at`, so every column lookup here must exclude retired columns once `origin/main` has it.
