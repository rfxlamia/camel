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
| C1 | Server: parts table, `cards.time_source`, `card_estimate`, read an estimate, save and clear a part, with permissions and activity | — | AC1, AC2, AC5, AC8 | IN_PROGRESS | — |
| C2 | Client: Estimate section on the Task page with the assignees' fields; activity text | AC2 | AC1, AC5, AC8 | TODO | — |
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

## Amendments

None.
