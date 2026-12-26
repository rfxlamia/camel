# Planning V3: one task list, Epic filters and an Epic drawer

**Date:** 2026-12-27
**Status:** approved, trimmed on 2026-12-27; built with `hotfix-in-loop`
**Issue:** [#602](https://github.com/rfxlamia/camel/issues/602)
**Follows:** [project planning ADR](../../adr/2026-12-project-planning.md), [creative brief](../../rule/creative-brief.md)

## Summary

Planning becomes one full-width task list grouped by sprint, then Backlog. Epics stop being page sections. They become a filter in the toolbar, a cell on each task and a temporary drawer for details. The page takes the same space with 2 or 100 Epics.

## Context

- `TrackerPlanningPanel` stacks sprints, No sprint, expanded Epic sections and ended sprints, so a task can show twice.
- Epic filtering exists only in Board, List and Timeline, for one Epic at a time, in the `epic` URL parameter (`useProjectEpicFilter`).
- Epics have a title, description, state and version. They have no colour, owner, target date or pin.
- Sprint capacity is calculated per member for the running sprint only (`sprintReport`, `sprintCapacity`).
- `planningItems` puts only tasks with `sprintId = null` into No sprint. With sprints off, planned sprints are hidden but keep their tasks, so those tasks would vanish from a list built on it.
- `moveTaskInSprint` works on the full group, so hidden tasks keep their place. "Up" and "down" also count hidden tasks, which would look like nothing happened under a filter.

## Scope

### In scope

- The unified Planning list, toolbar, Epic picker, Epic assignment cell, Filter, inline Add a task, Epic drawer and Manage epics list.
- Capacity for planned sprints as well as the running one.
- Desktop and narrow layouts.

### Out of scope

- Epic pins. Dropped by the product owner on 2026-12-27: search and Recent answer the same need.
- Several Epics at once in Board, List and Timeline, and a new Epic icon outside Planning.
- Epic owner and target date. The mockup shows them, but the data does not exist and the issue calls them illustrative.
- An Epic colour that people choose.
- New scheduling or ownership models, project-level capacity, and bulk edits.
- Changes to sprint history, trends, burndown or progress rules.

### Decisions made by the product owner (2026-12-27)

1. No pins. This replaced an earlier choice of private pins on the server.
2. Capacity is also calculated for planned sprints.
3. Filter covers status and assignee.

## Architecture constraints

- May touch: `client/src/features/tracker`, `client/src/pages/TrackerProjectPage.tsx`, `server/src/modules/tracker`. No schema change.
- Must not touch: card positions on the Board, sprint lifecycle rules, Epic completion rules.
- Task edits go through `client/src/shared/workItemMutations.ts`. Card writes keep `version` checks and `recordActivity()`.
- New TypeScript files stay at or under 300 lines. Each pull request stays within 20 files.

## Stories and scenarios

### Story 1: one list

> As a planner, I want each task once, in its sprint or in Backlog, so that I can schedule without comparing two lists.

Rules:

- **R1.1** With sprints on, groups are the running and planned sprints in their current order, then Backlog. Backlog holds open tasks without a sprint.
- **R1.2** With sprints off, there is one group, "Open tasks", with every open task of the project, including those kept in hidden planned sprints. It uses the List order (phase, then position), because places from different sprints cannot be compared. It has no reordering, because the server refuses sprint moves then (`sprints_off`).
- **R1.3** Every group uses the same columns: status, key, title, Epic, estimate, assignee. Estimate shows only while time estimates are on.
- **R1.4** Planned hours and completion are separate figures. Planned hours are the estimates of the open parts of this sprint's tasks: an open task's assignees, or its open subtasks. Available hours are the availability of the people with those same parts, each person once, from today or the sprint's start, whichever is later, to its end. Work outside the sprint is not counted, and the bar's description says so: "12 of 24 available hours. Other work is not counted." Completion is text, such as "1 of 3 done".
- **R1.5** The bar shows only when time estimates are on, the sprint has both dates, at least one working day is left, open estimates are above 0 h, somebody has a part in the open work, and all of those people have capacity set. If their available time is 0 h, the header says "12 h planned, no time available" without a bar. Exactly full is not over. In every other case only the hours show. If the capacity request fails, the header shows the group total Planning shows today (`describeTotal`).
- **R1.6** Group counts, hours, capacity and the End sprint dialog always use the whole group. Under a filter the count reads "2 of 5 tasks". A group that a filter leaves empty keeps its heading, actions and Add a task, and says "No matching tasks".
- **R1.7** Start sprint and End sprint stay visible to project managers. Edit, Ask for estimates and Delete move to the overflow menu.
- **R1.8** Running sprint figures sit behind a "Sprint progress" disclosure, closed by default. Their rules do not change: they still count each person's other work. Ended sprints and trends stay below the list, and the estimate requests banner (`EstimatesAsked`) stays above it.
- **R1.9** Capacity loads again when tasks, estimates, assignees or sprints change. While it loads after a change, the old bar is not shown as current. A change to somebody's availability shows on the next load of the page's data.
- **R1.10** If sprints cannot load, Planning shows the error with Try again instead of a Backlog that looks complete.

```gherkin
Scenario: a task shows once
  Given task RW-10 in sprint "Franchise Interview" with Epic "Prep Opening"
  When a member opens Planning
  Then RW-10 appears in one row, under "Franchise Interview", with "Prep Opening" in its Epic cell

Scenario: sprints are off
  Given sprints are off and open task RW-12 is still in a hidden planned sprint
  When a member opens Planning
  Then RW-12 appears under "Open tasks"
  And no row offers reordering or a move to a sprint

Scenario: capacity of a planned sprint
  Given a planned sprint with dates, 12 h of open estimates, and assignees with 24 h available in those dates
  When a member opens Planning
  Then its header shows a half-filled bar and "12 / 24 h"

Scenario: over capacity
  Given 30 h of open estimates and 24 h available
  Then the header shows a full bar in the warning colour and "30 / 24 h, 6 h over"

Scenario: a planned sprint whose dates have passed
  Given a planned sprint that ended last week by its dates, with 12 h of open estimates
  Then the header shows "12 h planned" without a bar

Scenario: capacity is not configured for everyone
  Given one of two assignees has no weekly hours
  Then the header shows "12 h planned" without a bar

Scenario: capacity cannot load
  Given the capacity request fails
  Then the header shows the planned hours without a bar, and the list stays usable

Scenario: an unestimated task
  Given a sprint with 12 h estimated and one open task without an estimate
  Then the header adds "1 without an estimate"
```

### Story 2: filter by Epic

> As a planner, I want to find one Epic among dozens and see its tasks across sprints.

Rules:

- **R2.1** The picker lists, in order: All epics, No epic, Recent, All others. An Epic shows in the first section it belongs to only. Done and Canceled Epics come last in All others, with their state as text.
- **R2.2** Search matches title or key, ignoring case. While searching, sections give way to one result list.
- **R2.3** Choices add up: a task matches when it has any chosen Epic, or none if No epic is chosen. All epics clears the choice.
- **R2.4** The trigger reads "All epics", the Epic's title, "No epic", or "3 epics". A separate clear button appears when something is chosen.
- **R2.5** The choice lives in the `epic` URL parameter as a comma-separated list, so old single-value links still work. Board, List and Timeline keep their single choice. With several values in the URL they show all tasks, and their select says "All tasks". The choice is back on returning to Planning. A new task started from a view takes an Epic from the filter only under R7.2. Add task on an Epic (R5.2) always chooses that Epic.
- **R2.6** Unknown or malformed ids are ignored once Epics are loaded. If none are left, nothing is filtered.
- **R2.7** Recent holds the last 5 Epics this person chose or opened in this project, in local storage. If storage fails, Recent is left out.
- **R2.9** Each Epic in the picker and in Manage epics has its own overflow button beside its checkbox or name. It is a separate Tab stop, so no control sits inside another. Arrow keys move between Epics.
- **R2.8** Under a filter, Move up and Move down go past the nearest visible task. Hidden tasks keep their relative order. Dropping on a group puts the task after all of its tasks, hidden ones too.

```gherkin
Scenario: two Epics
  Given RW-10 in "Prep Opening", RW-11 in "Legalitas" and RW-12 in "Operasional"
  When the member chooses "Prep Opening" and "Legalitas"
  Then RW-10 and RW-11 show, RW-12 does not, and the trigger reads "2 epics"

Scenario: search finds nothing
  Given 42 Epics
  When the member searches "zzz"
  Then the picker says "No epics match “zzz”." and offers New epic

Scenario: the project has no Epics
  When the member opens the picker
  Then it says "No epics yet. An epic gathers the tasks behind one outcome." and offers New epic

Scenario: no task matches
  Given a project with tasks and an Epic without tasks
  When the member chooses that Epic
  Then the list says "No tasks match these filters." with "Clear filters"
  And it does not show the empty-project message

Scenario: reorder under a filter
  Given Backlog order A, hidden B, C, and a filter that shows A and C
  When the member chooses Move up on C
  Then the stored order is C, A, B

Scenario: the filtered Epic is deleted by someone else
  Given the filter is "Legalitas" only
  When Legalitas goes to Trash
  Then the filter clears and all tasks show
```

### Story 3: status and assignee filter

- **R3.1** Filter opens a panel with status and assignee, both multi-select, plus Unassigned. Values in one field add up. The fields and the Epic filter narrow each other. An unknown value is ignored.
- **R3.2** The button shows how many values are chosen. The choice lives in the URL (`status`, `assignee`) and applies to Planning only.
- **R3.3** Statuses that no Planning row can have are still listed, because sprints keep completed tasks.

```gherkin
Scenario: combined filters
  Given the Epic filter "Marketing"
  When the member picks status "To do" and assignee "Unassigned"
  Then only unassigned "To do" tasks of Marketing show, and the button reads "Filter, 2 chosen" to a screen reader
```

### Story 4: change a task's Epic

- **R4.1** The Epic cell opens a single-choice searchable picker with "No epic". Done Epics are listed but cannot be chosen for an open task.
- **R4.2** Changing the Epic keeps the sprint and place. Moving between sprints keeps the Epic. Both run in the task's existing write queue, so one never conflicts with the other.
- **R4.3** When a person's own change takes a task out of the current filters, a toast says "RW-12 is hidden by your filters." Focus goes to the next row, or to the group heading. Focus moves the same way, without the toast, when somebody else's change removes the focused row.
- **R4.4** A refused or failed change restores the old value and says so.

```gherkin
Scenario: reassigning keeps the sprint
  Given RW-10 is second in "Franchise Interview" with Epic "Prep Opening"
  When the member sets its Epic to "Legalitas"
  Then RW-10 is still second in "Franchise Interview"

Scenario: the task leaves the filter
  Given the filter "Prep Opening"
  When the member sets RW-10 to "Legalitas"
  Then RW-10 leaves the list, the toast says it is hidden by the filters, and focus lands on the next row

Scenario: someone changed the task first
  When the save answers 409 version_conflict
  Then the cell shows the latest value and the member is told to try again
```

### Story 5: the Epic drawer

- **R5.1** An Epic's overflow menu button opens a drawer on the right, over the page, and leaves filters unchanged.
- **R5.2** The drawer has key, title, state, description, progress, tasks, Add task and Show in Planning, with Convert, Move to project and Delete in its menu. Add task opens the full form with this Epic chosen. A Done Epic has no Add task.
- **R5.3** State saves when chosen. Title and description save on blur or Cmd/Ctrl+Enter. Saves of one Epic run one at a time, each on the version the previous one returned, so a person never conflicts with themselves. The footer says "Saving…", "All changes saved", or the failure with Try again.
- **R5.4** A failed save keeps the draft. After a version conflict, autosave pauses and the footer says someone else changed the epic. Untouched fields take the latest values and touched ones keep the draft. Only Try again saves, on top of the version now shown. A later blur never overwrites the other person's text.
- **R5.5** An empty title is not saved: "Enter a title for this epic."
- **R5.6** Done is offered under the existing rules (`canOfferDone` and the server's refusal).
- **R5.7** Escape closes the topmost layer only. Every way out (Escape, Close, Back, the browser's Back, another Epic, Show in Planning, a task link, Convert, Move, Delete) first saves what is unsaved and waits for the answer. If that fails or the title is empty, it asks "Keep editing" or "Discard changes". After closing, focus returns to what opened the drawer and the scroll position is unchanged.
- **R5.11** When the person's own Move, Convert or Delete takes the Epic away, the drawer closes with that action's own message only.
- **R5.8** Progress uses the existing `rollup`: "3 of 8 tasks", canceled tasks left out, and "No tasks yet" when there are none. Six tasks show, then "Show 2 more".
- **R5.9** Show in Planning sets the Epic filter to this Epic, clears status and assignee, and closes the drawer.
- **R5.10** Manage epics opens the same drawer with a searchable list of all Epics, their state and progress. Choosing one opens its details, with a Back button.

```gherkin
Scenario: a save fails
  Given the drawer is open and the network is down
  When the member edits the title and leaves the field
  Then the new title stays in the field and the footer says "Couldn't save your changes." with Try again

Scenario: closing with a failed draft
  Given a title that failed to save, and the network is still down
  When the member presses Escape
  Then a dialog offers "Keep editing" and "Discard changes"

Scenario: title, then state
  Given the member edits the title and at once chooses "In progress"
  Then both are saved, one after the other, without a conflict

Scenario: somebody else edited the description
  Given my description save answers version_conflict
  When I leave the title field
  Then nothing is sent until I choose Try again

Scenario: the Epic is gone
  Given the drawer shows "Legalitas"
  When someone else deletes, converts or moves it
  Then the drawer closes and a toast says "That epic is no longer in this project."

Scenario: focus returns
  Given the drawer was opened from the Epic picker
  When it closes
  Then the picker is closed and focus is on the All epics button
```

### Story 7: add tasks inline

- **R7.1** Add a task at the end of each group opens a title field in place. Enter saves, clears the field and keeps focus. Escape leaves the field and returns focus to the button. Text typed so far comes back when it opens again.
- **R7.2** The new task gets the group's sprint. It gets an Epic only when the filter holds exactly one value, that value is an Epic, and the Epic is not Done. "No epic" plus one Epic counts as two values.
- **R7.3** When several Epics are chosen, or the one chosen is Done, a hint under the field says the task will have no Epic.
- **R7.4** An empty title does nothing. A repeated Enter while saving never sends the same title twice. A refused title returns with its reason in a "Not added" line above the field, with Edit and Dismiss, so it never replaces the next title being typed. Each title that was not added has its own line. A new one never replaces another.
- **R7.5** Open full form carries the title, sprint and Epic into the existing create form.
- **R7.6** A new task that the filters hide triggers the toast from R4.3.
- **R7.7** When the answer is lost, the task may exist. The tasks load again in the background. If that fails, the page, the field and the line stay. The "Not added" line says "We couldn't confirm “Survei lokasi” was added. Check the list before adding it again."
- **R7.8** When the group goes away while a title is open or being saved, the title moves to Backlog's field, or to a "Not added" line of its own there if that field is in use.

```gherkin
Scenario: several Epics are chosen
  Given the filter "Prep Opening" and "Marketing"
  When the member adds "Survei lokasi" to Backlog
  Then the task has no Epic, and the toast says it is hidden by the filters

Scenario: the sprint ended meanwhile
  When the server answers sprint_ended
  Then the sprints load again, the ended group goes away, and Backlog's "Not added" line holds the title and the reason
```

### Story 8: narrow screens and input

- **R8.1** Under 768 px, the picker, Filter and drawer are sheets. A row shows status, title and Epic. Key, estimate and assignee go on a second line.
- **R8.2** Every action works by keyboard and touch. Move up, Move down and Move to stay in each row's menu. Targets are at least 44 px on coarse pointers.
- **R8.3** Colour never carries meaning alone. Motion stops under `prefers-reduced-motion`.

## Design

### Direction

The mockups set the layout. The creative brief sets colour, type, radius and copy, and wins where they differ.

| Element | Treatment |
|---|---|
| Group | White surface, `line` border, `rounded-lg`. Header on `primary-100`, the only tinted area |
| Group name | `text-md`, weight 700, with a chevron that collapses the group for this visit |
| Main action | Start sprint uses the ink button on the first planned sprint, only while none runs. New sprint is secondary |
| Epic mark | Lucide `Layers` in the `-700` ink of `getTrackerPalette(epic.id)`, always beside the title. Used in Planning only |
| Column labels | `text-xs`, weight 600, sentence case. Shown once per group |
| Capacity bar | `primary-600` on `primary-200`, 6 px. Over capacity uses `warning-500` and words |
| Picker | 400 px popover, `shadow-lg`, search focused on open, footer with New epic and Manage epics |
| Drawer | 480 px, full height, `shadow-lg`, 200 ms slide. It is modal, and the list stays visible behind a light backdrop |

```
[Board|List|Timeline|Planning|…]      [All epics v] [Filter] [+ New sprint]
+-------------------------------------------------------------------------+
| v Franchise Interview  Planned  1 of 3 done  ===---- 12 / 24 h [Start] …|
|   26 Dec – 2 Jan   Evaluasi kelayakan bisnis franchise.                 |
|   Status  Key    Task                       Epic           Est  Assignee|
|    (v)    RW-10  Wawancara pemilik          Prep Opening    4 h   (o)  …|
|   + Add a task                                                          |
+-------------------------------------------------------------------------+
| v Backlog  5                                                            |
```

The heading "Backlog" replaces "No sprint" for this group, in its move menu and announcements, and in the sprint dialogs that send tasks there. The amendment goes into the planning ADR, because it reverses its wording of 2026-12-24. The sprint filter in other views keeps "No sprint", because it also finds closed tasks. The Board has a Backlog column too, so the group's empty text explains itself: "Open tasks that are in no sprint show up here."

### Options

| Option | Result |
|---|---|
| **A. Rework the current components in slices** (chosen) | Keeps the tested drag, focus, move queue and sprint dialogs. Satisfies every story. Each slice ships by itself |
| B. Build a second Planning panel behind a flag | Safe to switch, but duplicates drag, focus and dialogs, and both copies need every fix until the switch |
| C. Add a table or combobox library | Gives columns and listbox behaviour, but not group drag, cross-group focus or live removal. Nothing else in the client uses one |

No new dependencies. Drag uses the installed `@dnd-kit`, the drawer the native `<dialog>` as `ModalDialog` does, and the menu the existing `TrackerPlanningMenu`.

### Server contract

| Call | Answer |
|---|---|
| `GET /workspaces/:w/tracker/projects/:p/sprint-capacity` | `{ sprints: [{ sprintId, plannedMinutes, availableMinutes, workingDays }] }` for open sprints with both dates. `availableMinutes` is null when a person has no capacity set or nobody has a part |

The capacity route reuses `loadCapacityInputs` and `capacityFor`, and loads the inputs once for all sprints. It returns no per-person figures.

### Delivery

Four pull requests, each leaving Planning usable. Only the last closes #602. The chunks are in the [ledger](../../hotfix-loop/2026-12-27-issue-602-planning-v3.md).

1. **Epic drawer:** details, saving, tasks and actions, opened from today's Epic sections.
2. **One list:** Epic picker, multi-value filter, Manage epics and the unified list. Epic sections are removed.
3. **Filter and capacity:** status and assignee filter, reordering under a filter and the capacity bar.
4. **Working in the list:** Epic cell, inline add, narrow layout and the end-to-end check with 0, 1 and 100 Epics.

### Rollback

Revert the pull requests from last to first. There is no stored data to undo.

## Validation evidence

| Claim | Evidence | Result |
|---|---|---|
| Hidden tasks keep their order | `useTaskPlanning.ts` places against the full `planningItems` group. "Up" and "down" need to name the nearest visible row through `{ over }` | PASS |
| Sprint moves are refused with sprints off | `tracker-task-sprint-write.ts:132` | PASS |
| Planned sprint capacity needs a new read | `tracker-sprint-report.ts:46` answers only for a running sprint | PASS |
| Creation accepts Epic and sprint together | `taskCreateContracts.ts`, `resolveCreateSprint` | PASS |
| A Done Epic refuses open tasks | `cards_done_epic` in `schema.sql` | PASS |
| Epic saves are versioned | `tracker-epic-store.ts`, `updateInTransaction` | PASS |
| Other views ignore a list in `epic` | `parseIdFilter` answers null for "12,15" | PASS |
| 100 Epics need no virtual list | Not measured | UNVERIFIED. The fourth pull request checks it. If it is slow, only the picker's list changes |

## Assumptions

| Assumption | If wrong |
|---|---|
| Manage epics means a list of all Epics in the drawer. The issue names the link but not its target | The link changes in the second pull request |
| Status and assignee filters apply to Planning only | The parameters move into the shared filter |
| Collapsed groups are not remembered | A later change adds local storage |

## Independent review

- **Round 1 (2026-12-27):** six blocking gaps. All were closed with the reviewer's default. The meaning of the capacity figure follows the product owner's choice.
- **Round 2 (2026-12-27), changes only:** three wording gaps and slice size. The proposed wordings were adopted. No product decision was left open.
