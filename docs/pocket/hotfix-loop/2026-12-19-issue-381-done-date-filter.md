# Hotfix Loop — #381: Add completion date filter to Done column for daily reporting

- Issue: https://github.com/rfxlamia/camel/issues/381
- Branch: wt/381-done-date-filter
- Baseline SHA: 6c5030962254eeb229c048d1ce796e29606f276a
- Worktree: `.worktree/381-done-date-filter` (API 3021, client http://localhost:5193)
- Education: implement-by-agent (no `## Pocket Education` heading; hotfix guard skipped)
- Sync: off
- Pacing: batch through chunk C4 (authorized 2026-12-19 by the workspace loop rule)
- advisor approval: two testability returns, then the user froze the revised list on 2026-12-19: "Bekukan daftar ini (Recommended)". Count rule, same day: "Irisan, Semua tetap penuh (Recommended)".

## Acceptance Criteria (frozen 2026-12-19)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Given the kanban board, when a Done column header renders in ColumnView, then that header offers Semua (selected by default), Hari ini, Kemarin, Minggu ini, and Rentang tanggal. Each isDone column has its own control and selection. A column that is not Done has none. List and Timeline do not gain this control and are otherwise unchanged. | FAILING | — |
| AC2 | Given cards in one Done column on the kanban, when Hari ini, Kemarin, Minggu ini, or a complete Rentang tanggal is selected, then only that column hides or shows cards by doneAt. Other columns are unchanged. An incomplete Rentang tanggal does not filter (AC8). | FAILING | — |
| AC3 | Given a Done column, when the completion filter is Semua, the header badge number is the full column length, including when a #283 board filter hides cards, and the WIP over/at/under color uses that full length. When Hari ini, Kemarin, Minggu ini, or a complete Rentang tanggal is selected, the badge number equals cards that match that window and are not removed by the board filter (no board filter means every window match), including cards hidden only by a collapsed Done stack. A WIP-limited badge still reads `count / limit`. Over/at/under color and the column chrome that uses that status stay based on the full column length for Semua and for an active date filter. | FAILING | — |
| AC4 | Given a card with doneAt set, when its details panel is open, the Done row shows that instant in the viewer's runtime local timezone (the same zone as the date filters, not the workspace timezone) as `D MMM YYYY, HH:mm` (24-hour, minute precision). Created and Started stay relative. doneAt null shows an em dash. The board card face does not show this date. | FAILING | — |
| AC5 | Given a filtered Done column, when Semua is selected again, every card in that column is listed, subject only to the existing board filter and the existing stack, and the header count is the full column length. | FAILING | — |
| AC6 | Given Hari ini, Kemarin, Minggu ini, or a custom range, when it is applied, every day boundary uses the viewer's runtime local timezone, not the workspace timezone and not UTC. | FAILING | — |
| AC7 | Given Minggu ini, when it is applied, the window starts at Monday 00:00:00.000 in the viewer's local timezone and ends at the end of the viewer's current local day. A half-open end at the next local midnight is equivalent. | FAILING | — |
| AC8 | Given Rentang tanggal with both dates set, a doneAt from the start date's local midnight inclusive through the end date's local end of day inclusive matches, including when both dates are the same day. Until both dates are set, that column stays unfiltered. If the start date is after the end date, no card matches and the dates are not swapped. | FAILING | — |
| AC9 | Given a card that was in a Done column, when it moves to a non-done column (done_at cleared) and later returns to a Done column, done_at becomes that new entry time, not the earlier one. A tracker status change that moves the card between columns follows the same rule. A status change that does not move the card does not rewrite done_at. Column-role remap is out of scope. | FAILING | — |
| AC10 | Given a Done card whose doneAt is null, when the filter is Hari ini, Kemarin, Minggu ini, or a complete custom range, the card is hidden. It is shown under Semua. | FAILING | — |
| AC11 | Given a Done column stacked so only one card is visible, when a completion filter matches several cards, the header count includes the matching cards hidden by the stack. With a board filter active, those hidden cards must also pass it (AC3). | FAILING | — |
| AC12 | Saving a card's editable fields, reordering it inside a Done column, or moving it from one Done column to another Done column leaves done_at unchanged, including when done_at is null. Moving from a non-done column into a Done column stamps the entry time. | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Pure local completion-window matcher and unit tests | — | AC6, AC7, AC8, AC10 | DONE | 9bbd4f6d |
| C2 | Done column header control in ColumnView, badge count, stack | AC1, AC2, AC3, AC5, AC6, AC7, AC8, AC10, AC11 | — | TODO | — |
| C3 | Exact Done timestamp in the card details meta row | AC4 | — | TODO | — |
| C4 | Board move and tracker status-change done_at invariant | AC9, AC12 | — | TODO | — |

## Log

- 2026-12-19 Setup on worktree `wt/381-done-date-filter` at `6c503096`. Education guard skipped. Sync off. Batch through C4. No schema change; shared database.
- 2026-12-19 Advisor return 1 (testability): lock the control to ColumnView, require null done_at to stay null, and ask which count the badge uses when the board filter is also on. List and Timeline stay unchanged.
- 2026-12-19 User on the badge count: "Irisan, Semua tetap penuh (Recommended)".
- 2026-12-19 Advisor return 2 (testability): WIP color stays on the full column length while a date filter is active. AC2's trigger is a complete preset, not an incomplete Rentang tanggal.
- 2026-12-19 User froze this list: "Bekukan daftar ini (Recommended)".
- 2026-12-19 C1 plan review round 1 BLOCKED. Critical: Sunday must lock the Monday offset `(getDay() + 6) % 7`, and the test file must pin `TZ=America/New_York` before imports because CI does not set TZ. Warnings accepted: Kemarin bounds, real local midnights, DST via `setDate` not `+ 86400000`, inverted range must reject an interior day, red test before the module exists.
- 2026-12-19 C1 plan review round 2 BLOCKED. Critical: Minggu ini on Saturday must end at the next local midnight, not at Sunday night. Warning accepted: DST tests must include the disputed hour, not only the wrong midnight.
- 2026-12-19 C1 plan reviewed (APPROVED round 3, no CRITICAL). Warning fixed in the test list before code: the 2026-12-19 range is called with `now` on another day, and a 2026-12-18 range on 2026-12-19 matches Kemarin's bounds. Info applied: spring includes `2026-03-09T03:30:00.000Z`; Kemarin on 2026-11-02 includes `2026-11-01T04:30:00.000Z`. Plan:
  - Add `doneCompletionFilter.ts` in `client/src/features/board/` and do not re-export it from `index.ts`. Export `completionWindow(selection, now)` and `doneAtInWindow(doneAt, window)`. Selection is Semua, Hari ini, Kemarin, Minggu ini, or Rentang `{ start?: string, end?: string }` as `YYYY-MM-DD`. Semua, a missing side, an empty string, or a string `validDateOnly` rejects returns an open window. Start after end returns an empty window and the dates are not swapped. Hari ini, Kemarin, and a complete range are half-open `[local start midnight, next local midnight)`. Minggu ini is half-open from Monday 00:00:00.000 local through the next local midnight after `now` (end of today, not end of Sunday). Monday offset is `(getDay() + 6) % 7` days back (Sunday is 6, Monday is 0). Both the Monday start and the end are copied `Date`s: the end is a copy of `now` with `setDate(getDate() + 1)` then `setHours(0, 0, 0, 0)`, never Monday plus 7 days and never `+ 86_400_000`. Do not use `inboxFormatting.startOfDay`. Use runtime local `Date` getters only. Do not call `localDateInTimezone`, `mondayOf`, or the due-this-week helper. Pass range strings through `validDateOnly`.
  - `doneAtInWindow`: an open window matches every doneAt, including null. An empty window matches nothing. A bounded window matches only a parseable non-null instant with `start <= t < end`.
  - Tests first in `doneCompletionFilter.test.ts`. Line 1 is `// @vitest-environment node`. The next line sets `process.env.TZ = "America/New_York"` before any import. The file asserts `new Date(2026, 11, 19).getTimezoneOffset() === 300`. Build midnights with `new Date(year, monthIndex, day)`, never `new Date("YYYY-MM-DD")`.
  - Cases use Z instants that are correct in New York only. Saturday 2026-12-19 15:00 local is Hari ini: exclude `2026-12-19T04:30:00.000Z`, include `2026-12-19T05:00:00.000Z` and `2026-12-20T04:59:59.999Z`, exclude `2026-12-20T05:00:00.000Z`. Same now for Kemarin: include `2026-12-18T05:00:00.000Z` and `2026-12-19T04:30:00.000Z`, exclude `2026-12-19T05:00:00.000Z` and `2026-12-18T04:30:00.000Z`. Same Saturday now for Minggu ini: include `2026-12-19T20:00:00.000Z`, exclude `2026-12-20T05:00:00.000Z` and `2026-12-20T20:00:00.000Z`. Sunday 2026-12-20 15:00 local for Minggu ini: include the Monday start `2026-12-14T05:00:00.000Z`, exclude `2026-12-14T04:59:59.999Z`, include `2026-12-20T20:00:00.000Z`, exclude `2026-12-21T05:00:00.000Z`. Same-day range 2026-12-19 includes `2026-12-19T05:00:00.000Z` and `2026-12-20T04:59:59.999Z` and excludes `2026-12-19T04:30:00.000Z` and `2026-12-20T05:00:00.000Z`, with `now` on another day. Inverted start 2026-12-20 end 2026-12-18 excludes local noon on 2026-12-19. Incomplete range and invalid `2026-02-31` match null and any instant. Null matches only an open window. DST spring, now 2026-03-08 15:00 local: Hari ini includes `2026-03-09T03:30:00.000Z`, excludes `2026-03-09T04:30:00.000Z` and `2026-03-09T05:00:00.000Z`. DST fall, now 2026-11-01 15:00 local: Hari ini includes `2026-11-02T04:30:00.000Z` and excludes `2026-11-02T05:00:00.000Z`.
  - TDD from this worktree: run `TZ=America/New_York make test-focused WORKSPACE=client FILE=src/features/board/doneCompletionFilter.test.ts` before the module exists and expect failure because the module is missing. Then implement only the matcher. Run that same command and expect pass, then `make check`. No UI, no persistence, no workspace-timezone argument.
- 2026-12-19 C1 DONE 9bbd4f6d. Red run: `Cannot find module './doneCompletionFilter'` (vitest exit 1). Green run on that commit: `TZ=America/New_York make test-focused WORKSPACE=client FILE=src/features/board/doneCompletionFilter.test.ts` → 13 passed, and the same command without the shell TZ prefix → 13 passed. `make check` passed before the commit; the pre-commit hook formatted one file and its staged lint passed. AC6, AC7, AC8, and AC10 stay FAILING until C2 renders the filter.

## Amendments

- None.
