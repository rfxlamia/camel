# Task T1 — Restyle Kanban column surfaces and WIP indicators

**Phase:** 1
**Depends:** none
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

### Task 1: Restyle Kanban column surfaces and WIP indicators [prereq]

## OBJECTIVE

Use the existing WIP status helper and appearance resolver. Default tints use a fixed category palette keyed by column identity, with an explicit completed treatment using the stored flag and a contrast-safe open/completed icon. Keep existing legacy/custom color resolution and WIP override. Preserve the droppable ID, DOM ref, and minimum empty drop area. Leave the composer and settings behavior intact for T2.

Steps:

1. Write the test for Scan populated and empty columns.
   Test file: `client/src/features/board/ColumnView.test.tsx`  
   Level: integration  
   Test intent: Given open Backlog with two cards and completed Shipped with none, when the columns render, then headings, flag-driven icons, counts, empty message, and attached empty drop node are observable.  
   Exercise through: Render real ColumnView in the existing component harness.  
   Test doubles: Provide workspace/catalog fixtures. Use the existing dnd-kit test adapter to capture the actual drop ref and assert it attaches to the empty zone. Leaf card view can be stubbed.  
   Expected RED: Column headers have no flag-driven icon and their normal count pills use the old appearance.
2. Run test and verify the expected result — `npm run test --workspace=client -- src/features/board/ColumnView.test.tsx -t "Scan populated and empty columns"`.
3. Add the header visuals and status icons while preserving the existing list/drop binding. Re-run the scenario and refactor with it green.

4. Write the test for Respect configured colors.
   Test file: `client/src/features/board/ColumnView.test.tsx`  
   Level: integration  
   Test intent: Given a legacy palette column and a valid OKLCH column, when mounted from persisted fixtures below the limit, then each retains its tint and its settings selection. When clear succeeds and a persisted null is rendered, the deterministic default category pastel appears.  
   Exercise through: Render real ColumnView and ColumnSettings; rerender the refreshed column from the controlled parent fixture.  
   Test doubles: Mock the save transport callback and catalogs. Keep the resolver and settings real.  
   Expected RED: A cleared color currently resolves to a neutral fill instead of a category pastel.
5. Run test and verify the expected result — `npm run test --workspace=client -- src/features/board/ColumnView.test.tsx -t "Respect configured colors"`.
6. Update the default branch of the resolver and keep the legacy, OKLCH, and clear mappings. Adjust resolver unit fixtures for the new default. Re-run the scenario and refactor with it green.

7. Write the test for Surface at-limit and over-limit states.
   Test file: `client/src/features/board/ColumnView.test.tsx`  
   Level: integration  
   Test intent: Given a saved-color column limited to two, when counts change from one to two to three to one, then the pill identifies at-limit vs over-limit, Add is disabled at two and three, settings retains the selected color, and normal saved tint and enabled Add return at one.  
   Exercise through: Render and rerender real ColumnView, AddCard and ColumnSettings. T2 reruns this contract after moving the trigger.  
   Test doubles: Provide catalog and persisted-column fixtures. Stub only leaf rendering and dnd-kit adapter as needed.  
   Expected RED: The existing at-limit and over-limit pills expose the same WIP tooltip, so the two non-normal states are not distinguishable through the explanatory label.
8. Run test and verify the expected result — `npm run test --workspace=client -- src/features/board/ColumnView.test.tsx -t "Surface at-limit and over-limit states"`.
9. Give at-limit and over-limit distinct accessible status text while preserving the existing WIP appearance and Add gate. Re-run the scenario and refactor with it green.

10. Run `npm run test --workspace=client -- src/features/board/ColumnView.test.tsx src/features/board/columnStyleResolver.test.ts` and preserve existing coverage.
11. Commit once green — `git commit -m "feat(board): restyle kanban column surfaces (refs #235)"`.

## REFERENCES LOADED

- `docs/pocket/spec/2026-12-07-board-playful-redesign/kanban-columns-and-cards.md` — Scan populated and empty columns, Respect configured colors, Surface at-limit and over-limit states.
- `docs/pocket/rule/creative-brief.md` and `docs/camel-2.0/1.webp` — token and visual direction.
- `client/src/features/board/columnColorUtils.ts`
- `client/src/shared/formatting.ts`
- `client/src/index.css`
- [dnd-kit core 6.3.1 DndContext](https://github.com/clauderic/dnd-kit/blob/%40dnd-kit%2Fcore%406.3.1/packages/core/src/components/DndContext/DndContext.tsx)
- [Tailwind 4.3.1](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.1)
- [Testing Library React 16.3.2](https://github.com/testing-library/react-testing-library/blob/v16.3.2/README.md)

## WHY THIS APPROACH

Complexity: standard. The column visual states are independently verifiable and preserve the current drop and settings contracts.

## SANDWICH CONTEXT

[CRITICAL: Keep changes in the existing Board feature and use existing contracts. No API, schema, mutation-routing, auth, or workspace boundary change.]

Adapt the existing components for the Board slice in `docs/pocket/spec/2026-12-07-board-playful-redesign/kanban-columns-and-cards.md`.

Files in scope:
- `client/src/features/board/ColumnView.tsx`
- `client/src/features/board/columnStyleResolver.ts`
- `client/src/features/board/ColumnView.test.tsx`
- `client/src/features/board/columnStyleResolver.test.ts`

Available after: none.

[RESTATE: Keep changes in the existing Board feature and use existing contracts. No API, schema, mutation-routing, auth, or workspace boundary change.]

## DELIVERABLE

- Given open Backlog with two cards and completed Shipped with none, when the columns render, then headings, flag-driven icons, counts, empty message, and attached empty drop node are observable.
- Given a legacy palette column and a valid OKLCH column, when mounted from persisted fixtures below the limit, then each retains its tint and its settings selection. When clear succeeds and a persisted null is rendered, the deterministic default category pastel appears.
- Given a saved-color column limited to two, when counts change from one to two to three to one, then the pill identifies at-limit vs over-limit, Add is disabled at two and three, settings retains the selected color, and normal saved tint and enabled Add return at one.

Format: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED

## QUALITY BAR

- Follow RED → GREEN → refactor for changed behavior. A preservation check already green is recorded as baseline evidence and never described as a failing test.
- Keep shared logic in the existing owner and inspect for duplication before extracting. Use the named commit message. Keep changes in the existing Board feature and use existing contracts. No API, schema, mutation-routing, auth, or workspace boundary change.
- Exclude Done collapse/stack, List and Calendar restyling, card-detail editors and checklist progress. Observe the 300-line budget and existing import boundaries. Do not force a palette onto explicitly customized columns.
- Report an invalid assumption about existing data or routes as NEEDS_CONTEXT.
- Rollback is a revert of this presentation change with existing persisted data intact.

## STOP CONDITIONS

Done when the listed tests and deliverables pass, required verification is recorded, and edits stay within the file map.

Escalate if a requirement needs a new request, persisted field, route, or cross-feature ownership change. Revert this task if the changed presentation cannot preserve the existing contracts.
