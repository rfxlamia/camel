# Hotfix Loop — #555: Keep past figures when work is deleted or changes type

- Issue: https://github.com/rfxlamia/camel/issues/555 (parent #477; follow-ups #556, #557, #559)
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md), "Hierarchy and lifecycle" and "Estimates, capacity and reporting"
- Branch: feat/555-past-figures
- Baseline SHA: 01a0efa9
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section)
- Sync: off (user authorization 2026-12-25)
- Pacing: batch through all chunks (user authorization 2026-12-25)

## Owner decision (2026-12-25)

Option A. A completed Task always counts, also in the newest 7 days and in `GET /metrics`, after it is deleted or converted. "Current shows live work only" means work in progress, the WIP count and lists. Reopening a Task still removes its completion, as today.

## Owner decisions at close-out (2026-12-25)

- A completed Task always counts in past figures, also in the newest 7 days.
- When a card is deleted, its title is hidden from activity right away, for members and for the agent and chat tools. The entry stays, without the title, neither the live one nor one stored in the payload, the deletion entry included. This replaces the earlier instruction not to widen the change to payload titles (withdrawn by the orchestrator the same day). A restored card shows its titles again.
- AC4 covers deletion, restore, conversion and purge of work items. Entries lost when a column or an agent board is deleted are handled by #472 (approved spec).

## Acceptance Criteria (frozen 2026-12-25)

| AC | Statement | Verified by | Status | Evidence |
|----|-----------|-------------|--------|----------|
| AC1 | A Task that was completed counts in the week it was completed, also after it is deleted, converted to an Epic or Subtask, restored or purged. This includes the newest week and `GET /metrics`. A later reopen of the Task by a member drops the completion, as for a Task that was never deleted. | integration test comparing metrics and history before and after; a reopen after restore | PASS | independent audit MET on 6686faf9 (`metrics-past`, feed, agent, chat, ticket and sprint suites) |
| AC2 | Work in progress at the end of a past week stays the same after such a change. The newest week's work in progress, `wipCount` and lists show live work only. A hard delete of an already deleted row keeps its original deletion time. | same; a column deletion over an already deleted card | PASS | independent audit MET on 6686faf9 (`metrics-past`, feed, agent, chat, ticket and sprint suites) |
| AC3 | Nothing is counted twice, also after delete and restore, or conversion there and back. | same | PASS | independent audit MET on 6686faf9 (`metrics-past`, feed, agent, chat, ticket and sprint suites) |
| AC4 | Closed sprint results stay the same. Activity entries stay the same after deletion, restore, conversion and purge of work items, and so does their source after deletion, restore and purge; the source of an entry after a later conversion is left to #556. No activity entry or ticket history returns a deleted card's title. | integration test comparing sprint history, both `/activity` feeds, the agent and chat activity readers | PASS | independent audit MET on 6686faf9 (`metrics-past`, feed, agent, chat, ticket and sprint suites) |
| AC5 | Tasks deleted before this change are treated the same way as far as their rows allow, and the migration does not rewrite stored rows. | integration test on rows deleted without any new record; migration run twice | PASS | independent audit MET on 6686faf9 (`metrics-past`, feed, agent, chat, ticket and sprint suites) |

Restore, conversion and purge do not exist yet, so they are proved with rows changed directly in the test database.

## Design

Readers of past figures: `GET /metrics` and `/metrics/history` (`modules/board/metrics.ts`), `query_board_data` in the agent (`modules/agent/service-deps-activity.ts`) and in chat (`modules/chat/tools/factory.ts`), and sprint history (log only, already safe). The client only shows server results. Baselines are frozen snapshots. Feeds: `GET /activity`, `/activity/unified`, the agent and chat activity readers, and the tracker item events.

Recording:

- A new table `card_flow_absences` holds each period in which a board Task stopped counting (soft delete, type change, unplacing as part of a conversion, hard delete by column or agent-board deletion): the timestamps it had when it left, `left_at` and `returned_at`. A trigger on `cards` writes it, so every writer is covered. No foreign key to `cards`; the workspace foreign key cascades, and the trigger inserts through `SELECT ... FROM workspaces` so that deleting a workspace works.
- Returning closes the open period. A row deleted before this change has none, so returning writes the whole period from `OLD.deleted_at`.
- An item that becomes a Task for the first time gets an empty period up to that moment, so past weeks do not gain it.
- Rows deleted before this change need no write: the reader takes `deleted_at` from the card row.

Counting rules (one record per card, so nothing counts twice):

- Completion: the live Task's `done_at`, unless it is empty or falls inside a period in which the card did not count; then the latest recorded `done_at`. So a restore that clears `done_at` keeps the completion, and completing it again moves the one completion. A reopen made while the Task counts marks the recorded completions as superseded, so they no longer apply.
- WIP at the end of a past week: not counted inside a recorded period. Otherwise judged from the first record taken after that moment, or from the live row when there is none.
- A period starts at `deleted_at` when the row has one, also on a hard delete of a row deleted before this change.
- Newest week's WIP and `wipCount`: live Tasks only. Completions need no cutoff.
- Lead and cycle time take `created_at`, `started_at` and `done_at` from the same source as the completion.
- A Task has one completion: completing it again after a restore moves it to the new week. A reopen while the item is a Subtask or Epic does not drop it.
- Pin in tests: after delete, restore and reopen, earlier week ends do not show the Task as WIP; a first-time Task adds nothing to past weeks.

For the follow-ups:

- #556: nothing to write; the trigger records type and placement changes. Keep `started_at` and `done_at` on the row where the new type allows it.
- #557: restore must clear `deleted_at` on the same row, never insert a copy.
- #559: keep the `cards` row (content scrubbed) as the minimal record. A hard delete keeps the metrics but cascades `card_events` (`schema.sql:29`) and so removes feed entries. #559 also has to decide what feeds show for a scrubbed title.

## Open question (AC4, answered by the owner: see the decisions above)

Deleting a board column or an agent board hard-deletes its cards, and `card_events` cascades (`schema.sql:29-31`), so those feed entries disappear. This predates the branch, #557 leaves column deletion out of scope, and #472 replaces it with retiring columns. Past figures are already kept for these deletions. Does the owner accept that AC4 covers delete, restore, conversion and purge of work items, and leaves column and agent-board deletion to #472 (recommended)? A fix here would change a foreign key, which is not additive.

## Open question (conversion and source, AC4; answered: moved to #556)

The unified feed derives an entry's `source` from the card's current column, as on main. After a conversion that places or unplaces a card, earlier entries can change source: an Epic's entries read `board` once it becomes a placed Task. No product code converts items yet (#556), and no client reads `/activity/unified`. The periods cannot settle it, because a Subtask can be placed on a board. An exact fix stores the placement on each new `card_events` row (additive column and trigger). Recommended: amend AC4 to leave the source after a conversion to #556.

## Amendments

- 2026-12-25 AC4: the source of an entry after a later conversion is left to #556, where it is recorded as an acceptance criterion. Owner: "pindahkan soal label asal ke #556" ("move the source label question to #556"), relayed by the orchestrator.

## Why a table and triggers (design question, 2026-12-25)

Is `card_flow_absences` with triggers the smallest design? Yes (independent plan review).

- A plain read of the remaining rows cannot meet AC2: column and agent-board deletion remove the row today, a restore that clears `deleted_at` erases the period in which work in progress was reported without the Task, and a converted row stops being a Task. #556 and #557 would have to store the same periods.
- The same table written by each writer is not smaller: two writers exist today, and tests with directly changed rows would only prove the reader.
- Without the `reopened` flag, a recorded completion comes back after a member reopens the Task; without the fallback, Task to Subtask, reopen and back loses it.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Past metrics include soft-deleted Tasks: shared timeline reader, metrics rules, three call sites | — | AC1, AC2, AC3, AC5 | DONE | 8c5746f7 |
| C2 | Absence table and triggers: restore, conversion and hard delete keep past figures | AC1, AC2, AC3, AC5 | — | DONE | 3bcb4854 |
| C3 | All feeds keep their entry set and source for deleted and converted items; prove closed sprint results | AC4 | — | DONE | ee09ff3d |
| C4 | Hardening: a deleted card's title stays hidden in every feed reader, as on main | — | AC4 | DONE | d8ec5f03 |
| C5 | Hardening: audit finding (entry written as the card left the board); test files moved to stay at 20 files | — | AC4 | DONE | see log |
| C7 | Hardening: no activity reader returns a deleted card's title, stored payload titles included | — | AC4 | DONE | cbdc98fd |
| C8 | Follow-up to C7: the merged-suite expectation for a deleted card; a redundant `completionOf` use in `queryBoardData.ts` reverted to stay at 20 files | — | AC4 | DONE | ad36971c |
| C9 | Hardening: the title rule scanned every card on each feed (Medium, independent check) | — | AC4 | DONE | 6686faf9 |

## Log

- 2026-12-25 AC list reviewed (no advisor tool): RETURNED. The AC table and chunking were confirmed. Added: the current-week reading and its trade-off, the dedupe and absence rules, workspace deletion, hard delete in #559, the named feeds and hard-delete writers.
- 2026-12-25 Column delete erases feed entries (`schema.sql:29-31`, confirmed by the reviewer as a defect): not filed, it is tracked by #472, whose spec retires columns instead of deleting them (`docs/pocket/spec/2026-12-25-project-workflow/project-workflow.md`).
- 2026-12-25 Revised AC list reviewed by a second reviewer: RETURNED (current-week reading, later reopen, hard delete of an already deleted row). Two returns, so the owner decides (AGENTS.md, AC freeze).
- 2026-12-25 C1 plan reviewed (APPROVED round 1, no CRITICAL), not implemented. Plan: (1) `core/metrics.ts`: optional `absences: {from, to|null}[]` on `CardTimestamps`; a card with an open absence is gone; wipCount and the newest bucket's WIP exclude it, a past bucket end E excludes from <= E < to; under reading B a gone card's completion of the last 7 days does not count. (2) `lib/flow-timeline.ts` `readFlowTimeline`: board Tasks, soft-deleted included, `deleted_at` as an open absence. (3) Use it in `modules/board/metrics.ts`, `modules/agent/service-deps-activity.ts` and `modules/chat/tools/factory.ts`; `hasData` follows the completion rule. (4) Unit and gated integration tests first.
- C1 review warnings to apply: update `modules/board/metrics.test.ts`, which pins the old query; do not count a `done_at` that falls inside an absence; keep the completion rule out of the WIP test, with a unit case.
- 2026-12-25 The owner chose A. The AC list above replaces the returned one and goes to a fresh reviewer.
- 2026-12-25 advisor approval (independent reviewer, APPROVED): the five criteria are faithful and testable under the owner decision, and both gaps are covered. Frozen. Its wording points are added to the counting rules.
- 2026-12-25 C1 plan reviewed again under option A (APPROVED round 1, no CRITICAL). Plan: (1) `core/metrics.ts`: optional `absences: {from, to|null}[]`; completions count regardless of absences except a `done_at` inside one, through one helper also used by `hasData`; `wipCount` and the newest bucket exclude open absences without comparing `from` to now; past bucket end E excludes from <= E < to; unit cases first. (2) `lib/flow-timeline.ts` `readFlowTimeline`: board Tasks, soft-deleted included. (3) Use it in the three readers; update `metrics.test.ts`. (4) Gated integration suite, run with `RUN_INTEGRATION=1` on the own database, red before the change.
- 2026-12-25 C1 DONE 8c5746f7. Verify: `RUN_INTEGRATION=1 make test-focused` on `metrics-past.integration.test.ts` 3 passed (3 failed with the old `deleted_at` filter put back); `metrics.test.ts` (core 25, board 21), chat `factory.test.ts` 3, agent `service-deps-activity.format.test.ts` 4, both column-less suites 3 each, all passed; `make check` and `make typecheck` clean. The full suite runs at close-out (`make test-gate`).
- 2026-12-25 C2 plan reviewed (APPROVED round 1, no CRITICAL). Plan: (1) `schema.sql`: table `card_flow_absences`, function and `AFTER UPDATE OF item_type, column_id, deleted_at, done_at` / `AFTER DELETE` triggers on `cards`; (2) `lib/flow-timeline.ts` reads rows and periods in one statement and merges them per card; (3) `core/metrics.ts` judges past work in progress from the first period after that moment; (4) unit and gated integration tests first.
- C2 review warnings applied: a reopen needs the card counted before and after; a placed Task that stops being one is recorded also when already deleted; the first-time period is written when the type becomes `task`, placed or not; that period stores no `started_at` or `done_at`.
- 2026-12-25 C2 DONE 3bcb4854. Verify: integration suite 14 passed, `flow-records` 7, core `metrics` 25, board `metrics` 21, both column-less suites 3 each; `make check` and `make typecheck` clean. `make test-integration` on the worktree database: 3359 passed, 3 failed, 10 skipped. The three are not from this branch: `timezone.integration` (duplicate `users_pkey`) and `tracker-baselines` (`ECONNRESET`) passed when run alone; `work-items.merged` "Reference workspace reads identically" fails under the local time zone and passes with `TZ=UTC`, on files this branch does not change. That local-zone failure is a candidate issue; it has no second opinion yet and is not filed.
- Test fixture: `cleanupCollabFixture` now also deletes the periods its own card cleanup records.
- 2026-12-25 C3 process error: its code was written before its plan review. It stayed uncommitted; the plan went to review with the draft attached. Round 1 RETURNED (CRITICAL: `work-items.merged.integration.test.ts` pinned the hidden title). Round 2 APPROVED, no CRITICAL. Plan: (1) activity readers show a deleted card's title; the unified feed keeps source "board" for entries made before the card left the board; (2) update the merged-suite expectation; (3) feed test renames the cards first and both converts then deletes and deletes then converts; (4) the sprint-history test also restores, converts and purges (a characterization test, green from the start; no product change).
- 2026-12-25 C3 DONE ee09ff3d. Verify: the feed tests failed before the reader change; `make check` and `make typecheck` clean; `TZ=UTC make test-integration` on the worktree database: 3363 passed, 2 failed, 10 skipped. Both failures passed when run alone (`agent/retry` 20/20, a duplicate `workspaces_pkey`; `tracker-estimate-log` 16/16, an empty response body), so the other suites of this chunk, `work-items.merged` included, passed in the full run.
- 2026-12-25 AC4 amended by the owner (decision above, relayed by the orchestrator).
- 2026-12-25 C4 plan reviewed (APPROVED, no CRITICAL; two warnings applied: this amendment, exact titles per feed). Plan: restore main's live-title join in the board feed, agent and chat readers and the unified feed; keep the unified source rule; tests first.
- 2026-12-25 C4 DONE d8ec5f03. Verify: the feed, agent and chat tests failed first; then `activity-feed-merged` 2, agent and chat column-less 4 each, `work-items.merged` 5 (`TZ=UTC`) passed; `make check` and `make typecheck` clean.
- 2026-12-25 Close-out round 1 on a3780c56: `make test-gate` passed; five integration files passed; code review PASS (two notes); bug hunt: no findings; AC audit: AC4 NOT MET (`<` against `left_at`).
- 2026-12-25 C5 plan reviewed (APPROVED). `<=` with a test that failed first; the `flow-records` cases moved into `core/metrics.test.ts` and `metrics-past.test-support.ts` into its suite (20 files). `origin/main` 4e764c18 merged: fdb21e99.
- 2026-12-25 Close-out round 2 on fdb21e99: `make test-gate` passed (server 2046 passed, 92 skipped; client 3925 passed); integration files 3, 4, 14, 4, 4 passed; AC audit: AC1, AC2, AC3, AC5 MET; AC4 NOT MET for the source after a later conversion.
- 2026-12-25 C6 plan (judge source from closed periods) RETURNED: a placed Subtask would be relabelled. Not implemented. Stopped for the owner.
- 2026-12-25 Filed #574 (merged work-item test fails east of UTC), with a second opinion and no duplicate.
- 2026-12-25 C7 plan reviewed: round 1 RETURNED (the wiring assertion would have broken the gated-test guard; scope wording), round 2 APPROVED. Plan: one read-time SQL expression (`eventPayload`, `lib/work-item-events.ts`) for every `card_events` reader and the ticket history; writers and stored rows unchanged.
- 2026-12-25 C7 DONE cbdc98fd. Tests failed first. Payload fields removed for a deleted card: `cardTitle`, `title`, `previousTitle`, `issueUrl` (its slug carries the title), and `predecessorTitle` whenever the named predecessor is not a live card. The board deletion entry names no card (`modules/board/cards-delete.ts`), so it is matched by the time it shares with the deletion. The chat and agent wiring assertions moved into the integration files (20-file limit).
- Known limit: the deletion entry of a placed Subtask has no period to match, so it stays without a title after a restore (#557).
- Not changed, outside activity: sprint history (`tracker_sprint_events.title`, AC4 keeps closed results), sprint baselines and stored notifications keep titles of deleted cards. Project entries carry no card title.
- 2026-12-25 The gate on c91b8e59 passed; `work-items.merged` still expected the payload title of a deleted card. C8 plan reviewed (APPROVED). DONE ad36971c.
- 2026-12-25 On ad36971c: `make test-gate` passed (server 2044 passed, 92 skipped; client 3925 passed). `TZ=UTC make test-integration`: 3398 passed, 3 failed, 10 skipped; the three (`tracker-epic-move-safety`, `tracker-items.write`, `tracker-projects`; 404 or `ECONNRESET`, #321) are files this branch does not change and passed alone (22, 19, 28).
- The owner answered the source question (see Amendments).
- 2026-12-25 `origin/main` 59f14752 merged (b258ac3b); own database migrated twice; gate and ten integration files passed. Third AC audit on d7d614d9: AC1-AC5 MET. Independent check of the title chunk: no leak, no lost live title; one Medium (cost, proven with EXPLAIN on 250k cards in a scratch database) and one Low (placed Subtask, known limit above).
- 2026-12-25 C9 plan reviewed (APPROVED). DONE 6686faf9: the unified feed is back to 0.2-0.7 ms, board feeds about 3 ms (from 20). On 6686faf9 the gate passed (server 2060, 92 skipped; client 3943), the ten integration files passed, and the audit is MET for AC1-AC5.

## For close-out

- PR body: past weeks change once when this ships, because Tasks deleted earlier count again; the schema statements are additive and no stored row is rewritten.
- #556: nothing to write for figures. Keep `started_at` and `done_at` on the row where the type allows it. Item history (`GET` work item events) and unified-feed entries made before an item becomes a Task can be relabelled; no client reads `/activity/unified`.
- #557: restore clears `deleted_at` on the same row, never inserts a copy. Clearing `done_at` in a second statement after the restore counts as a reopen. A Subtask deleted before it ever was a Task, then converted while deleted and restored, would gain past weeks.
- #559: keep the `cards` row. A hard delete keeps the figures but removes the card's `card_events`. Scrubbing must also cover titles in `card_events` payloads, and decide what a feed shows then.
- Time zone failure of `work-items.merged.integration.test.ts`: filed as #574.
- For #556: item history also reshapes old entries after a conversion, as on main; the criterion moved to #556 names the unified feed.
