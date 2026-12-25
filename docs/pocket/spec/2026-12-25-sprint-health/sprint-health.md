# Sprint progress, capacity and health

**Date:** 2026-12-25
**Status:** thresholds approved by the product owner; other details resolved from the ADR and code
**Issue:** [#411](https://github.com/rfxlamia/camel/issues/411), parent [#238](https://github.com/rfxlamia/camel/issues/238)
**ADR:** [Project planning in Camel](../../adr/2026-12-project-planning.md), "Sprint planning and history" and "Estimates, capacity and reporting"

## Summary

The running sprint shows on Planning how far it is, what it committed to, what
the people in it can still take, and a health state that the server calculates
from those figures. It works without estimates.

## Decisions by the product owner (2026-12-25)

1. Gap is the percentage of the sprint's time that has passed minus the percentage of eligible Tasks completed, in points.
2. On Track: gap up to 10 points.
3. At Risk: gap over 10 and up to 25 points, or capacity is overloaded.
4. Off Track: gap over 25 points, or the sprint is overdue and still has open Tasks.
5. Insufficient Data: no eligible Tasks.
6. The worst matching state wins.

## Rules

### Which sprint

Only the running sprint of a live project with sprint planning on. Planned and
ended sprints have no report; ended ones keep their history (#409). Every member
reads it, on Planning, in the running sprint's section. Nothing writes it.

### Days

Calendar days of the planned dates, in the workspace's time zone (UTC when
unset). The actual start time is not used, and weekends count: the gap is about the
sprint's calendar, unlike capacity, which counts working days.

- **Total:** from the start date to the end date, both included.
- **Elapsed:** the days that are over: from the start date up to yesterday, at least 0 and at most the total. So the first day is 0%, the last day is not yet 100%, and every day after the end date is 100%.
- **Remaining:** from today, or the start date if that is later (a sprint may be started early), to the end date, both included. 0 when overdue.
- **Overdue:** today is after the end date. It is then shown with the number of days past.

### Progress

- **Eligible Tasks:** the live Tasks that are in the sprint now and are not canceled. Subtasks and Epics are never counted.
- **Completed:** status category `completed`, as in a sprint's history and a project's progress.
- **Percentages** of time and of Tasks are whole numbers, rounded down, and the gap is the difference of the two numbers that are shown.
- Without eligible Tasks there is no percentage; the sprint says so.

### Original commitment

The commitment is the Tasks the sprint log recorded at start (`in_scope`). It
stands beside the progress and never changes it:

- **committed:** those Tasks;
- **completed**, **canceled:** committed Tasks still in the sprint with that status;
- **removed:** committed Tasks no longer in it, for any reason;
- **added:** Tasks in the sprint now that were not committed.

A committed Task that was taken out and put back is not added and not removed.

### Estimated effort

Only with time estimates on, over the eligible Tasks, with each Task's estimate
from `card_estimate` (#410):

- the sum of the known minutes of completed Tasks, and of all eligible Tasks;
- the number of eligible Tasks that are not fully estimated;
- the percentage, rounded down, only when the total is above zero.

When nothing is known it says that nothing is estimated; a known total of zero
shows as "0m" without a percentage.

### Capacity

The calculation of #414 (`summarizeCapacity`), over the rest of the sprint: from
today, or the start date if that is later, to the end date.

- **Who:** the members with an estimate part, known or not, on an open Task or Subtask of the sprint.
- **Planned effort:** all their open work that falls in that period, in every project of the workspace and without one, as the ADR says. It is not only this sprint's.
- **Beside it:** unscheduled effort (no dates at all), overdue effort (open work whose dates are past) and how many of their items have no estimate, as on the Team page. So 0 h planned is never read as no work. Unscheduled and overdue effort do not count toward overload.
- **Not configured** ("Capacity not set") differs from **zero availability** ("Unavailable"). Unconfigured capacity is never overloaded. Someone marked away on every working day is unavailable even without weekly hours, and any planned effort overloads them.
- **Overloaded:** planned effort above capacity, as on the Team page. It warns; nothing is refused.
- When only a weekend is left, no working day remains: no effort shows as planned and nobody counts as overloaded, so the report says that no working days are left.
- An overdue sprint has no days left, so it shows no capacity and counts no overload.
- Capacity, planned effort and overload show also with estimates off: the hours a person has do not depend on estimates. This project's items then count as "without estimate", and known effort comes from other work only.

### Health

Evaluated in this order; the first state that matches is the worst one:

| State | When |
| --- | --- |
| Insufficient Data | no eligible Tasks |
| Off Track | gap over 25 points, or overdue with open Tasks |
| At Risk | gap over 10 points, or someone listed under capacity is overloaded |
| On Track | otherwise |

Open Tasks are eligible Tasks that are not completed. The evidence shown with the
state: the percentage of time passed, the percentage of Tasks completed, the gap,
the days remaining or overdue, the number of open Tasks, and who is overloaded.
There is no field or endpoint that sets health.

## Scope

**Out of scope:** story points, burndown and trends (#413), reports across
sprints, health of projects and phases.

## Design

- One pure module, `server/src/modules/tracker/tracker-sprint-progress.ts`, calculates days, progress, commitment, effort and health. #413 reuses it.
- `GET /tracker/sprints/:id/progress` returns the figures of a running sprint; 404 for any other sprint. Nothing is stored and the schema does not change.
- Capacity comes from the workload module's public entry; estimates from the kernel's `loadEstimatesForItems`.
- Planning loads the report again whenever its Tasks, the project or the sprint change.
