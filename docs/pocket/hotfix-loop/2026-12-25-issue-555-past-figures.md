# Hotfix Loop — #555: Keep past figures when work is deleted or changes type

- Issue: https://github.com/rfxlamia/camel/issues/555 (parent #477; follow-ups #556, #557, #559)
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md), "Hierarchy and lifecycle" and "Estimates, capacity and reporting"
- Branch: feat/555-past-figures
- Baseline SHA: 01a0efa9
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section)
- Sync: off (user authorization 2026-12-25)
- Pacing: batch through all chunks (user authorization 2026-12-25)
- State: **stopped before the AC freeze**, waiting for the owner (see "Open question"). No product code is changed.

## Acceptance Criteria (from the issue)

| AC | Statement | Verified by | Status | Evidence |
|----|-----------|-------------|--------|----------|
| AC1 | A Task that was completed counts in the week it was completed, also after it is deleted, converted to an Epic or Subtask, restored or purged. | integration test comparing metrics and history before and after | FAILING | — |
| AC2 | Work in progress at the end of a past week stays the same after such a change. The current week and the current counts show live work only. | same | FAILING | — |
| AC3 | Nothing is counted twice, also after delete and restore, or conversion there and back. | same | FAILING | — |
| AC4 | Closed sprint results and the activity feed stay the same. | integration test comparing sprint history and both feeds | FAILING | — |
| AC5 | Tasks deleted before this change are treated the same way as far as their rows allow, and the migration does not rewrite stored rows. | integration test on rows deleted without the triggers; migration run twice | FAILING | — |

Readings taken from the issue text:

- AC2 says "The current week and the current counts show live work only". The newest 7-day bucket (the weeks are rolling buckets that end now, `core/metrics.ts`) therefore shows only live Tasks, completions included. AC1 applies to past weeks, which is what the issue's Problem section describes. A Task completed and deleted within the last 7 days leaves the newest bucket and counts again once that week is past. The PR body states this so the owner can change it.
- `GET /metrics` follows the same rule: a completion older than 7 days is a past figure, a newer one counts only while the Task is live. `wipCount` and every list stay live-only.
- Restore, conversion and purge do not exist yet, so they are proved with rows changed directly in the test database.

## Open question (blocks the freeze)

Does a Task completed in the newest week keep counting there after it is deleted?

- **A (recommended):** yes. Completions always count, also in the newest bucket and in `GET /metrics`. "The current week and the current counts show live work only" then means work in progress, `wipCount` and lists. A before/after comparison holds for a fresh completion, and no 7-day cutoff is needed. Cost: deleting a Task finished by mistake does not remove it from this week's throughput.
- **B:** no. The newest bucket shows live Tasks only, completions included. Because the buckets are rolling, such a completion disappears and reappears 7 days later.

The first reading bullet and the "Newest week" counting rule below describe B and change if A is chosen.

Two corrections from the second review apply to both:

- A reopen made by a member while the Task counts drops the recorded completion, as it does for a Task that was never deleted. Only a `done_at` cleared by the return write itself keeps it. The trigger marks the recorded completions as superseded.
- A period starts at `OLD.deleted_at` when it is set, also on a hard delete of a row deleted before this change (column or agent-board deletion). This needs its own test.

## Design

Readers of past figures: `GET /metrics` and `/metrics/history` (`modules/board/metrics.ts`), `query_board_data` in the agent (`modules/agent/service-deps-activity.ts`) and in chat (`modules/chat/tools/factory.ts`), and sprint history (log only, already safe). The client only shows server results. Baselines are frozen snapshots. Feeds: `GET /activity`, `/activity/unified`, the agent and chat activity readers, and the tracker item events.

Recording:

- A new table `card_flow_absences` holds each period in which a board Task stopped counting (soft delete, type change, unplacing as part of a conversion, hard delete by column or agent-board deletion): the timestamps it had when it left, `left_at` and `returned_at`. A trigger on `cards` writes it, so every writer is covered. No foreign key to `cards`; the workspace foreign key cascades, and the trigger inserts through `SELECT ... FROM workspaces` so that deleting a workspace works.
- Returning closes the open period. A row deleted before this change has none, so returning writes the whole period from `OLD.deleted_at`.
- An item that becomes a Task for the first time gets an empty period up to that moment, so past weeks do not gain it.
- Rows deleted before this change need no write: the reader takes `deleted_at` from the card row.

Counting rules (one record per card, so nothing counts twice):

- Completion: the live Task's `done_at`, unless it is empty or falls inside a period in which the card did not count; then the latest recorded `done_at`. So a restore that clears `done_at` keeps the completion, and completing it again moves the one completion.
- WIP at the end of a past week: not counted inside a recorded period. Otherwise judged from the first record taken after that moment, or from the live row when there is none.
- Newest week and `wipCount`: live Tasks only.

For the follow-ups:

- #556: nothing to write; the trigger records type and placement changes. Keep `started_at` and `done_at` on the row where the new type allows it.
- #557: restore must clear `deleted_at` on the same row, never insert a copy.
- #559: keep the `cards` row (content scrubbed) as the minimal record. A hard delete keeps the metrics but cascades `card_events` (`schema.sql:29`) and so removes feed entries. #559 also has to decide what feeds show for a scrubbed title.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Past metrics include soft-deleted Tasks: shared timeline reader, metrics rules, three call sites | — | AC1, AC2, AC3, AC5 | TODO | — |
| C2 | Absence table and triggers: restore, conversion and hard delete keep past figures | AC1, AC2, AC3, AC5 | — | TODO | — |
| C3 | All feeds keep their entry set, titles and source for deleted and converted items; prove closed sprint results | AC4 | — | TODO | — |

## Log

- 2026-12-25 AC list reviewed (no advisor tool): RETURNED. The AC table and chunking were confirmed. Added: the current-week reading and its trade-off, the dedupe and absence rules, workspace deletion, hard delete in #559, the named feeds and hard-delete writers.
- 2026-12-25 Column delete erases feed entries (`schema.sql:29-31`, confirmed by the reviewer as a defect): not filed, it is tracked by #472, whose spec retires columns instead of deleting them (`docs/pocket/spec/2026-12-25-project-workflow/project-workflow.md`).
- 2026-12-25 Revised AC list reviewed by a second reviewer: RETURNED (current-week reading, later reopen, hard delete of an already deleted row). Two returns, so the owner decides (AGENTS.md, AC freeze).
- 2026-12-25 C1 plan reviewed (APPROVED round 1, no CRITICAL), not implemented. Plan: (1) `core/metrics.ts`: optional `absences: {from, to|null}[]` on `CardTimestamps`; a card with an open absence is gone; wipCount and the newest bucket's WIP exclude it, a past bucket end E excludes from <= E < to; under reading B a gone card's completion of the last 7 days does not count. (2) `lib/flow-timeline.ts` `readFlowTimeline`: board Tasks, soft-deleted included, `deleted_at` as an open absence. (3) Use it in `modules/board/metrics.ts`, `modules/agent/service-deps-activity.ts` and `modules/chat/tools/factory.ts`; `hasData` follows the completion rule. (4) Unit and gated integration tests first.
- C1 review warnings to apply: update `modules/board/metrics.test.ts`, which pins the old query; do not count a `done_at` that falls inside an absence; keep the completion rule out of the WIP test, with a unit case.
