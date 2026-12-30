# Hotfix loop — #664 increment 2, one payload

- https://github.com/rfxlamia/camel/issues/664, wt/664-payload, baseline 555415f2f342316aae9c2da2601fa6715a1f02ab
- Education implement-by-agent, sync off, batch through this increment approved 2026-12-30. 25 files, 4 planned chunks, 8 maximum, 12 agents.
- No external consumer confirmed in repository or camel-internal search. Owner requires source only until increment 5 because client routing still reads it. No change to mutation routing or schema.
- Advisor approval via independent reviewer: aligned with #664, retain legacy omission, verify parity.

## Frozen acceptance criteria 2026-12-30

|AC|Statement|Status|Evidence|
|---|---|---|---|
|1|One serializer for Board, work items and My Work with same id/key/type, vocabulary, refs, labels, assignees, dates and column fields. Preserve enrichments and position semantics.|PASS|ac1f636b|
|2|endDate=dueDate, completedAt=doneAt, stored updatedAt and nullable column fields for both.|PASS|cc259e10|
|3|Derive deprecated source from columnId until increment 5 only. Preserve legacy omission, redirects and mutation behavior.|PASS|ac1f636b|
|4|Verify parity across routes and regressions.|PASS|2395175a|

## Chunks

|Chunk|Scope|Completes|Advances|Status|Commit|
|---|---|---|---|---|---|
|C1|Work-item payload|—|1,2,3|DONE|179852e2|
|C2|Board native|2|1|DONE|cc259e10|
|C3|My Work and legacy|1,3|—|DONE|ac1f636b|
|C4|Cross-route verification|4|—|DONE|2395175a|
|C5|Timeline alias consistency and Subtask coverage|—|1,2,4|DONE|c4c91998|

## Log

C1 round 1 APPROVED, agents 1–2 including AC review.
- Replace duplicate Board/Tracker work-item bodies in work-item-serializers.ts with one typed serializer and thin existing entry points. Keep key, position, redirect, labels and subtask fields.
- Emit both date/completion aliases and nullable column fields, derive temporary source from columnId until increment 5. Select item_type in work-item-response.ts and expose itemType.
- Verify both source shapes in focused serializer and merged integration tests plus make check. Board-native wiring in C2 and legacy/My Work wiring C3.

C1 179852e2 RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/<below>.ts and make check (exit 0)

```
lib/work-item-serializers.checklist.test
      Tests  3 passed (3)
lib/work-items.merged.integration.test
      Tests  5 passed (5)
modules/tracker/tracker-items.serialize.test
      Tests  3 passed (3)
> camel-kanban@0.1.0 check:inline-400
> node scripts/check-inline-400.mjs

```

C2 IN_PROGRESS, agent 3 round 1 APPROVED. Keep nullable status, LEFT JOIN and Date/string parity.
- Move common payload builder to work-item-serializers.ts using normalized row shape shared by card-response and work items, move vocabulary/time helpers with it to avoid cycles. Keep native extras and nullable Board key.
- Add column name, stored updated_at and item_type to selectFullCard and Board list, preserve query scopes and hydration.
- Update exact response tests, verify Board and work-item suites, typecheck and make check.

C2 cc259e10 RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/<below>.ts and make check (exit 0)

```
lib/card-response.test
      Tests  7 passed (7)
lib/card-response.integration.test
      Tests  1 passed (1)
lib/work-item-serializers.checklist.test
      Tests  3 passed (3)
lib/work-items.merged.integration.test
      Tests  5 passed (5)
modules/board/board.test
      Tests  11 passed (11)
> camel-kanban@0.1.0 check:inline-400
> node scripts/check-inline-400.mjs

```

C3 IN_PROGRESS, agent 4 round 1 APPROVED. Retain plan position null/zero and source identity.
- Route My Work and Board hydration directly through serializeWorkItem, remove redundant per-source serializer exports and assignee casts, keep My Work identity/done routing.
- Simplify merged position selection and legacy response adapter using columnId, retain legacy source omission only for columnless, document source removal in increment 5.
- Verify legacy, redirect and My Work behavior including date aliases with focused tests, make check and typecheck.

C3 ac1f636b RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/<below>.ts and make check (exit 0)

```
modules/my-work/my-work.merged.integration.test
      Tests  8 passed (8)
modules/my-work/my-work.pagination.test
      Tests  4 passed (4)
modules/tracker/tracker-items.integration.test
      Tests  20 passed (20)
modules/tracker/tracker-items.write.test
      Tests  19 passed (19)
modules/tracker/tracker-items.serialize.test
      Tests  3 passed (3)
> camel-kanban@0.1.0 check:inline-400
> node scripts/check-inline-400.mjs

```

C4 IN_PROGRESS, agent 5 round 1 APPROVED.
- Use composed router in my-work.merged.integration.test.ts for two assigned items, one per membership, with dates and stored activity.
- Compare entire canonical detail minus estimate to My Work and native Board detail for same id via toMatchObject. Assert legacy read parity and mutation omission of source, Board-only route gate unchanged.
- Run focused route suites, make check and typecheck.
Composed PATCH returns source because work-items.ts marks both paths canonical. Preserve that existing behavior. Standalone legacy router omission is covered by tracker-items.write.test.ts.

C4 2395175a RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/<below>.ts and make check (exit 0)

```
modules/my-work/my-work.merged.integration.test
      Tests  9 passed (9)
modules/board/column-less-card-routes.integration.test
      Tests  3 passed (3)
modules/tracker/tracker-items.integration.test
      Tests  20 passed (20)
modules/tracker/tracker-items.write.test
      Tests  19 passed (19)
> camel-kanban@0.1.0 check:inline-400
> node scripts/check-inline-400.mjs

```

Initial audit 9c1f91f7 all MET, review PASS. Medium reproduced via actual updateWorkItem and itemDates: saved 2026-12-25 shown 2026-12-20. Two review notes on fallback duplication and real Subtask coverage.

C5 IN_PROGRESS, hardening, agents 6–9 including reviews, plan APPROVED round 1.
- In shared/workItemMutations.ts return matching endDate with saved Board dueDate including clear, keep request routing unchanged.
- In trackerItemPatch.ts mirror optimistic date and rollback alias for Board dueDate and Tracker endDate edits, keep request source-specific and preserve unrelated fields.
- Add regression tests for saved, optimistic, rollback and clears. Verify Timeline dates via focused tests, repro, make check, typecheck and UI screenshot. Also address review notes by using computeCardUpdatedAt fallback in shared server serializer and exercise real Subtask in cross-route test.

C5 c4c91998 RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/<below>.ts and make check (exit 0)

```
shared/workItemMutations
      Tests  11 passed (11)
features/tracker/trackerItemPatch
      Tests  7 passed (7)
features/tracker/timelineReschedule
      Tests  10 passed (10)
features/tracker/trackerTimelineModel
      Tests  13 passed (13)
modules/my-work/my-work.merged.integration.test
      Tests  9 passed (9)
lib/card-response.test
      Tests  7 passed (7)
> camel-kanban@0.1.0 check:inline-400
> node scripts/check-inline-400.mjs

```

## Final evidence

Independent audit on fee26e8c (code c4c91998) MET AC1–4, no closing keywords. Review PASS and both notes addressed. Bug hunt Medium reproduced before C5, saved 2026-12-25 shown 2026-12-20. After C5 saved and shown 2026-12-25. Four client regression tests failed before C5 and pass after. No visual change from main. Ardia PR demo Timeline inspected. 19 files, 5 chunks, 10 agents. Increment only, epic stays open.

make typecheck, make check and make test-gate exited 0. Focused: make test-focused WORKSPACE=client for first four suites, RUN_INTEGRATION=1 make test-focused WORKSPACE=server for remaining suites, FILE=src/<below>.ts.

```
ℹ pass 241
      Tests  2078 passed | 93 skipped (2171)
      Tests  4479 passed (4479)
ℹ pass 192
shared/workItemMutations
      Tests  11 passed (11)
features/tracker/trackerItemPatch
      Tests  7 passed (7)
features/tracker/timelineReschedule
      Tests  10 passed (10)
features/tracker/trackerTimelineModel
      Tests  13 passed (13)
lib/card-response.integration.test
      Tests  1 passed (1)
lib/card-response.test
      Tests  7 passed (7)
lib/work-item-serializers.checklist.test
      Tests  3 passed (3)
lib/work-items.merged.integration.test
      Tests  5 passed (5)
modules/board/board.test
      Tests  11 passed (11)
modules/board/column-less-card-routes.integration.test
      Tests  3 passed (3)
modules/my-work/my-work.merged.integration.test
      Tests  9 passed (9)
modules/my-work/my-work.pagination.test
      Tests  4 passed (4)
modules/tracker/tracker-items.integration.test
      Tests  20 passed (20)
modules/tracker/tracker-items.serialize.test
      Tests  3 passed (3)
modules/tracker/tracker-items.write.test
      Tests  19 passed (19)
> camel-kanban@0.1.0 check:inline-400
> node scripts/check-inline-400.mjs

```
