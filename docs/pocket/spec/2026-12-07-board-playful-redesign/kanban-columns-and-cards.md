# Playful Kanban columns and cards

**Date:** 2026-12-07  
**Status:** approved  
**Issue:** [#235](https://github.com/rfxlamia/camel/issues/235)

## Summary

Apply the playful Board Column composition to the Kanban view. Members can scan column status and card details and reach the existing create and settings actions from the column header. Use the Board image in `docs/camel-2.0/1.webp` for visual direction and the [creative brief](../../rule/creative-brief.md) for Camel's tokens and copy.

## Context and scope

`BoardPageSurface` renders the Kanban columns, list, calendar, and drag overlay. `ColumnView` owns the drop zone and settings entry point. `AddCard` owns the composer, draft, and WIP gate. `CardView` and the drag overlay share `CardBody`.

- In scope — the Kanban column surface, status icon, count pill and WIP states, header Add and Menu, card anatomy, and drag preview styling.
- Out of scope — Done column collapse and stack, List and Calendar styling, card-detail editors, and unrelated portions of #235.
- Deferred in #235 — the reference's segmented checklist bar and completed/total count. Phase 1 retains the existing Done checkmark. When real checklist totals are available, the follow-up can show segments and counts such as `0/5`, `2/5`, and `5/5` for non-empty checklists.

## Architecture constraints and validation

Changes belong in the existing Board feature. Keep API and schema contracts, mutation routing, auth, and workspace boundaries. Keep new and non-trivially edited source files within the feature module's 300-line budget. `CalendarView.tsx` and `BoardCardTaxonomyFields.tsx` have waivers tied to their own redesigns.

| Check | Result and repository evidence |
|---|---|
| Module boundaries | PASS. `client/src/features/board/BoardPageSurface.tsx` already composes `ColumnView` and `CardBody` inside the Board feature. The existing files are under 300 lines. `scripts/feature-modules/map.mjs` identifies the two adjacent waivers. |
| Column data and appearance | PASS. `boardTypes.ts` exposes `isDone`, `color`, `wipLimit`, and `cards`. `columnStyleResolver.ts`, `columnColorUtils.ts`, and `columnStyleResolver.test.ts` cover stored legacy names, OKLCH, defaults, and the over-limit override. `client/src/index.css` supplies category tokens and the radius and shadow used by the brief. |
| Existing create and drag flows | PASS. `AddCard.tsx` computes the WIP gate. `useAddCardSubmit.ts` owns submit state and form errors. `useBoardPageActions.ts` handles post-create refresh separately from creation errors. `useBoardDragInteractions.ts` registers a pointer sensor and has cancel, WIP rejection, and stale-write recovery paths. |
| Card metadata and access | PASS. `server/src/modules/board/board.ts` and `server/src/lib/card-response.ts` populate the Board response from the existing workspace-member route. `boardTypes.ts` has optional key and labels plus assignees and attachments. `client/src/shared/boardViewUtils.ts` supplies the existing Done and overdue rules. These fields cover all metadata in scope. |
| New dependencies, performance, and compatibility | PASS. The design reuses in-memory board data and the current render and mutation paths. There is no new request, storage, or dependency. Card and column identifiers stay stable. Behavior of newly introduced external APIs is N/A because this design uses existing application integration points. |

## Dependencies

Use the installed React 18, Tailwind CSS 4 tokens, Lucide icons, and existing dnd-kit integration. Use the existing Vitest and Testing Library setup for regression tests. New dependencies — none.

## Stories, rules, and examples

- As a Board member, I want to recognize a column and its workload, then add a task or open settings from the header. Rules — the title and live count come from the column, the icon reflects its done flag, and saved colors and WIP still apply. Examples — an empty completed column can accept a drop, and a 2-card column with a limit of 2 disables Add.
- As a Board member, I want to scan task details without opening every task. Rules — show the metadata available in the Board response, keep existing completion and due-date logic, and use the same anatomy in the overlay. Examples — four assignees become three avatars and a `+1` marker, and a legacy card can render just its title.

## Acceptance criteria

```gherkin
Scenario: Scan populated and empty columns
  Given an uncolored open column with two cards and an uncolored completed column named Shipped with no cards
  When a member opens Kanban
  Then each header shows its title, an open or completed icon according to the stored flag, and the card count
  And Shipped shows the empty state and remains a drop target

Scenario: Respect configured colors
  Given columns configured with a legacy palette name and a valid OKLCH value
  When a member reloads Kanban below the WIP limits
  Then each saved color is recognizable and stays selected in its settings
  And clearing the color applies the default pastel

Scenario: Surface at-limit and over-limit states
  Given a column configured with a WIP limit of two
  When its card count reaches two or three
  Then the header shows 2 / 2 or 3 / 2 with its corresponding WIP state and Add is disabled
  And at three the existing over-limit appearance takes precedence and the saved color remains selected in settings
  And dropping back below the limit restores the saved color and makes Add available

Scenario: Use the header controls
  Given an editable column below its WIP limit with a policy
  When a member uses the header Add control with the keyboard
  Then the existing composer opens and focuses its title field
  And dismissing the composer returns focus to a usable header control
  And the distinct Menu control opens the existing settings and the policy remains readable when settings are closed

Scenario: Recover from a create failure
  Given a member opens the composer from the header and enters a task with metadata
  When the existing create action fails
  Then the draft remains available and the existing error is shown
  And a successful retry creates one card and closes the composer

Scenario: Avoid duplicate creation when only refresh fails
  Given the server accepts the create request
  When the follow-up board refresh fails
  Then the composer follows the existing successful-create path
  And refreshing the board shows the single created card

Scenario: Scan a task with metadata
  Given a card with label Design, key WEB-12, a title, a due date before today, four assignees, and two ordered attachments
  When a member views or drags the unfinished card
  Then the card and drag preview show the label, key, title, overdue date, three assignee avatars and a +1 marker
  And the existing cover and attachment overflow remain visible

Scenario: Read cards with missing metadata
  Given an older card without a key, labels, due date, assignees, or attachments and a card with a label color that cannot be used
  When Kanban renders the cards
  Then the older card shows its title and omits empty metadata
  And the other card shows the label name with a readable fallback

Scenario: Read a completed card
  Given a completed card with a due date before today
  When Kanban renders the card
  Then the Done checkmark is visible and the date has its regular appearance
  And the card has no checklist progress bar

Scenario: Cancel a move
  Given a member drags a card from one column over another
  When the drag is canceled
  Then the card and both counts return to their starting state and the move is not sent

Scenario: Recover from a rejected move
  Given a member drops a card into a full column
  When the move handler receives a WIP rejection
  Then the existing warning appears and the card and counts are restored
```

Visual acceptance — compare desktop and narrow Kanban layouts against the brief with an empty column, long title, multiple labels, custom color, and each WIP state. Check category tints and icon contrast, white normal count pills, 18px column and card radii, white cards with `shadow-md`, Plus Jakarta Sans typography, and 24px avatars with white borders. Check that layout and focus indicators keep Add and Menu usable, the ordinary card click still opens the detail route, and existing same-column reorder and successful cross-column move still work. Run `npm run test` from the repository root and `make check` at implementation verification.

## Design decision

**Recommended — adapt the existing column and card components.** Use the current column identity and WIP resolver for the header, place the existing composer's trigger in the header and retain an inline composer, and keep the shared card body for the drag preview. This supports the create recovery and WIP scenarios without adding a second draft or changing drag identities.

**Alternative — compose a separate Kanban presentation around the existing actions.** A separate column and card shell could give layout more freedom and satisfy the visual scenarios. It would have to forward the same droppable and sortable bindings and coordinate with the existing composer to satisfy the drop, cancel, and failed-create scenarios. Keep this option for later if the existing components cannot accommodate the layout within the line budget.

## Assumptions

- Default tints are presentation-only and deterministic. The column's explicit color preference takes precedence below the over-limit state. Column titles stay user-defined, and open and completed icons follow the stored done flag. This means some templates or customized boards will use different colors or icons from the reference.
- The reference establishes visual direction. It includes checklist and sprint-specific data that this Board slice does not render. The checklist exception is recorded directly in #235.

## Independent review

The edge-case hunter returned Clear. The scenarios were refined to capture the current pointer drag behavior, split cancellation from WIP rejection, preserve the saved color through the over-limit override, recover focus on the new header controls, and distinguish a failed create from a failed refresh after successful creation.

## Rollback

Revert the Board presentation changes. Persisted cards, column settings, and API contracts remain compatible.
