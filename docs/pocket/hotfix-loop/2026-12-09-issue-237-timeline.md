# Hotfix Loop — #237 item 3: Timeline / Roadmap

- Issue: https://github.com/rfxlamia/camel/issues/237 (Epic Phase 3; one ledger per item)
- Branch: feat/237-collaboration (one branch and one PR for all five #237 ledgers)
- Baseline SHA: 61f4ad354c96c383de5e401087a30a1fe745b9ec
- Education: implement-by-agent
- Sync: off
- Pacing: batch run, see `2026-12-09-issue-237-comments.md` (V's autonomous instruction quoted there).
- Intake status: frozen 2026-12-09 by the agent under V's autonomous instruction. Defaults marked (assumed) are listed in the PR.
- Cross-cutting ACs X1–X4: see the comments ledger; verified per chunk, audited at the end.

## Acceptance Criteria (frozen 2026-12-09)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| T1 | A Tracker project page has a List / Timeline switch kept in the query string (`?view=timeline`). Timeline groups the project's items by phase (phase order, then No phase). Each item row shows its title, its first assignee's name (or Unassigned), and a bar from its start date to its end date (assumed: only one date → a one-day bar on that date). Items with no dates are listed under the group as unscheduled. | PASS | TrackerProjectPage.test 'timeline view (#237)' + TrackerTimeline today-line test @ b59372b |
| T2 | Each item bar shows a percent: 100 when the item's status is done, otherwise the checklist ratio when the item has a checklist, otherwise 0 (assumed rule). Each phase header shows the phase's `rollup()` percent. | PASS | trackerTimelineModel.test + TrackerTimeline.test @ ee84ed1 |
| T3 | The timeline shows a window of 14 days (2-week zoom) or 28 days (4-week zoom), starting on the Monday of the current week; Previous and Next shift it by its length, and Today returns to the current week. A today line is drawn when today is in the window. Bars outside the window are clipped. | PASS | TrackerProjectPage.test 'timeline view (#237)' + TrackerTimeline today-line test @ b59372b |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Timeline model and view: groups, bars, percent | T2 | T1, T3 | DONE | ee84ed1 |
| C2 | Page switch, zoom, navigation, today line | T1, T3 | — | DONE | b59372b |

## Log

- 2026-12-09 ACs frozen (agent).

- 2026-12-09 C1 plan reviewed (APPROVED B+, no CRITICAL; applied W1 UTC weekday labels with test, W2 role=img bar label and percent outside the bar, W3 clip edges rendered and announced, W4 optional checklist, W5 inclusive end tests, W6 row component split). Plan verbatim:
  # T-C1: timeline model and view (issue #237 item 3; completes T2, advances T1/T3)
  
  ## Scope (client only, inside features/tracker; no new feature module)
  1. `features/tracker/trackerTimelineModel.ts` (pure, dates as `YYYY-MM-DD`, UTC day math so time zones can't shift a day):
     - `mondayOf(date)`, `addDays(date, n)`, `dayDiff(a, b)`.
     - `itemDates(item)`: start = startDate ?? endDate ?? dueDate, end = endDate ?? dueDate ?? startDate, ordered so start <= end; both null -> unscheduled. Board items only carry dueDate today, so they show as a one-day bar on it (default, noted in PR).
     - `itemPercent(item)`: 100 when `status.category === "completed"`, else round(done/total*100) when `checklist.total > 0`, else 0 (T2 rule).
     - `placeBar({start,end}, windowStart, days)` -> `{ startCol, span, clippedStart, clippedEnd } | null` (null when wholly outside; clipped flags when cut at an edge). (T3 clipping)
     - `buildTimeline(project, itemsByPhase, windowStart, days)` -> `{ days: string[], groups }`. Groups follow `project.phases` sorted by position, then `No phase` only when it has items; each group: `{ key, name, rollup: rollup(items), rows, unscheduled }`; rows keep the existing item order (itemsByPhase is already position-sorted); row = `{ item, assignee: first assignee displayName or "Unassigned", percent, dates, bar }`.
  2. `features/tracker/TrackerTimeline.tsx`: props `{ project, itemsByPhase, windowStart, days }`. Day header (weekday + day number, `role="row"` not needed: a simple grid with `aria-hidden` header and an sr-only range caption "9 Dec – 22 Dec"). Each group is a `<section aria-label="<phase name>">` with its name and `TrackerProgressChip` (rollup percent, existing component). Rows: title, assignee, and a bar (CSS grid columns) labelled `aria-label="<key> <title>: <start> to <end>, <percent>% done"` with the percent text inside; a row outside the window shows "Outside this window" instead of a bar. Unscheduled items under a "Unscheduled" sub-list per group.
  3. Export `TrackerTimeline` (and `mondayOf`, `addDays` for the page in C2) from `features/tracker/index.ts`.
  Not in this chunk: page switch, zoom, prev/next/today, today line (C2).
  
  ## Tests first
  - `trackerTimelineModel.test.ts`: mondayOf (Sunday -> previous Monday, Monday stays), addDays across month end; itemDates fallbacks (start only, end only, dueDate only, both null, start after end); itemPercent (completed 100, checklist 2/3 -> 67, none 0, completed beats checklist); placeBar inside, clipped both sides, wholly before/after -> null; buildTimeline group order (phase position, then No phase, empty No phase omitted), assignee fallback, unscheduled split, rollup passthrough.
  - `TrackerTimeline.test.tsx`: renders phase sections in order with their progress chip text; a bar's aria-label and percent; Unassigned; Unscheduled list; "Outside this window".
  
  ## Defaults (PR)
  - dueDate is used when start/end are missing; percent rule as in T2; phase header uses rollup (completed / non-canceled).
- 2026-12-09 C1 DONE ee84ed1. verify.sh all EXIT 0 (server 1623, client 1623)

- 2026-12-09 C2 plan reviewed (APPROVED B+, no CRITICAL; applied W1 today text as sibling, W2 today prop in tests, W3 gridRow 1 for bar/line, W4 setSystemTime local noon; shared segmented control). Plan verbatim:
  # T-C2: page switch, zoom, navigation, today line (issue #237 item 3; completes T1, T3)
  
  ## Scope
  1. `pages/TrackerProjectPage.tsx`: read `view` from `useSearchParams`; `view=timeline` shows the timeline, anything else the existing list. A "View" button group (`role="group" aria-label="View"`, buttons List / Timeline with `aria-pressed`) sits under the project header; clicking sets or deletes `view` in the query string (keeps other params). The create modal, dialogs and header stay in both views.
  2. `features/tracker/TrackerTimelinePanel.tsx` (new, keeps the page under 300 lines): owns zoom (14 default, or 28) and a week offset; window start = `addDays(mondayOf(todayISODate()), offset * days)`. Toolbar: zoom group (`aria-label="Zoom"`, "2 weeks" / "4 weeks", aria-pressed), "Previous", "Today", "Next" buttons (shift by the window length; Today resets offset). Changing zoom keeps the current start Monday? Default: zoom change resets to the current week (simple, predictable). Renders `TrackerTimeline` with `today`.
  3. `TrackerTimeline` gets `today: string`: header marks today's column (visual highlight) and each row's day grid draws a 1px today line (`data-testid="timeline-today"`, aria-hidden) in that column when today is inside the window; the window caption gets an sr-only ", today is Dec 9" when inside.
  4. Export `TrackerTimelinePanel` from the tracker index; the page imports from the barrel.
  State is not persisted beyond the query string (`view` only), default.
  
  ## Tests first (TrackerProjectPage.test, MemoryRouter with initialEntries where needed; fake Date 2026-12-09)
  - default list view; clicking Timeline shows phase sections from the timeline (bar labels) and List brings the list back; `?view=timeline` initial entry opens the timeline directly.
  - window starts Monday Dec 7 ("Dec 7 to Dec 20"); Next -> "Dec 21 to Jan 3"; Previous twice -> "Nov 23 to Dec 6"; Today -> back; "4 weeks" -> "Dec 7 to Jan 3".
  - today line rendered when in window and not after Next.
  - TrackerTimeline.test: today line count equals rows when today is in window, zero when outside.
- 2026-12-09 C2 DONE b59372b. verify.sh all EXIT 0 (server 1623, client 1626)

## Amendments

- none
