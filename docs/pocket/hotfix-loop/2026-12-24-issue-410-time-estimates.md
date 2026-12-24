# Hotfix Loop — #410: Support optional time estimates

- Issue: https://github.com/rfxlamia/camel/issues/410 (parent #238)
- Spec: [Optional time estimates](../spec/2026-12-24-time-estimates/time-estimates.md)
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md)
- Branch: feat/410-time-estimates
- Baseline SHA: 81d8ca59
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch (AGENTS.md standing authorization)

## Acceptance Criteria (frozen 2026-12-24)

Scenario numbers point to the spec. An AC holds only when every scenario it names holds in full, with the spec's terms. AC1 to AC8 keep the order of the issue's list.

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Optional per project: E1.1 to E1.3. Check: server integration tests with estimates never on, off after use, and on again; client tests that the Task page and Planning show nothing when off, except what ended sprints recorded, and that the settings and preset dialogs no longer say estimates are being built. | FAILING | — |
| AC2 | Set, edit and clear a part: E2.1, E2.3, E2.6. Check: server integration tests for each value and refusal; client tests for the hours and minutes fields, zero, clearing, and the 409. | FAILING | — |
| AC3 | One time source: E3.1 to E3.5, E2.5. Check: server integration tests for both sources with partly known, canceled and deleted Subtasks, for switching there and back, and for an outdated preview; client test for the preview, confirming and canceling. | FAILING | — |
| AC4 | Divide equally: E4.1 to E4.3. Check: server integration tests with a remainder, an outdated preview, and each refusal, and that assigning, removing and adding Subtasks fill in nothing; client test for the preview. | FAILING | — |
| AC5 | Who may estimate, and history: E2.2, E2.4, E3.4. Check: server integration tests for a member's own part, someone else's part, a manager, an Admin, and a person who is not an assignee, each reading the activity afterwards; client tests that a member sees only their own fields and that the activity reads in words. | FAILING | — |
| AC6 | Requests: E5.1 to E5.8. Check: server integration tests for every rule and refusal, each way to answer a request, the activity of a submitted part, the reminder with a workspace time zone other than UTC and two runs at once, and that starting a sprint with unanswered requests succeeds; client tests for both dialogs, the list on Planning, drafts, submitting, the start warning, and the notification's text and link. | FAILING | — |
| AC7 | Sprints: E6.1 to E6.4. Check: server integration tests with one per path of E6.2, each with the actor, concurrent changes to two Subtasks of one Task, a change that races with starting the sprint, with joining it and with ending it, deleting a column and a workspace, a Task that brings parts into a project with estimates off, and a history read before and after later edits, deletion and turning estimates off; client test for the history. | FAILING | — |
| AC8 | Totals, never required: E7.1 to E7.4. Check: client tests for totals with a zero, an unknown and a partly known estimate, and a canceled Task; server integration tests that a sprint starts and ends and a Task completes without estimates, and that each estimate write publishes its live event after commit. | FAILING | — |
| AC9 | The issue's verification in the browser on an own-database stack: a project with estimates on and one with them off; a sprint with one zero and one unset estimate; re-estimate a Task; switch a Task between both sources; totals after turning estimates off and on; ask, draft and submit; end the sprint and read its history; a second session sees a change without a reload. Check: `scripts/e2e/serial/estimates.e2e.mjs`, run by `npm run test:e2e:serial`. | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server: parts table, `cards.time_source`, `card_estimate`, read an estimate, save and clear a part, with permissions and activity | — | AC1, AC2, AC5, AC8 | DONE | 6e5143c7 |
| C2 | Client: Estimate section on the Task page with the assignees' fields; activity text | AC2 | AC1, AC5, AC8 | IN_PROGRESS | — |
| C3 | Server: divide equally and switch the source | — | AC3, AC4, AC5 | TODO | — |
| C4 | Client: divide and switch with their previews | AC3, AC4, AC5 | — | TODO | — |
| C5 | `estimate` on work item reads; totals on Planning, rows and Subtasks; settings and preset texts | — | AC1, AC8 | TODO | — |
| C6 | Server: the sprint log records estimates, by triggers, for every path; the history of #409 ignores the new kind | — | AC7 | TODO | — |
| C7 | History shows estimates, server and client | AC7 | AC1, AC8 | TODO | — |
| C8 | Server: ask, list, draft and submit; a submitted part records activity like any other | — | AC6 | TODO | — |
| C9 | Client: ask from the Task page and from a sprint; the notification | — | AC6 | TODO | — |
| C10 | Client: "Estimates asked of you", drafts and submitting; the warning at the start of a sprint | AC8 | AC6 | TODO | — |
| C11 | Reminders on the deadline | AC6, AC1 | — | TODO | — |
| C12 | The browser walkthrough | AC9 | — | TODO | — |

## Log

- 2026-12-24 The issue's blocker #409 is closed (PR #527). The chunks exceed the skill's limit of 8. The owner chose "Loop + short spec" over `pocket-grinding` and over several pull requests, and settled the three product decisions listed in the spec.
- 2026-12-24 AC and spec review round 1 (independent reviewer; no advisor tool in this session): RETURNED (2 CRITICAL: an estimate could go stale when a change raced with a sprint start or join; AC2 was completed before E7.2 could hold; 8 WARNING). All applied. No owner decision found.
- 2026-12-24 AC and spec review round 2 (a new reviewer): RETURNED (1 CRITICAL: parts brought from another project could show in the history of a project with estimates off; 4 WARNING). Round 1 findings confirmed solved. All applied. After two returns the owner confirms the list (AGENTS.md).
- 2026-12-24 The owner froze the list: "Bekukan dan jalankan", including the behaviour the spec adds to the ADR.
- 2026-12-24 C1 reviewed plan, verbatim:
  - What/where: `server/src/db/schema.sql` + `types-tracker.ts`/`types.ts`: `cards.time_source TEXT NOT NULL DEFAULT 'assignees'` with a CHECK (`assignees`, or `subtasks` only when `item_type = 'task'`); table `card_time_estimates (card_id FK CASCADE, user_id FK CASCADE, minutes INTEGER NOT NULL CHECK 0..599999, PK (card_id, user_id))`; SQL functions `card_parts_estimate(card_id)` (current assignees LEFT JOIN their rows; no assignee = NULL minutes, 1 missing) and `card_estimate(card_id)` (by `time_source`; for `subtasks` it sums `card_parts_estimate` over live Subtasks whose status is not canceled, counting a Subtask once when anything in it is missing; none = NULL, 1 missing). Sums and counts are cast to int. Placed after `item_type` and `card_assignees`. All idempotent. No triggers yet (C6).
  - Read: new `tracker-estimate-store.ts` and router `tracker-estimates.ts` (registered in `index.ts`/`routes.ts`): `GET /tracker/items/:key/estimate` for any member → `{ source, minutes, missing, canManage, people: [{ id, username, displayName, minutes|null }], subtasks: [{ id, key, title, minutes, missing }] }`; people are the current assignees by name, subtasks the ones that count. 404 for an unknown key, an Epic or an agent-board card (reuse `findWorkItemByKeyNumber`); 409 `estimates_off` when the item (or a Subtask's Task) has no project or the project has estimates off.
  - Write: `PUT /tracker/items/:key/estimate/people/:userId` with strict body `{ minutes: int 0..599999 | null, from: same }` in one transaction: `shareWorkspaceLock` (settings, managers and member removal take that row FOR UPDATE, so they stay fixed; the workspace role comes from the middleware, as for `checkProjectManager`), find the item, lock its Task when it is a Subtask and then the item itself, both FOR NO KEY UPDATE, read the item again (project, source and parent are now fixed), then the checks: 404, 409 `estimates_off`, 403 when it is someone else's part and `loadProjectAccess(...).canManage` is false, 409 `adds_up_subtasks` when `time_source = 'subtasks'`, 400 when the person is not an assignee, 409 `estimate_changed` when `from` differs from the stored value. Upsert, or delete on null. Same value: no write, no activity, no event. The card's `version` does not change. Wrapped in `retryWhileBusy`; `busy` gives 409 `TASKS_BUSY`. The lock-and-check part is one function that C3 reuses. The reply is the GET body.
  - Activity and events: extract from `tracker-task-sprint-write.ts` the "board card → `recordActivity('update')`, column-less → `recordTrackerItemActivity`" choice, and from `tracker-task-sprint.ts` the matching event choice, into `tracker-item-changed.ts`, and use it in both places. Payload `changed: ["estimate"], estimate: { userId, name, from, to }`. After commit publish the item's event, and the Task's too when the item is a Subtask, because its total may change: its type comes from the Task's own `column_id`, with payload `{ key }` of the Task only.
  - Test first: `tracker-estimates.integration.test.ts` (own-DB): 150 / 0 / null and reload; -1, 600000, 1.5, "1", missing `from` → 400; own part, other's part (403), manager and Admin on another's part, non-assignee (400), Epic/unknown/foreign workspace 404; off, on, off, on keeps values with 409 in between; no project 409; moving to another project; stale `from` 409; two concurrent own-part writes both succeed; two concurrent writes of one part give one 200 and one 409; removed and re-assigned person; `subtasks` source (set by SQL) with partly known, canceled, deleted and no Subtasks, and a part refused there; activity rows with actor; events for a board card, a column-less Task and a Subtask with its Task; an agent-board card 404; a Subtask whose Task has no project or a project with estimates off 409; a project manager writes a Subtask's part; a column-less Task with a Subtask on the Board gets one event of each type; nothing stored or published on a refusal. The existing task-sprint suite stays green. The migration runs twice.
- 2026-12-24 C1 plan review: round 1 BLOCKED (1 CRITICAL: the Task of a Subtask was not locked, so its project could change between check and write; 2 WARNING), round 2 APPROVED (1 WARNING, 3 INFO, all applied).
- 2026-12-24 C1 DONE 6e5143c7. Verify on own DB: `RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-estimates.integration.test.ts` → 14 passed; `tracker-task-sprints.integration.test.ts` → 17 passed; `full-migration.integration.test.ts` → 2 passed; `make db-migrate` twice → "Schema applied."; `make check` → passed; `tsc --noEmit -p server` → no output. The `db-migration` skill that AGENTS.md names is not installed here; the schema follows the idempotent pattern of the file.

## Amendments

None.
