# Sprint trends and burndown

**Date:** 2026-12-25
**Status:** early-end rule decided by the product owner; other details resolved from the ADR and code
**Issue:** [#413](https://github.com/rfxlamia/camel/issues/413), parent [#238](https://github.com/rfxlamia/camel/issues/238)
**ADR:** [Project planning in Camel](../../adr/2026-12-project-planning.md), "Sprint planning and history" and "Estimates, capacity and reporting"

## Summary

A project's Planning shows what its past sprints finished, and a daily burndown
of the running sprint and of each ended one. Everything is calculated from the
sprint log of #409 and #410. Cards are never read.

## Decision by the product owner (2026-12-25)

A sprint ended before its planned end date is shown with a mark and left out of
the averages.

## Rules

### Ended early

The calendar day on which the sprint ended, in the time zone recorded for that
sprint, is before its planned end date. Ending on the end date is not early. The
planned dates are the ones the sprint had when it ended.

### Days and the time zone

- A day is a calendar day in the workspace's time zone (UTC when unset).
- Ending a sprint records that time zone on the sprint, so a later change of the
  setting cannot move its history. A running sprint uses the current zone. A
  sprint that ended before this was recorded is read in UTC, which no setting can
  change, and its burndown says so. Nothing is filled in.
- The burndown starts with the scope at the start, then has one row per day from
  the day the sprint actually started to the day it ended, or today while it
  runs. A sprint ended early therefore stops at its actual end, and an overdue
  one continues past its planned end.
- A day's figures are those at its end. Today's are those of now.

### What counts

A Task in the sprint is open, completed or canceled. The unit is Tasks, or
estimated time. Each change of a Task moves these figures:

| From | To | Figures |
| --- | --- | --- |
| Not in the sprint | Open | Added |
| Open | Not in the sprint | Removed |
| Open | Completed | Completed |
| Open | Canceled | Canceled |
| Completed or canceled | Open | Reopened |
| Completed | Canceled | Reopened and canceled |
| Canceled | Completed | Reopened and completed |
| Completed | Not in the sprint | Reopened and removed: it no longer counts as this sprint's result. This holds whether it was taken out, moved to another project or deleted |
| Canceled | Not in the sprint | Nothing: it was not remaining |

**Re-estimated** is a change of the estimate of an open Task, up or down.
**Remaining** is the open Tasks in the sprint, or the known estimated time on
them. Each day, remaining equals the day before plus added, plus reopened, plus
re-estimated, minus completed, minus removed, minus canceled.

Replaying the log:

- The rows of the original scope make the start figure, whatever their time.
- The rows written when a sprint ends (`closed`, `moved_on`) add no day and move
  no figure, because they are written after the recorded end. The last day is the
  day the sprint ended. Where such a row disagrees with the replay, the history's
  outcome (#409) holds: the replay applies the difference as a change from the
  table above on that last day, so that day still adds up.
- Carry-over at the end is not a removal: the last day keeps what was still open.
- An estimate saved after a Task's closing row is ignored, as in the history.
- An estimate is written when the change that made it is saved. A save that both
  completes and re-estimates a Task counts the completion with the old estimate.

In time, a Task counts with its known minutes at that moment, and the number of
open Tasks that were not fully estimated is shown beside the figure. Unknown is
never read as zero work.

### Time or Task counts

- A running sprint shows time when the project has time estimates on and at
  least one estimate is recorded; otherwise Task counts.
- An ended sprint shows time when its history does (E6.3 of #410): estimates
  were on while it ran and a time was known. Turning estimates off later does not
  change it. Otherwise it shows Task counts and says no estimates were recorded.
- A sprint that started before estimates were recorded (#410) counts its Tasks as
  not estimated until a change records one. Nothing is filled in afterwards.

### Trends

- One entry per ended sprint of the project, oldest first: the number of Tasks
  with the outcome "completed" in its history, and, with time estimates on, the
  known time of those Tasks and how many were not fully estimated. That time is
  each Task's last estimate in the sprint, as in its history, so it can differ
  from the burndown, which counts the estimate at the moment of completion.
- A carried-over Task has the outcome "moved on" where it was not finished, so it
  counts only in the sprint that finished it. A Task reopened after its sprint
  ended and finished again in a later one was finished in both.
- Averages are over all ended sprints that were not ended early, rounded to one
  decimal for Tasks and to whole minutes for time. The time average is over those
  of them that recorded estimates. Without any such sprint there is no average.
  Like every total, it is the known time, with the number of completed Tasks not
  fully estimated shown beside it.
- Time estimates off now hides time from the trends, and turning them on again
  shows the same values. The burndown of an ended sprint keeps what it recorded.

### Stability

The log is only appended to while a sprint runs, holds titles and estimates of
its own, and has no foreign key to cards. Later edits, transfers, reopening,
deletion and settings changes therefore cannot change an ended sprint.

## Where

On Planning: the trends in "Ended sprints", and a "Burndown" disclosure in the
running sprint and in each ended sprint. The project Reports page (#563) is out of
scope. Charts use `recharts`, already installed. Every chart has a table with the
same figures, and series differ by shape and pattern, not only by colour.

## Scope

**Out of scope:** story points and velocity, an ideal or forecast line, reports
across projects, export.

## Design

- `tracker-sprint-burndown.ts` is pure: it replays a sprint's log into days.
- The history of #409 and the trends share one function that turns a log into
  Task outcomes.
- `GET /tracker/sprints/:id/burndown` and
  `GET /tracker/projects/:projectId/sprint-trends`. Every member reads them.
- Schema, additive: `tracker_sprints.time_zone TEXT`, empty for existing rows. No
  row is backfilled.
