# EXECUTION PLAN — Playful Kanban columns and cards

**Date:** 2026-12-07  
**Spec:** docs/pocket/spec/2026-12-07-board-playful-redesign/kanban-columns-and-cards.md  
**Status:** draft  
**Total tasks:** 4

## Preflight Summary

- Baseline `6aa5f38e9b216d69730574ef2ab86d5efb410a4e`. Reviewed the Board feature, shared Board helpers, BoardPage caller, and workspace-scoped Vitest tests. Recent changes include the Phase 0 brand foundation and column deletion handling.
- The baseline run passed 38 tests across four relevant suites. Client Vitest uses jsdom and `client/src/shared/testSetup.ts`. Extend colocated suites. Run filtered tests with the client workspace script and full tests from the repo root.
- Reuse the appearance resolver, `wipStatus`, existing AddCard composer, date and completion helpers, label glyph/color conventions, and the current card attachment ordering.
- Lockfile versions consulted. [React 18.3.1 hooks](https://github.com/facebook/react/blob/v18.3.1/packages/react/src/ReactHooks.js), [dnd-kit core 6.3.1 DndContext](https://github.com/clauderic/dnd-kit/blob/%40dnd-kit%2Fcore%406.3.1/packages/core/src/components/DndContext/DndContext.tsx), [dnd-kit sortable 10.0.0](https://github.com/clauderic/dnd-kit/releases/tag/%40dnd-kit%2Fsortable%4010.0.0), [Tailwind 4.3.1](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.1), [Testing Library React 16.3.2](https://github.com/testing-library/react-testing-library/blob/v16.3.2/README.md), and [Vitest 4.1.10 filtering](https://github.com/vitest-dev/vitest/blob/v4.1.10/docs/guide/filtering.md). Context7 returned an exact RTL source and current React and dnd-kit guidance. Tagged source anchors the existing React hook and dnd-kit contract. Use existing native button semantics and verified repository integrations. Lucide React 1.21.0 supplies icons already imported by the feature. No new library API or dependency is required. Browser layout and actual pointer behavior require implementation-time manual verification.
- Parsed spec. Eleven explicit scenarios, one derived visual acceptance check, and a negative progressbar assertion. The spec uses existing components and preserves custom colors. Rollback is a targeted revert. No blocking conflicts surfaced.

## Review Record

- Independent spec review approved after the steps were reordered to capture new failures and existing regression baselines before each shared edit.
- The independent test strategy audit covered T1, T2, T4, and the T3 card rendering seam used by T4. Two findings were applied in T2 and T4. The revised packets passed focused spec review.

## Execution Overview

### Recommended Order

```
T1 → T2 → T4
T3 ──────→ T4
```

### Parallelizable Groups

| Group | Tasks | Unblocked After |
|---|---|---|
| Group A | T1, T3 | Start |
| Group B | T2 | T1 completes |
| Group C | T4 | T2 and T3 complete |

### Constraints Reminder

Keep changes in the existing Board feature and use existing contracts. No API, schema, mutation-routing, auth, or workspace boundary change. New and non-trivially edited source stays within 300 lines. Done collapse and stack, List and Calendar redesign, card-detail editors, and checklist progress are outside this slice. Defaults are deterministic presentation; configured column colors are still honored below over-limit. Dependency order is recommended and Pocket controls actual sequencing.

### File Structure Map

```

Rule: Restyle Kanban column surfaces and WIP indicators
  Modify: client/src/features/board/ColumnView.tsx
  Modify: client/src/features/board/columnStyleResolver.ts
  Test: client/src/features/board/ColumnView.test.tsx
  Test: client/src/features/board/columnStyleResolver.test.ts

Rule: Move the existing create trigger into the column header
  Modify: client/src/features/board/ColumnView.tsx
  Modify: client/src/features/board/AddCard.tsx
  Test: client/src/features/board/ColumnView.test.tsx
  Test: client/src/pages/BoardPage.test.tsx

Rule: Apply the card anatomy and metadata fallbacks
  Modify: client/src/features/board/CardView.tsx
  Test: client/src/features/board/CardView.test.tsx

Rule: Verify the shared drag preview and assembled Kanban view
  Modify: client/src/features/board/BoardPageSurface.tsx
  Create test: client/src/features/board/BoardPageSurface.drag.test.tsx (created by: T4)

```

## Pocket Packets

---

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

---

### Task 2: Move the existing create trigger into the column header [depends: T1] [test-risk]

## OBJECTIVE

Keep one composer instance and one draft. Keep the existing accessible Add card name so existing users and tests can locate it, with column context provided by the containing section. Preserve update/delete Settings behavior and the composer position in the column flow. Restore focus to Menu when Add becomes disabled during submission or close. Do not edit create or refresh handlers.

Steps:
1. Write the test for Use the header controls.
   Test file: `client/src/features/board/ColumnView.test.tsx`  
   Level: integration  
   Test intent: Given a column with a policy and available capacity, when its header Add is activated, then its only composer opens, focuses the editor, and returns focus to usable header controls on dismissal. In a second variant, rerender at the WIP limit with the composer already open and verify dismissal focuses the actual Menu button because Add is now disabled. The distinct Menu opens real column settings and closing settings makes policy readable.  
   Exercise through: Render real ColumnView, AddCard, and ColumnSettings. Verify native button type/accessibility and focus in jsdom; smoke-test Enter and Space on desktop in T4.  
   Test doubles: Stub dnd-kit registration and unrelated catalog/API assets only. Keep real editor and composer. Do not claim click dispatch proves native keyboard activation.  
   Expected RED: The existing Add trigger lives after the list and has no focus-return contract.
2. Run test and verify the expected result — `npm run test --workspace=client -- src/features/board/ColumnView.test.tsx -t "Use the header controls"`.
3. Write the test for Recover from a create failure.
   Test file: `client/src/pages/BoardPage.test.tsx`  
   Level: integration  
   Test intent: Given a real header-triggered composer, when a create API rejection occurs after entering a task and metadata, then the draft and error remain. A retry sends the intended metadata and a successful refresh shows one created card and closes the composer.  
   Exercise through: Render BoardPage through BoardPageSurface with real ColumnView, composer, and useBoardPageActions.  
   Test doubles: Stub create API to reject then succeed; use the BoardPage harness with a controllable refresh fixture showing one stored card. Keep the compose/submit/action collaboration real.  
   Expected RED: The header has no Add trigger; the integration requires this entry point, rather than the existing footer entry point.
4. Run test and verify the expected result — `npm run test --workspace=client -- src/pages/BoardPage.test.tsx -t "Recover from a create failure"`.
5. Write the test for Avoid duplicate creation when only refresh fails.
   Test file: `client/src/pages/BoardPage.test.tsx`  
   Level: integration  
   Test intent: Given an accepted create from the header, when automatic refresh fails once and recovers, then the successful-create path dismisses the form, only one write is sent, the refresh retry happens, and the refreshed board presents one card.  
   Exercise through: BoardPage through the header and real composer/action handler.  
   Test doubles: Use the existing BoardPage integration mocks of create transport and refresh. Make the refreshed fixture show the stored card only on the successful retry; do not mock the action hook.  
   Expected RED: The header has no Add trigger. Existing footer-triggered no-duplicate behavior is expected to pass unchanged and is a baseline guard.
6. Run test and verify the expected result — `npm run test --workspace=client -- src/pages/BoardPage.test.tsx -t "Avoid duplicate creation when only refresh fails"`.
7. Move only the existing trigger into the header, and use the existing editor API plus a stable trigger/ref for focus recovery. Wire header activation to the same draft/submit instance. Preserve existing API error and WIP handling, and adapt existing BoardPage coverage to the new entry point. Keep the same success path for the header and reuse the existing refresh-failure test fixture. Reconfirm WIP coverage and editor draft behavior. Re-run every scenario above after this shared change and refactor while green.
8. Run `npm run test --workspace=client -- src/features/board/ColumnView.test.tsx src/pages/BoardPage.test.tsx` and preserve existing coverage. Run `npm run test --workspace=client -- src/features/board/AddCard.test.tsx` to cover the existing composer and staging behavior.
9. Commit once green — `git commit -m "feat(board): move add-card action into column headers (refs #235)"`.

## REFERENCES LOADED

- `docs/pocket/spec/2026-12-07-board-playful-redesign/kanban-columns-and-cards.md` — Use the header controls, Recover from a create failure, Avoid duplicate creation when only refresh fails.
- `docs/pocket/rule/creative-brief.md` and `docs/camel-2.0/1.webp` — token and visual direction.
- `client/src/features/board/AddCardForm.tsx`
- `client/src/features/board/useAddCardSubmit.ts`
- `client/src/features/board/useBoardPageActions.ts`
- `client/src/features/board/ColumnSettings.tsx`
- `client/src/features/board/AddCard.test.tsx`
- [React 18.3.1 hooks](https://github.com/facebook/react/blob/v18.3.1/packages/react/src/ReactHooks.js)
- [Testing Library React 16.3.2](https://github.com/testing-library/react-testing-library/blob/v16.3.2/README.md)
- [Vitest 4.1.10 filtering](https://github.com/vitest-dev/vitest/blob/v4.1.10/docs/guide/filtering.md)

## WHY THIS APPROACH

Complexity: standard. The trigger, composer, WIP threshold, and refresh path cross component and API boundaries.

## SANDWICH CONTEXT

[CRITICAL: Keep changes in the existing Board feature and use existing contracts. No API, schema, mutation-routing, auth, or workspace boundary change.]

Adapt the existing components for the Board slice in `docs/pocket/spec/2026-12-07-board-playful-redesign/kanban-columns-and-cards.md`.

Files in scope:
- `client/src/features/board/ColumnView.tsx`
- `client/src/features/board/AddCard.tsx`
- `client/src/features/board/ColumnView.test.tsx`
- `client/src/pages/BoardPage.test.tsx`

Available after: T1.

[RESTATE: Keep changes in the existing Board feature and use existing contracts. No API, schema, mutation-routing, auth, or workspace boundary change.]

## DELIVERABLE

- Given a column with a policy and available capacity, when its header Add is activated, then its only composer opens, focuses the editor, and returns focus to usable header controls on dismissal. In a second variant, rerender at the WIP limit with the composer already open and verify dismissal focuses the actual Menu button because Add is now disabled. The distinct Menu opens real column settings and closing settings makes policy readable.
- Given a real header-triggered composer, when a create API rejection occurs after entering a task and metadata, then the draft and error remain. A retry sends the intended metadata and a successful refresh shows one created card and closes the composer.
- Given an accepted create from the header, when automatic refresh fails once and recovers, then the successful-create path dismisses the form, only one write is sent, the refresh retry happens, and the refreshed board presents one card.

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

---

### Task 3: Apply the card anatomy and metadata fallbacks [prereq]

## OBJECTIVE

Use the existing label vocabulary, due/date and Done helpers, attachment ordering and thumbnail retry, and existing assignee identity and overflow rules. Keep CardView click and sortable bindings. Keep descriptive text and attachment previews while revising the visual hierarchy. T4 verifies the actual overlay composition.

Steps:
1. Write the test for Scan a task with metadata.
   Test file: `client/src/features/board/CardView.test.tsx`  
   Level: unit  
   Test intent: Given Design, WEB-12, a title, yesterday's due date, four assignees and two attachments, when CardBody renders, then the label, key, title, overdue metadata, three avatars plus one, cover and attachment overflow are visible.  
   Exercise through: Render real shared CardBody. T4 separately verifies this view inside the real overlay.  
   Test doubles: Freeze the clock and supply card fixtures; leave dates, ordering, and display helpers real.  
   Expected RED: CardBody currently omits label pills and uses 20px avatars.
2. Run test and verify the expected result — `npm run test --workspace=client -- src/features/board/CardView.test.tsx -t "Scan a task with metadata"`.
3. Write the test for Read cards with missing metadata.
   Test file: `client/src/features/board/CardView.test.tsx`  
   Level: unit  
   Test intent: Given a legacy card without key, labels, due date, assignees or attachments and a labeled card with unusable color, when both card bodies render, then the first omits empty metadata and the second shows a readable label fallback.  
   Exercise through: Render CardBody with both fixture variants.  
   Test doubles: No internal mocks. Supply the minimized card objects and use the existing test fixtures.  
   Expected RED: The legacy-card fallback already passes. An unsupported label color currently renders no label text at all.
4. Run test and verify the expected result — `npm run test --workspace=client -- src/features/board/CardView.test.tsx -t "Read cards with missing metadata"`.
5. Write the test for Read a completed card.
   Test file: `client/src/features/board/CardView.test.tsx`  
   Level: unit  
   Test intent: Given a completed card with a past due date, when CardBody renders, then it shows the Done checkmark and regular date, omits checklist progress, and keeps the brief's metadata treatment.  
   Exercise through: Render real CardBody and check the new metadata row contract as well as the preserved semantic outputs.  
   Test doubles: Freeze the local date. Keep isCardDone and isDueOverdue real.  
   Expected RED: The current completion semantics already pass. The completed-card date uses the existing 12px pill treatment instead of the brief's 13px metadata style.
6. Run test and verify the expected result — `npm run test --workspace=client -- src/features/board/CardView.test.tsx -t "Read a completed card"`.
7. Apply the card hierarchy, labels, metadata, 24px avatars and the brief's card surface to the existing components. Render available metadata only, and explicitly fall back to a validated readable pill for unavailable label colors. Carry the Done marker and date behavior through the new metadata styling. Assert progressbar absence and retain the existing no-key and attachment regressions. Re-run every scenario above after this shared change and refactor while green.
8. Run `npm run test --workspace=client -- src/features/board/CardView.test.tsx` and preserve existing coverage.
9. Commit once green — `git commit -m "feat(board): apply playful kanban card anatomy (refs #235)"`.

## REFERENCES LOADED

- `docs/pocket/spec/2026-12-07-board-playful-redesign/kanban-columns-and-cards.md` — Scan a task with metadata, Read cards with missing metadata, Read a completed card.
- `docs/pocket/rule/creative-brief.md` and `docs/camel-2.0/1.webp` — token and visual direction.
- `client/src/features/board/CardView.integration.test.tsx`
- `client/src/features/board/cardAttachmentUtils.ts`
- `client/src/shared/boardViewUtils.ts`
- `client/src/shared/TrackerGlyphs.tsx`
- `client/src/shared/atomClasses.ts`
- [dnd-kit sortable 10.0.0](https://github.com/clauderic/dnd-kit/releases/tag/%40dnd-kit%2Fsortable%4010.0.0)
- [Tailwind 4.3.1](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.1)
- [Testing Library React 16.3.2](https://github.com/testing-library/react-testing-library/blob/v16.3.2/README.md)

## WHY THIS APPROACH

Complexity: standard. CardBody is shared by the ordinary card and overlay. Its rendering can be verified independently of column changes.

## SANDWICH CONTEXT

[CRITICAL: Keep changes in the existing Board feature and use existing contracts. No API, schema, mutation-routing, auth, or workspace boundary change.]

Adapt the existing components for the Board slice in `docs/pocket/spec/2026-12-07-board-playful-redesign/kanban-columns-and-cards.md`.

Files in scope:
- `client/src/features/board/CardView.tsx`
- `client/src/features/board/CardView.test.tsx`

Available after: none.

[RESTATE: Keep changes in the existing Board feature and use existing contracts. No API, schema, mutation-routing, auth, or workspace boundary change.]

## DELIVERABLE

- Given Design, WEB-12, a title, yesterday's due date, four assignees and two attachments, when CardBody renders, then the label, key, title, overdue metadata, three avatars plus one, cover and attachment overflow are visible.
- Given a legacy card without key, labels, due date, assignees or attachments and a labeled card with unusable color, when both card bodies render, then the first omits empty metadata and the second shows a readable label fallback.
- Given a completed card with a past due date, when CardBody renders, then it shows the Done checkmark and regular date, omits checklist progress, and keeps the brief's metadata treatment.
- [must-not] Given Phase 1 card data, when a card renders, then no checklist progress indicator appears.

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

---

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

---

## Plan Summary

| Task | Name | Depends | Complexity | Key Verification |
|---|---|---|---|---|
| T1 | Restyle Kanban column surfaces and WIP indicators | none | Standard | Scan populated and empty columns; Respect configured colors; Surface at-limit and over-limit states |
| T2 | Move the existing create trigger into the column header | T1 | Standard | Use the header controls; Recover from a create failure; Avoid duplicate creation when only refresh fails |
| T3 | Apply the card anatomy and metadata fallbacks | none | Standard | Scan a task with metadata; Read cards with missing metadata; Read a completed card |
| T4 | Verify the shared drag preview and assembled Kanban view | T2, T3 | Standard | Scan task metadata in the live drag preview; Cancel a move; Recover from a rejected move |
