# ADR: Project planning capabilities

**Date:** 2026-12-22
**Status:** Proposed
**Issues:** [#404](https://github.com/rfxlamia/camel/issues/404) · [#238](https://github.com/rfxlamia/camel/issues/238)

## Decision

Teams in one workspace can plan differently. Each project administrator configures sprint planning and story point estimation independently for that project. The four modes describe combinations of capabilities. Storing a single mode would couple unrelated choices and make switching methods a data conversion.

| Mode | How teams plan | Sprint planning | Story points |
| --- | --- | --- | --- |
| Kanban | Pull work through columns under WIP limits and track flow. | Off | Optional |
| Scrum | Plan from a project backlog, start and complete timeboxes, and review progress. | On | Optional |
| Waterfall | Schedule ordered phases and milestones and track progress against dates. | Off | Optional |
| Hybrid | Keep the phase schedule and milestones while delivering selected work in sprints. | On | Optional |

Continuous flow and existing scheduling tools remain available in every combination. A team can estimate without sprints or run sprints using item counts alone. Existing projects and projects without explicit settings start with both options off. Work outside a project continues as before.

## Ownership and identity

The [current schema](../../../server/src/db/schema.sql) and [single-table ADR](./2026-12-work-items-single-table.md) establish the following relationships.

- A workspace owns projects (`tracker_projects`) and work items (`cards`). A card can belong to one project or none. Its ID and workspace key identify the same work across all views.
- A project owns ordered phases (`tracker_phases`). A card can reference at most one phase, which must belong to its project. The two nullable foreign keys alone do not enforce that pairing.
- A project owns milestones (`tracker_milestones`) in its workspace. A milestone marks a date or span on the project timeline. It has no direct phase or card membership.

Sprint planning adds a separate relationship. Each sprint belongs to one project. Only items in that project and workspace can join it. An item has at most one current sprint assignment, independent of its phase. Completed sprint history can reference the same item across several sprints.

The project backlog consists of project items without a current sprint assignment. Assigning or returning an item changes its planning relationship only. It never moves the card to a Board Backlog column or changes `column_id`. On completion, retain the sprint record and let the team return unfinished work to the backlog or assign it to a future sprint.

## Changing settings

Persist both choices on the selected project across reloads. A settings change leaves other projects untouched and never creates, copies, deletes or rekeys cards. Preserve column placement, status, phase, dates and activity history. Creating, editing, moving and completing work never requires a sprint or estimate.

- **Sprints off.** Hide sprint controls and suspend sprint planning operations. Retain planned and active sprints, dates, assignments and completed history. Disabling does not complete an active sprint or trigger carry-over. New work remains unassigned. Re-enabling restores the retained plan with current card statuses, even if the scheduled end date has passed.
- **Estimates off.** Hide point editing and point totals. Keep each item's stored value. Re-enabling restores estimates and derives totals from them. Zero is an explicit estimate. An unset or cleared estimate is unknown and stays distinguishable from zero. Points measure relative size separately from hours.

## Verification and scope

For example, give a phased card in project A zero points and assign it to an active sprint. Leave a second card unestimated and project B on continuous flow. Disable sprints alone, then estimates, reload and complete the first card through the board. Enable sprints alone, then estimates. Verify the same IDs and keys, unchanged phase and sprint membership, updated completion status, intact history, distinct zero and unset estimates, and unchanged settings in B.

This decision precedes implementation. Project settings (#407), sprint lifecycle (#409) and estimates (#410) each need their own specification. This ADR introduces no schema or runtime change.
