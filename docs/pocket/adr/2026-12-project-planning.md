# ADR: Project planning in Camel

**Proposed · 2026-12-23** · [#404](https://github.com/rfxlamia/camel/issues/404) · [Planning roadmap #238](https://github.com/rfxlamia/camel/issues/238) · [Review](https://github.com/rfxlamia/camel/pull/463#issuecomment-7952538388)

**Amended · 2026-12-24** · Phases replace milestones. A project has one scheduling concept, the phase, and a target date is a one-day phase. Milestones already held a name and a date span, so the two overlapped and users had to learn both. The trade-off: a Task has one phase, so a target cannot collect Tasks from several phases. Use an Epic for that. See **Phases (#408)** below. The shipped milestone UI, API and table stay until #408 replaces them.

**Amended · 2026-12-24** · Sprints are simpler. One "End sprint" replaces Complete and Cancel. Members change a running sprint without a confirmation, and its managers are notified instead. Turning sprint planning off hides planned sprints and keeps their Tasks. The UI says "No sprint" instead of Planning Backlog. See the [sprint specification](../spec/2026-12-24-sprint-lifecycle/sprint-lifecycle.md).

**Amended · 2026-12-27** · Planning calls the open Tasks without a sprint "Backlog" again, in the group's name, its move menu and the sprint dialogs. This reverses the wording of 2026-12-24. The sprint filter of the other views and a Task's Sprint field keep "No sprint", because they also cover closed Tasks. The trade-off: the Board has a Backlog column too, so the group's empty text explains what belongs there. See the [Planning V3 specification](../spec/2026-12-27-planning-v3/planning-v3.md).

## Decision and boundaries

Workspace Tasks supports daily work across projects, including work without a project. A project gives the same items a shared planning context. A support team can pull work continuously while a delivery team in the same workspace plans sprints. Neither needs to change how the other team works.

This document defines target behavior for subsequent specifications. The [schema](../../../server/src/db/schema.sql) and [single-table ADR](./2026-12-work-items-single-table.md) describe the existing storage foundation. This decision changes no live data, schema, dependencies or UI.

## Identity, ownership and access

- Keep one row in `cards` per Epic, Task or Subtask. All three draw from the same workspace sequence (`workspaces.tracker_key_counter`, protected by `uq_cards_workspace_key`). For example, Epic CAM-40, Task CAM-41 and Subtask CAM-42 may be followed by Task CAM-43 in another project. Never restart numbering by type or project, recycle a deleted key, or allocate a new ID or key on conversion, reassignment, restore or transfer within the workspace.
- A workspace owns projects and work items. A Task belongs to zero or one project. A project owns its Epics, ordered phases and sprints. A Task can simultaneously have one Epic, one phase and one current sprint. These describe outcome, scheduled stage and delivery period independently. An Epic can span phases and sprints.
- Retain workspace visibility and existing workspace access restrictions. Defer private projects and custom roles. Workspace Owners and Admins manage all projects and appoint or remove multiple Project Managers (PMs) per project. An eligible creator becomes PM for a new project. Existing projects without a PM remain under Owner/Admin management.
- Owners, Admins and the project's PMs manage shared settings, workflow, phases, baselines, sprint lifecycle and estimation requests. Members with edit access manage Tasks, Subtasks and Epics and estimate their own contributions. PMs can edit all project estimates. Only Owners/Admins delete projects or configure base workspace capacity. Members can update their availability. Enforce permissions on the server for every affected item.
- Validate workspace and project compatibility for every parent, phase, sprint and dependency on every write, including bulk edits, conversions, restore and imports. Reject cycles, conflicting versions and invalid references. Apply multi-item changes atomically, including history. Keep optimistic locking, shared mutation routing and activity recording from the existing architecture. A stale preview requires a fresh review.

## Create a project and find work

Create immediately from a name. Offer a skippable question about how the team works, recommend a preset, then allow customization, acceptance or skipping. Use Driver.js for all future onboarding and product tours. Add it when onboarding ships. Keep settings editable through ordinary forms outside the tour.

| Team answer | Preset | Sprint planning | Suggested first steps |
| --- | --- | --- | --- |
| Work arrives continuously | Kanban | Off | Pull Tasks on the Board and review WIP limits |
| We plan in short cycles | Scrum | On | Order the backlog, plan a sprint and open its Board |
| We schedule phases | Waterfall | Off | Lay out phases and dependencies on the Timeline |
| We combine phases and cycles | Hybrid | On | Schedule phases on the Timeline and plan selected Tasks into sprints |

Presets initialize settings and guide discovery. Persist capabilities independently per project across reloads. Keep flow and scheduling tools available in every preset. Skipping leaves sprint planning and time estimates off. Time estimates start off for all presets. Hide inactive controls. Changing settings preserves identity, workflow status, dates, history and unrelated settings in every project.

**Entry view.** All new projects start at Tasks → Timeline. Admins and PMs may change the shared default. An explicit link wins, then the last available view remembered in local storage per user, workspace and project, then the shared default, then Timeline. A personal choice never changes team settings. Offer a first Task or phase on an empty Timeline.

| Entry | User actions |
| --- | --- |
| Workspace → Tasks | Switch between Board, List and Timeline across accessible work. Keep the existing Board workflow under the renamed Tasks entry. Filter by project or sprint. |
| Project → Overview | See description, owner, members, dates, activity and progress. Show relevant Epic, sprint and phase summaries with links to detail. |
| Project → Tasks | Switch between Board, List and Timeline within the project. Filter or group by Epic. Select a sprint to execute its work. Manage schedules on Timeline. |
| Project → Planning | Create and inspect Epics, create and prioritize backlog Tasks, plan and review sprints. Show Sprints when enabled and read-only History whenever records exist. |
| Project → Reports | Review flow, workload, delivery and schedule together. Show applicable trends and drill-downs using the same calculations as local summaries. |
| Workspace → Team | Manage Members, Workload and Availability across projects. |
| My Work | Open assigned Tasks and Subtasks with their parent context. |

## Board and workflow

Projects inherit the live workspace workflow until explicitly customized. Start customization from a copy of the columns and their roles. Preserve existing placement by mapping each original column to its copy. Later workspace edits affect inheriting projects only. Use the shared status categories for cross-workflow views, retaining each card's actual column name. If a move has ambiguous destinations, ask which valid column to use.

Every workflow requires at least one Backlog and one Done column, provisioned by default. Protect the last of each against deletion or role changes. To Do and In Progress are optional. For legacy gaps, warn and offer configuration without silently reclassifying cards. Respect the destination column's WIP and assignment rules.

New Tasks enter the first Backlog column in the effective workflow regardless of entry point. Use workspace Backlog for unprojected work. Reject creation if the destination is missing, stale or full. Existing placed cards appear immediately on the relevant Project Board in their existing order.

Show legacy items with `column_id IS NULL` in Unplaced only when present. Allow sprint assignment and execution through List, detail and My Work using the same identity and status. Only explicit Board placement assigns a column. Filtering, opening a view or planning a sprint never silently moves a card. Distinguish Epic type explicitly so an Epic without a column never appears as unplaced executable work.

## Hierarchy and lifecycle

Epic → Task → Subtask is the maximum depth. Epics group outcomes with or without sprints. A Task can stand alone or have one Epic. A Subtask has exactly one Task parent and follows its project, Epic and sprint. Keep independent identity, assignees, status, deadlines, comments, attachments and activity. Expand children in List and show progress on the parent card. Separate Subtask cards are opt-in on Board. Checklists remain lightweight steps. Use labels for classifications such as bugs.

- **Complete.** Block Task completion while a Subtask is open. Canceled children stop blocking and count separately. Incomplete checklist entries only warn. Offer manual completion when the last blocker clears. Epic states are Planned, In Progress, Done and Canceled. Derive progress from Tasks and require explicit completion after all Tasks are done or canceled. Empty or entirely canceled scope never implies success.
- **Reopen.** Before reopening or adding active work under completed ancestors, preview and confirm the entire chain. Reopen all affected parents together or change nothing. Never reopen a closed sprint.
- **Convert.** Support Epic ⇄ Task ⇄ Subtask. Preview parent changes, child promotion or demotion, placement, estimates and sprint scope. Require a valid destination parent where necessary. Reject excessive depth or invalid relationships. Keep comments, attachments, keys and history. Only Tasks receive direct sprint assignments.
- **Archive and delete.** Resolve active children before archiving a parent. For deletion offer keeping children (detach Tasks or promote Subtasks), moving them to a valid parent in the same project, or explicitly deleting the subtree. Show counts and require additional confirmation for cascading deletion. Restore only items deleted together. Keep soft-deleted items in Trash for 30 days before automatic purge. Preserve historical reporting facts independently of live rows.
- **Transfer within a workspace.** Preserve identity, comments, attachments and history. Reject partial transfers, invalid cross-project links and silent status changes. Move a Task and all its Subtasks together. Preview the affected items, destination placement and every incompatible Epic, phase, dependency or current sprint link that must be removed. Keep unplaced items unplaced. Require explicit confirmation before applying the move and link removals in one transaction. Cancellation or failure leaves all items and links unchanged. Record active scope changes and preserve closed results. An Epic must remain project-scoped. Resolve its children before moving it or move the valid hierarchy together.
- **Projects.** Prefer archive. For deletion offer retaining work or explicitly moving the project and its work to Trash. Preview affected items and resolve project-only relationships before retaining work. End any active sprint first. Preserve historical references and validate the full operation before committing. Every member may archive a project, bring it back or restore it from Trash. Only Owners and Admins delete one. An archived project keeps every stored row and its name, stays out of lists, reminders and current figures, and past figures keep its work. Its work is read only, enforced by the database, until somebody brings it back. A deleted project is one entry of Trash, whichever choice was made, and comes back with exactly what was deleted with it. After 30 days the purge empties its text; the row, dates, sprint names and sprint results stay.

## Sprint planning and history

The Board Backlog is a workflow column. The actionable Planning Backlog, shown as "Backlog", contains open, non-archived, non-deleted project Tasks without a current sprint, including in-progress work. Exclude completed and canceled items. A sprint backlog contains Tasks assigned to that sprint. Show active and planned sprint groups beside unscheduled work on the same planning page. Drag to prioritize or assign without changing Board order, status or column. Subtasks follow the Task and never add a second planning unit.

| Action | Contract |
| --- | --- |
| Plan | Allow unlimited planned sprints per project with name, goal and dates. Edit or remove planned sprints, returning their work to planning. Defer parallel, team-specific and cross-project sprints. |
| Start | Start manually with at most one active sprint per project. Record actual start separately from planned dates and capture original scope, keys and estimates. Remind at scheduled boundaries. An expired active sprint stays active and overdue. |
| Change scope | Any member may add or take out Tasks in a running sprint without a confirmation, except that taking out a completed Task asks first. Notify the project's managers, or Owners and Admins when it has none. Track actor, time and before/after scope and estimate changes. Distinguish canceled, removed and completed work. |
| End | Review results. Default unfinished Tasks to no sprint, with bulk and per-Task choices of an existing or new future sprint. Commit carry-over and closure together. Retain Board positions, estimates and statuses. Never auto-start the next sprint. A sprint ended early is recognized by its dates. |
| Disable | Require ending a running sprint first. Hide planned sprints and keep their Tasks, so turning it on again restores the plan. Keep read-only history. |

Record actual closure time and freeze outcomes at closure. Keep original commitment, dated scope and estimate changes, completions, cancellations, removals and carry-over destinations. A carried Task earns completion credit only when finished. Later edits, transfers, reopening, deletion or settings changes cannot rewrite past results. Burndown distinguishes completion from scope reduction and can show remaining Tasks or estimated hours on open Tasks.

## Estimates, capacity and reporting

**Time estimates are the only optional estimation method in v1.** Use hours and minutes. Keep zero distinct from unknown. Disabling hides editing and live totals but preserves values for re-enabling. Work and sprint planning never require estimates. Defer story points, Fibonacci scales and point velocity. This supersedes the original points scope in #238, #410 and #413.

- Use one time source per Task. Sum direct contributions by assignee or roll up Subtask estimates. Preview switching sources. Never count both. Equal division is explicit. Never infer contribution from availability. A missing contribution stays unknown.
- PMs can estimate directly or request estimates and availability from selected assignees via notifications. Allow optional deadlines, drafts, reminders and submission. PMs and assignees can revise estimates with history. Warn about missing responses without blocking sprint start.
- Configure weekly hours once per member per workspace. Apply availability exceptions such as leave. Zero availability differs from unconfigured capacity. Count work across projects and unprojected Tasks. Defer project-specific reservations.
- Spread estimated effort over working days between start and due dates. With one date, use that week. With neither, use the sprint window if present. Show unscheduled effort and unestimated work separately. Completed and canceled work consumes no future capacity. Show projected overload before assignment and allow an override. Estimates measure planned effort. Elapsed time cannot establish hours worked.
- Report completed Tasks divided by eligible Tasks for project, Epic, phase and sprint. Exclude canceled work, avoid counting parents and children twice and show an empty state for no eligible Tasks. Show estimated effort completed separately with missing-estimate coverage. Omit the percentage when the estimated total is zero. Preserve a separate original-commitment comparison for sprints.
- Keep throughput, WIP, aging, overdue, lead time, cycle time and time in status. Measure elapsed creation-to-completion and first-in-progress-to-completion separately. Preserve transition history for rework. A direct jump to Done has no observed start. Defer manual and Focus Room time logging.
- Calculate project health deterministically from applicable delivery and schedule indicators. Explain the evidence for On Track, At Risk or Off Track. Return Insufficient Data when evidence is inadequate. Keep project lifecycle and optional Manager Updates separate. No manual health override. Define thresholds in the reporting spec.

## Scheduling on Timeline

- **Dependencies (#406).** Support Finish to Start within one project. Drag a curved connector from the predecessor's end to the successor's start, separate from bar move and resize controls. Provide Blocks and Blocked by in Task details for keyboard and touch access. Support multiple links. Reject self-links and cycles. Flag unfinished blockers across execution views. Allow early starts after a recorded confirmation.
- **Rescheduling.** A link or date edit alone never shifts dependent dates. Preview only conflicting scheduled successors, preserving duration and working days. Skip completed and undated work. Apply the confirmed set atomically or retain dates with visible warnings. Keep sprint membership, phase dates and project deadlines fixed. Early completion does not pull successors forward.
- **Phases (#408).** Preserve ordered phases and their official dates. A phase covers a span or a single day, and one without Tasks is valid. Show a one-day phase as a marker on the Timeline. Forecast from scheduled Tasks and known conflicts. Flag out-of-range work and incomplete coverage. Without planned dates, display the Task span as provisional.
- **Phase completion (#408).** Offer completion when eligible work finishes, and require it to be explicit. Completing a phase with open Tasks shows a warning and needs a reason. Record the actual completion date separately from the planned dates and flag late completion. A phase is overdue once its end date has passed and it is not completed, even when all its Tasks are done. Allow reopening a completed phase.
- **Existing milestones (#408).** Convert each milestone to a phase with the same project, name and dates, placed after the existing phases. Running the migration again adds no duplicates. Keep the old table until the conversion is confirmed in production, then drop it in a separate change.
- **Baselines (#412).** Save multiple named, immutable Timeline snapshots manually. Compare current dates and scope against a selected snapshot, showing changed, added and removed work. Hide comparison by default. Defer an official active baseline and its use in health scoring.

## Acceptance walkthroughs

1. **Existing workspace.** Skip the optional Driver.js introduction. Owners/Admins can appoint PMs later. Confirm unchanged access, IDs, order and placements. An assigned legacy Task in Review appears there on both Boards. A columnless Task stays Unplaced when planned or edited. No project is required for everyday work.
2. **Kanban.** Create Support, choose continuous work and open Tasks → Timeline. Switch to Board, create a Task in inherited Backlog, assign it and finish through My Work. Verify one key across views, one completion in Reports and Board remembered on this device. No sprint or estimate prompt blocks work.
3. **Hybrid.** Create Release, choose phases plus cycles and enable time estimates. Put two Tasks of one Epic in different phases. Plan them into a sprint with one zero estimate and one unset. Start, re-estimate one, finish the first and attempt to disable sprints. Require closure. Carry the second to a planned sprint, then disable and verify its Board position is unchanged. Re-enable, verify it is still in that sprint and finish it, then complete its phase and confirm the actual date. Compare both historical sprint results after editing the Task. Verify Support is unchanged.
4. **Scrum.** Start from Planning, order Tasks, start one sprint and execute through the filtered Board. End it early. Check open work returns to planning and the record remains in History. **Waterfall.** Save the agreed schedule, extend a predecessor and decline rescheduling. Confirm the conflict remains visible and the saved schedule stays unchanged.

## Delivery sequence

Each downstream specification must link this ADR and identify the rules it implements. This decision records scope changes ahead of tracker reconciliation. No runtime implementation ships with #404.

| Work | Sequence and scope |
| --- | --- |
| #407 | Establish project-scoped settings, PM authority, compatibility and optional onboarding first. Track project workflows, workspace Tasks navigation and Driver.js adoption explicitly. |
| [Hierarchy #464](https://github.com/rfxlamia/camel/issues/464) | Specify shared Epic/Task/Subtask identity, lifecycle and conversions after #407 and before dependent planning and progress calculations. Track Trash and grouped restoration alongside this work. |
| #409 → #410 → #411 → #413 | Sprint lifecycle and historical facts, optional time estimates replacing points, sprint health and capacity, then completion trends and burndown. |
| #405 and #414 | Extend flow reporting and workspace Team capacity respectively. Coordinate #414 with #411 for availability and collaborative planning. |
| #406 → #408 → #412 | Timeline dependencies, phase progress and completion, then named baseline comparison. |
| #415 | Keep Copilot exploration separate. This decision grants no autonomous editing authority. |
