# Task T3 — Apply the card anatomy and metadata fallbacks

**Phase:** 1
**Depends:** none
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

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
