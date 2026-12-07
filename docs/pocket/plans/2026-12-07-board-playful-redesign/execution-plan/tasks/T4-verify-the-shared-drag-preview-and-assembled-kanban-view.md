# Task T4 — Verify the shared drag preview and assembled Kanban view

**Phase:** 1
**Depends:** T2, T3
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

### Task 4: Verify the shared drag preview and assembled Kanban view [depends: T2, T3] [test-risk]

## OBJECTIVE

Align the overlay shell to the normal card style. Keep the current DndContext, DragOverlay, event handlers, node registrations, IDs and placement; reuse card styles or shared presentation only when needed to keep the face aligned. The jsdom adapter delivers library callbacks while keeping real application code mounted. A separate real-browser check proves pointer geometry.

Steps:
1. Write the test for Scan task metadata in the live drag preview.
   Test file: `client/src/features/board/BoardPageSurface.drag.test.tsx`  
   Level: integration  
   Test intent: Given a card with Design, WEB-12, an overdue date, four assignees and two attachments, when the drag-start callback runs, then the actual Board surface overlay displays the shared metadata, cover, and card surface treatment.  
   Exercise through: Mount real BoardPageSurface, CardBody, ColumnView and drag hook and deliver start from a DndContext test adapter.  
   Test doubles: Substitute only drag sensor/geometry event delivery and the external workspace, navigation, and API boundary. The DragOverlay adapter renders children into an identifiable region instead of swallowing them.  
   Expected RED: The card body from T3 appears, but the existing overlay wrapper has the old radius and shell treatment.
2. Run test and verify the expected result — `npm run test --workspace=client -- src/features/board/BoardPageSurface.drag.test.tsx -t "Scan task metadata in the live drag preview"`.
3. Write the test for Cancel a move.
   Test file: `client/src/features/board/BoardPageSurface.drag.test.tsx`  
   Level: integration  
   Test intent: Given a card moves optimistically between two columns during a drag, when drag is canceled, then the preview disappears, both counts and original card location return, and no move was sent. Assert the optimistic destination and changed counts before cancel so disconnected drag-over wiring cannot pass.  
   Exercise through: Deliver start, over, and cancel through the mounted BoardPageSurface in separate React updates so the intermediate move renders and can be asserted.  
   Test doubles: Inject only the dnd-kit callbacks with valid card/column IDs and a stateful in-memory Board fixture. Spy on the outer move API; keep the real drag and column logic.  
   Expected RED: Cancellation behavior exists and can already pass. Record its actual pre-change result as a baseline regression; the preceding cycle is the failing new behavior for this packet.
4. Run test and verify the expected result — `npm run test --workspace=client -- src/features/board/BoardPageSurface.drag.test.tsx -t "Cancel a move"`.
5. Write the test for Recover from a rejected move.
   Test file: `client/src/features/board/BoardPageSurface.drag.test.tsx`  
   Level: integration  
   Test intent: Given a card is dragged toward an already-full column, when the move API returns a WIP rejection, then the warning appears, the original card location and counts are restored, and no second move is issued. Assert the optimistic destination and counts after over, then assert one move request targeting the full column while it is pending.  
   Exercise through: Deliver start, over, and end via the Board surface in separate React updates. Assert the pending request before rejecting its deferred promise, then observe the settled UI.  
   Test doubles: Substitute dnd-kit callback delivery and defer only the outer move API call. Reject it with the existing WIP error shape after asserting the target and optimistic state. Keep actual useBoardDragInteractions, state updates, and render.  
   Expected RED: WIP recovery behavior exists and can already pass. Record the pre-change result as a baseline regression; the overlay cycle supplies the failing new behavior.
6. Run test and verify the expected result — `npm run test --workspace=client -- src/features/board/BoardPageSurface.drag.test.tsx -t "Recover from a rejected move"`.
7. Apply the normal card's surface treatment to the shared drag composition without changing DndContext or layout contracts. Preserve callback wiring and use the cancellation test as a regression while applying the overlay changes. Do not inject a production defect to force RED. Leave recovery logic in the existing drag hook and retest the new composition through the WIP regression. Re-run every scenario above after this shared change and refactor while green.
8. Compare desktop and narrow layouts with the visual acceptance list. Smoke-test real pointer reorder, successful cross-column drop into an empty column, ordinary click routing, and native Enter/Space activation and focus recovery on header controls. Check long titles, multiple labels, empty and custom-colored columns, WIP states, tint contrast, type, radii, shadows, and avatar geometry. Run `npm run test` and `make check` from the root and record actual browser coverage.
9. Commit once green — `git commit -m "feat(board): align and verify the kanban drag preview (refs #235)"`.

## REFERENCES LOADED

- `docs/pocket/spec/2026-12-07-board-playful-redesign/kanban-columns-and-cards.md` — Scan task metadata in the live drag preview, Cancel a move, Recover from a rejected move.
- `docs/pocket/rule/creative-brief.md` and `docs/camel-2.0/1.webp` — token and visual direction.
- `client/src/features/board/useBoardDragInteractions.ts`
- `client/src/features/board/CalendarView.drag.test.tsx`
- `client/src/features/board/boardColumnMoves.ts`
- `client/src/features/board/CardView.tsx`
- `client/src/features/board/ColumnView.tsx`
- [dnd-kit core 6.3.1 DndContext](https://github.com/clauderic/dnd-kit/blob/%40dnd-kit%2Fcore%406.3.1/packages/core/src/components/DndContext/DndContext.tsx)
- [dnd-kit sortable 10.0.0](https://github.com/clauderic/dnd-kit/releases/tag/%40dnd-kit%2Fsortable%4010.0.0)
- [Tailwind 4.3.1](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.1)
- [Testing Library React 16.3.2](https://github.com/testing-library/react-testing-library/blob/v16.3.2/README.md)

## WHY THIS APPROACH

Complexity: standard. Overlay composition and move rollback become observable together at the Board surface. Browser-only pointer geometry and focus are checked manually.

## SANDWICH CONTEXT

[CRITICAL: Keep changes in the existing Board feature and use existing contracts. No API, schema, mutation-routing, auth, or workspace boundary change.]

Adapt the existing components for the Board slice in `docs/pocket/spec/2026-12-07-board-playful-redesign/kanban-columns-and-cards.md`.

Files in scope:
- `client/src/features/board/BoardPageSurface.tsx`
- `client/src/features/board/BoardPageSurface.drag.test.tsx`

Available after: T2, T3.

[RESTATE: Keep changes in the existing Board feature and use existing contracts. No API, schema, mutation-routing, auth, or workspace boundary change.]

## DELIVERABLE

- Given a card with Design, WEB-12, an overdue date, four assignees and two attachments, when the drag-start callback runs, then the actual Board surface overlay displays the shared metadata, cover, and card surface treatment.
- Given a card moves optimistically between two columns during a drag, when drag is canceled, then the preview disappears, both counts and original card location return, and no move was sent. Assert the optimistic destination and changed counts before cancel so disconnected drag-over wiring cannot pass.
- Given a card is dragged toward an already-full column, when the move API returns a WIP rejection, then the warning appears, the original card location and counts are restored, and no second move is issued. Assert the optimistic destination and counts after over, then assert one move request targeting the full column while it is pending.
- [derived] Given desktop and narrow viewports, when a member views and interacts with the assembled board, then the brief's composition and remaining manual acceptance checks above pass.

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
