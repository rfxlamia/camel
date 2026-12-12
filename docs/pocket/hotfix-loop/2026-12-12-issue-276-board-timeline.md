# Hotfix Loop — #276: Replace the board Calendar view with a Gantt timeline

- Issue: https://github.com/rfxlamia/camel/issues/276
- Branch: feat/276-board-timeline
- Baseline SHA: 95cb05d965e9adac25b4a06476fbe599d07e5efa
- Education: implement-by-agent (guard skipped: no `## Pocket Education` heading in CLAUDE.md)
- Sync: off
- Pacing: batch through chunk C7 (authorized 2026-12-12)

## Context

User asked to run the loop on #268, but #268 (project timeline refinement) was already
delivered by PR #270. The request (replace the board Calendar view with the project
timeline Gantt) is new scope, so the user approved filing #276 for it.

Product decisions (user, 2026-12-12): group rows per board column; no milestone lane
on the board; keep an Unscheduled list below the timeline (click to open, no drag).

## Acceptance Criteria (frozen 2026-12-12)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | The view switcher shows Board · List · Timeline (no Calendar). Timeline shows a Gantt whose sidebar groups the board's dated cards per board column (column order, with a card count). Each card has a bar from its `startDate` to its `dueDate`; with only one date set, the bar covers one day. | FAILING | — |
| AC2 | The toolbar has a 2 weeks / 4 weeks zoom, Previous/Next moving by the window length, the visible range label, and a Today button returning to the current week. Today is highlighted in the header with a Today line. There is no milestone lane or Add milestone control. At 375px all controls stay reachable and the timeline scrolls horizontally inside its container, with no page-level horizontal scroll. | FAILING | — |
| AC3 | Clicking a card title in the sidebar or its bar opens the card detail at `/board/card/:id`. | FAILING | — |
| AC4 | Dragging a bar (move) or its edge (resize) saves `startDate`/`dueDate` with the card `version` through the board save path. A 409 shows the "Someone else updated this card first" toast and refreshes; a 400 shows the server message. Keyboard users can still edit both dates in card detail. | FAILING | — |
| AC5 | Cards with neither a start date nor a due date are listed in an "Unscheduled" section below the timeline. Each one is a button that opens the card detail (not draggable). | FAILING | — |
| AC6 | A stored board view preference of `"calendar"` opens Timeline; any other unknown value opens Board. | FAILING | — |
| AC7 (amended A1) | The month calendar code is removed (`CalendarView`, `CalendarDateCell`, `CalendarDayModal`, `CalendarConflictNotice`, `calendarDropTargets`, their tests, and the `map.mjs` allowlist entry); `calendarGrid.ts` (and its test) is renamed to `dueDateCalendarGrid.ts`, owned by `DueDateCalendar`. `DueDateCalendar` (#271) stays. The project timeline is unchanged (tracker timeline tests pass). `make check`, typecheck, lint and `npm run test` pass. | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | `git mv` Gantt primitives + date math to `client/src/shared/gantt/`; tracker imports follow | — | AC2, AC7 | DONE | 73b26412 |
| C2 | Extract window controls (zoom/nav/Today) + generic bar content to shared; tracker uses them | — | AC1, AC2 | DONE | ee9c3150 |
| C3 | Timeline tab + pref fallback + read-only Gantt per column + click to open | — | — | SPLIT | — |
| C3a | Board timeline model + read-only `BoardTimelineView` (unwired) + tests | — | AC1, AC3 | DONE | 98f3956f |
| C3b | Prefs guard (`calendar`→`timeline`), Timeline tab, surface wiring, existing test fixtures | AC1, AC3, AC6 | — | IN_PROGRESS | — |
| C4 | Board toolbar + Today + no milestones + 375px | AC2 | — | TODO | — |
| C5 | Unscheduled section (click to open) | AC5 | — | TODO | — |
| C6 | Drag move/resize → `saveCard` (+`startDate`), conflict/400 | AC4 | — | TODO | — |
| C7 | Remove calendar code + allowlist entry, full gate | AC7 | — | TODO | — |

## Log

- 2026-12-12 Setup: issue #276 filed (user approved), ACs frozen, branch created, sync off, batch through C7.
- 2026-12-12 Advisor note: tracker imports `../board` at runtime (`ProjectsPage.tsx`), so board must not import tracker runtime values; shared kernel placement avoids the cycle.

- 2026-12-12 C1 plan reviewed (APPROVED round 1, 3 WARNING applied): (1) `git mv` tracker/gantt/{GanttContext,GanttFeatureDrag,GanttFeatures,GanttSidebar,GanttTimeline}.tsx, index.ts, NOTICE.md → client/src/shared/gantt/. (2) New shared/gantt/ganttDates.ts holds generic UTC day math (addDays, dayDiff, mondayOf, weekdayLabel, isWeekend, weekSpans/WeekSpan), DateSpan, placeBar/BarPlacement, DragMode, dragDays, shiftSpan, moved verbatim; trackerTimelineModel.ts/timelineReschedule.ts import them (no re-export shim — WARNING 2), and all consumers + tests repoint to the shared path. (3) Moved gantt files import ./ganttDates and ../boardViewUtils; TrackerTimeline/TrackerRoadmapItem import ../../shared/gantt; NOTICE.md path text updated (WARNING 3). (4) Test: tracker client tests unchanged and green, typecheck, lint, check:feature-modules, test:feature-modules, grep features/ in shared/gantt empty.
- 2026-12-12 C1 deviation (in plan spirit): `MILESTONE_LABEL_DAYS` also moved to ganttDates.ts because GanttTimeline imports it. Biome `--write` reformatted 4 unrelated tracker files (pre-existing import-order debt); reverted, not in commit.
- 2026-12-12 C1 DONE 73b26412. Verify: `npm run test --workspace=client -- src/features/tracker` → Test Files 14 passed, Tests 177 passed; `npm run typecheck` clean; `npm run lint` → Checked 1379 files, no fixes; `npm run check:feature-modules` (after staging) → passed; `npm run test:feature-modules` → pass 156 fail 0; `grep -rn features/ client/src/shared/gantt` → empty. Full `npm run test` deferred to closing gate per user's standing preference (memory: hotfix-loop-focused-tests).
- 2026-12-12 AC7 conflict found: `DueDateCalendar.tsx` (#271, must stay) imports `buildMonthGrid` from `calendarGrid.ts`, which AC7 lists for removal. Amendment proposal raised to user; batch halted per loop rules.
- 2026-12-12 C2 plan reviewed (APPROVED round 1, 4 WARNING applied): (1) `git mv` tracker/TrackerSegmented.tsx → shared/SegmentedControl.tsx (export `SegmentedControl`, markup unchanged); TrackerProjectPage + TrackerTimelinePanel import it; tracker index drops the export. (2) `git mv` tracker/TrackerGanttBarContent.tsx → shared/gantt/GanttBarContent.tsx with generic props {start,end,percent,completed,assignee:{id,name}|null}; TrackerTimeline maps from `item.assignees[0]` (not `row.assignee`, which falls back to "Unassigned") — W2. The `.tracker-roadmap-bar/-fill/-done` rules move to shared/gantt/ganttBar.css imported by GanttBarContent (class names kept: TrackerTimeline.test pins `tracker-roadmap-bar`); milestone-popover rules stay in trackerRoadmap.css — W1. (3) New shared/gantt/GanttWindowControls.tsx: `useGanttWindow()` (days, offset, today, firstMonday, windowStart, windowEnd, setDays resetting offset, setOffset) + `GanttWindowControls({ controls })` with ZOOMS, zoom, Previous/range/Next (aria-live + sr-only today), Today button moved verbatim; it owns the coarse-pointer min-size classes on its own wrapper (W3); prop named `controls`, not `window` (W4). Panel keeps its outer toolbar div and renders controls + TrackerMilestoneForm. (4) shared/gantt/index.ts exports GanttBarContent, GanttWindowControls, useGanttWindow. (5) Test: existing tests unchanged as oracle — `npm run test --workspace=client -- src/features/tracker src/pages/TrackerProjectPage`, typecheck, biome check on touched files, check:feature-modules after staging, grep features/ in shared/gantt + SegmentedControl empty.
- 2026-12-12 C2 DONE ee9c3150. Verify: `npm run test --workspace=client -- src/features/tracker src/pages/TrackerProjectPage` → Test Files 15 passed, Tests 227 passed; `npm run typecheck` clean; biome check on touched files clean (pre-commit: 10 files, no fixes); `npm run check:feature-modules` → passed; grep features/ in shared/gantt + SegmentedControl → empty.
- 2026-12-12 C3 review round 1 BLOCKED: CRITICAL (1) missed `pages/BoardPage.test.tsx` and `pages/BoardPage.viewMode.test.tsx` `"calendar"` literals/CalendarView mocks; (2) prefs reader must be an `unknown`-based guard, not a cast. WARNING scope ~11 files → C3 SPLIT into C3a (model+view+tests, unwired) and C3b (prefs+switcher+wiring+fixture fixes, carries both CRITICAL fixes). Other WARNINGs applied: palette by column position index, labelId via useId+column id, checklist total 0 guard, sidebar "Roadmap"/"Milestones" text known until C4, no pan controls until C4.
- 2026-12-12 C3a plan reviewed (APPROVED round 1, 3 WARNING applied): (1) `boardTimelineModel.ts`: cardDates (start=startDate??dueDate, end=dueDate??startDate, swapped when reversed, null when neither), cardPercent (100 done, checklist done/total when total>0, else 0), buildBoardTimeline(columns, windowStart, days) → groups by column position {column, paletteIndex, rows{card,dates,percent,bar}, unscheduled}; empty columns kept with count 0 (W2). (2) Pure `BoardTimelineView.tsx` {columns, windowStart, days, today, onOpenCard} mirroring TrackerTimeline: sidebar group per column (title, dated count, getTrackerPalette(position index), labelId useId+column id), sidebar title button + first assignee avatar → onOpenCard; GanttFeatureItem bar (`card-<id>`, tracker-roadmap-bar + palette, label "<title>: <start> to <end>, <n>% done" + clipped suffixes, onOpen) with GanttBarContent; "Outside this view" row; GanttToday; milestoneRows={1} + empty lane div for alignment until C4 (W1); no markers; undated cards excluded (C5). (3) Tests first: model test + view test incl. sidebar/timeline row parity (W3). (4) Verify: targeted tests, typecheck, biome, check:feature-modules after staging.
- 2026-12-12 C3a DONE 98f3956f. Red first: both test files failed to resolve imports. Verify: `npm run test --workspace=client -- src/features/board/boardTimelineModel src/features/board/BoardTimelineView` → Test Files 2 passed, Tests 18 passed; typecheck clean; check:feature-modules (staged) passed; view 192 lines, model 72. Test adjusted to read bar position from the bar's positioned wrapper (primitive structure).
- 2026-12-12 C3b plan reviewed (APPROVED round 1, 4 WARNING applied): (1) shared/boardViewPrefs.ts: BoardViewMode board|list|timeline; readMap → Record<string, unknown>; exported normalizeBoardViewMode(unknown) (calendar→timeline, valid pass, else board); readBoardViewMode uses it. (2) ViewSwitcher third tab timeline/"Timeline"/ChartGantt (drop Calendar import); new BoardTimelinePanel (useGanttWindow + BoardTimelineView; controls in C4); BoardPageSurface renders it for timeline, drops CalendarView import/branch. (3) Tests: boardViewPrefs (raw-seeded legacy, unknown → board, timeline round-trip; all typed "calendar" writes → timeline), ViewSwitcher, BoardContext.viewMode (all calendar sites), pages/BoardPage.viewMode (drop CalendarView mocks; timeline test with a dated card asserting group + card button), pages/BoardPage it.each + union. (4) Verify: tests for src/features/board src/shared src/pages, typecheck, biome, guard, grep "calendar"/Calendar leftovers limited to normalizer, its test and C7 calendar files.

## Amendments

- A1 2026-12-12 AC7 amended. Original: "The month calendar code is removed (`CalendarView`, `CalendarDateCell`, `CalendarDayModal`, `CalendarConflictNotice`, `calendarDropTargets`, `calendarGrid`, their tests, and the `map.mjs` allowlist entry). `DueDateCalendar` (#271) stays. …" → new: `calendarGrid` renamed to `dueDateCalendarGrid.ts` owned by DueDateCalendar instead of removed — user chose "Rename jadi dueDateGrid" (2026-12-12). Batch re-authorized through C7 — user: "Ya, lanjut batch".
