# Task T2 — Move the existing create trigger into the column header

**Phase:** 1
**Depends:** T1
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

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
