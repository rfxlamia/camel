# Hotfix Loop — #564: Archive projects, and restore deleted ones from Trash

- Issue: https://github.com/rfxlamia/camel/issues/564 (parent #238; builds on #557, #559, #472, #563)
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md), "Hierarchy and lifecycle", item "Projects"
- Branch: feat/564-archive-trash-projects
- Baseline SHA: e627ebcb
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off
- Pacing: batch through all chunks (standing authorization in AGENTS.md; the owner asked for the whole issue on 2026-12-26 and said its product decisions are final)
- Database: a temporary PostgreSQL 16 and Redis in the agent's own container; never the shared database

## Design

**Meaning of "archived"** (to be shared with #558): `archived_at` is set and the row stays live (`deleted_at IS NULL`). Archived work is left out of lists, pickers and current figures, still opens by its link, and cannot be changed. Past figures keep it.

- `tracker_projects.archived_at`. The name stays reserved while archived, so bringing back can never meet a taken name.
- **Changes are refused in the database**, as for the other work-item rules (`lib/work-item-refusal.ts` answers 409). *Protected* means `archived_at` set and `deleted_at` empty, judged on the old and the new row. Triggers sit on `cards`, on what belongs to a card and on what belongs to a project, so routes, GitHub sync, agent tools and Focus are covered alike. Every writer has one answer:

  | Writer | Answer |
  |---|---|
  | A member's change of an item, its comments, checklist, labels, assignees, attachments, estimates, List order or sprint order | refused |
  | Restoring one card from Trash into an archived project, creating or moving a Task into it | refused |
  | Phases, sprints, dependencies, baselines, managers, milestones, own columns, name, icon and settings of the project | refused |
  | `cards.position` alone (the column is respaced) | allowed |
  | Cascades of a foreign key (user, vocabulary, workspace deleted): `pg_trigger_depth() > 1` in BEFORE triggers | allowed |
  | Member removal: deletes `card_assignees`, empties `columns.signable_assignee_id` | allowed |
  | Rows of a deleted card: purge of comments, checklist, dependencies, files | allowed |
  | Titles in baselines (purge): only INSERT is checked, the table refuses other updates itself | allowed |
  | Estimate and sprint reminders | leave archived projects out (C1) |
  | A workspace column is deleted or changes its role and also holds archived cards | allowed with `camel.archived_write`; archived cards always move, never go to Trash (C2) |
  | GitHub closes or reopens a linked issue | that move is skipped and logged, as for other refusals (`issues-event.ts`) |
  | Deleting or restoring the project | the project row is marked deleted first and live last, so its rows are not protected meanwhile |

- **Current figures:** archiving records an open period in `card_flow_absences` for each placed Task, as a deletion does, and bringing back closes it. So WIP and aging leave now, past weeks stay, and WIP limits do not count cards that nobody can see. The trigger `cards_record_flow_absence` counts a card of an archived project as absent, so a restore into the archive keeps the period open; deleting with `keep` closes it, because those Tasks are live again.
- **Deleting:** `DELETE /tracker/projects/:id` takes `work: "keep" | "trash"` and always the token of the preview (`GET .../deletion`).
  - `keep`: as before, except that Tasks which were already in Trash keep their links, so restoring them later finds a restored project.
  - `trash`: Epics, Tasks and Subtasks are deleted as one `delete_group`; dependencies stay stored (they show only between live cards); own columns are retired; no destination columns are asked.
- `tracker_projects.delete_group` names the group. A deleted project is one entry of kind `project` in Trash; the cards of its group are part of that entry and are restored only with it. Phases and own columns are found by the time they share with the project (`deleted_at`, `retired_at`: one transaction).
- **Restore** brings back the project (archived again if it was), its phases, own columns and the cards of its group. Tasks return to the sprint and the order they had: `cards.left_sprint_id` exists, `cards.left_sprint_position` is new. WIP limits do not refuse it. A name that is taken asks for another one. A column that is gone is replaced as for a card restore.
- **Purge:** a project deleted 30 days ago keeps its row with "Deleted project"; its description, icon, phase names, milestone names and sprint goals go, also from activity, notifications and baselines. It runs after the cards, and only once no card of the group is left to purge. Also emptied: phase subtitles and completion reasons. Phase names in baseline snapshots are replaced through `tracker_baseline_purged`, the one change the table allows. Kept: sprint names (closed sprint results show them), baseline names, titles of own columns (activity of kept Tasks shows them). `dry-run` counts projects that were never listed in Trash (deleted before this change) apart.

## Decisions made while planning (not in the issue)

- Planned sprints: a restored project's Tasks go back into them, because "exactly what was deleted with it" includes the plan.
- Projects deleted before this change have no `delete_group`: they are not listed and cannot be restored, their Epics stay in Trash as before, and the purge removes their text after 30 days like that of older deleted cards.
- An archived project can be deleted without bringing it back first. Restored, it is archived again.
- What was deleted with a project is restored only with it ("restore the project first"), so that the entry stays whole. Nothing that works today is lost: until now no Task went to Trash with its project, and its Epics were already refused.

## Acceptance Criteria (frozen 2026-12-26, advisor approval: independent reviewer, round 2)

| AC | Statement | Verified by | Source | Status | Evidence |
|----|-----------|-------------|--------|--------|----------|
| AC1 | A project can be archived and brought back with its Epics, phases, sprints, settings and Tasks. Archived projects are hidden from the project list and pickers and can be found with a filter. | integration: every row of the project is the same after archive + bring back, also with own columns; client test of the filter; e2e | issue 1 | FAILING | — |
| AC2 | Deleting a project offers two choices with counts: keep its work in the workspace, or move the project and its work to Trash. The second needs an additional confirmation. | integration (counts), client test, e2e | issue 2 | FAILING | — |
| AC3 | Before work is kept, a preview shows what it loses: Epic, phase, sprint and dependencies. | integration, client test, e2e | issue 3 | FAILING | — |
| AC4 | A project in Trash can be restored within 30 days, together with exactly what was deleted with it (not what was in Trash before, not what was kept). | integration, also with own columns, planned sprint, dependencies, work in Trash before; e2e | issue 4 | FAILING | — |
| AC5 | A running sprint must be ended before archiving or deleting (either choice). | integration | issue 5 | FAILING | — |
| AC6 | Each operation (archive, bring back, both deletions, restore) happens completely or not at all. A stale preview changes nothing. | integration: forced failure in the transaction, stale tokens, races | issue 6 | FAILING | — |
| AC7 | Past figures, closed sprint results and activity stay the same after each operation. | integration: metrics history, sprint reports, stored activity rows before and after | issue 7 | FAILING | — |
| AC8 | Only Owners and Admins delete a project (#473). Every member of the workspace may archive it, bring it back, and restore it from Trash; nobody outside the workspace can. | integration per role and for a non-member | issue 8, decision 1 | FAILING | — |
| AC9 | Tasks of an archived project do not appear on the workspace Board or in My Work. A direct link still opens them, and the server refuses changes to them. | integration: each reader and each write route; client test of the read-only detail; e2e | issue 9, decision 2 | FAILING | — |
| AC10 | A project that has been in Trash for more than 30 days is purged under the rules of #559: only when `TRASH_PURGE` is on, counted by `dry-run`, safe to stop and run again, and with past figures and closed sprint results unchanged. It cannot be restored afterwards. | integration: off, dry-run, on, second run, stopped half-way | issue 10, decision 3 | FAILING | — |

Also required by the issue: the schema change is additive and safe to run twice; the ADR records who archives; the pull request lists the exact purge statements, what is kept and the row counts, and says what a member sees for projects deleted before this change. The owner approves it before the merge.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Archive and bring back on the server: columns, triggers that refuse changes, routes, activity, flow periods, `?archived=true` list, ADR | — | AC1, AC5, AC6, AC7, AC8, AC9 | DONE | 95db233 |
| C2 | Everything that lists live projects or their Tasks leaves archived ones out; item answers say `projectArchived` | — | AC1, AC7, AC9 | DONE | 5290065 |
| C8 | (split from C2, before C3) What touches archived cards from outside: WIP counts and places among hidden cards, deletion and role change of a workspace column | — | AC1, AC9 | DONE | 1399301 |
| C3 | Client: archive, the filter, bring back, archived project page, events, Board links to archived Tasks | AC1 | AC8, AC9 | DONE | 0cfd479 |
| C9 | (split from C3, right after it) Client: an archived item is read only wherever its link opens it; the browser test of the archive | AC9 | — | DONE | 4c21afd |
| C4 | Server: the two deletions with preview, counts and token | AC5 | AC2, AC3, AC6, AC7 | TODO | — |
| C5 | Server: deleted projects in Trash and their restore | AC8 | AC4, AC6, AC7 | TODO | — |
| C6 | Client: the deletion dialog, the Trash entry with restore, browser test | AC2, AC3, AC4, AC6 | — | TODO | — |
| C7 | Purge of deleted projects | AC7, AC10 | — | TODO | — |

## Log

- 2026-12-26 AC list, design and chunks reviewed (independent reviewer): RETURNED, four CRITICAL on the design (writers the triggers would block; flow periods of a project that is archived and then deleted or restored; the project's own deletion refused; a card restored into an archived project). All 16 findings answered in the design above. The ten criteria were found complete, each with one completing chunk.
- C1 plan:
  1. `server/src/db/schema.sql` (additive, runs twice): `tracker_projects.archived_at TIMESTAMPTZ`, a partial index on archived projects; functions `project_is_archived(id)` and BEFORE triggers with the answers of the table above: `cards_check_archived` (insert, update), `card_part_check_archived` on `card_comments`, `card_checklist_items`, `card_labels`, `attachments`, `card_time_estimates`, `card_estimate_requests` (insert, update, delete) and `card_assignees` (insert), `project_part_check_archived` on `tracker_phases`, `tracker_sprints`, `tracker_project_managers`, `tracker_milestones`, `columns`, `tracker_dependencies` (skipped when an end is deleted) and `tracker_baselines` (insert), `tracker_projects_check_archived` (update). A card that enters a project locks the project row FOR KEY SHARE before reading it (its foreign key takes that lock anyway), so it cannot slip past an archive that is under way. All raise constraint `project_archived`; `lib/work-item-refusal.ts` answers 409 `project_archived`, "This project is archived. Bring it back to change it." `cards_record_flow_absence` treats a card of an archived project as not counted.
  2. New `modules/tracker/tracker-project-archive.ts`: `POST /tracker/projects/:id/archive` and `/unarchive`, `requireWorkspaceMember`, under `lockWorkspaceMutation` and the project row FOR UPDATE. 404 when not live; 409 `sprint_running` for archive; a repeat answers 200 and writes nothing. Archive sets `archived_at`, opens a flow period for each live placed Task; unarchive empties it and closes them. Both record activity (`tracker_project_archived`, `tracker_project_unarchived`) in the transaction and publish `tracker.project.archived` / `.unarchived` after it.
  3. `GET /tracker/projects` leaves archived projects out; `?archived=true` lists only those. `serializeProject` gains `archivedAt`. A create or rename that meets a taken name says that an archived project can hold it.
  4. `lib/missing-estimates.ts` and `notifications/sprint-reminders.ts` leave archived projects out (their UPDATE would otherwise be refused for everyone).
  5. Tests first, `tracker-project-archive.integration.test.ts` on the temporary database: round trip keeps every row of a full project (own columns, phases, planned and closed sprint, Epic, Subtask, dependency, baseline, manager) except `archived_at`, `version`, `updated_at`; each writer of the table, refused or allowed, one by one; member, Admin, Owner and non-member; running sprint; forced failure of the activity insert rolls back; metrics and history before, while and after, also for archive then card changes; schema applied twice. ADR: one paragraph on who archives and what archived means.
- 2026-12-26 AC list APPROVED (second independent reviewer); AC1-AC10 and the chunks are frozen. C1 plan round 1: BLOCKED, three CRITICAL. The plan as revised, on top of the five points:
  - Flow figures use their own test, `archived_at IS NOT NULL` whatever `deleted_at` says, for OLD and NEW (C1.1). `cards_record_flow_absence_update` also fires on `project_id`, so a Task released from an archived project counts again. The fallback INSERT runs only when `OLD.deleted_at` is set. The `reopened` mark keeps comparing placed, not deleted rows.
  - The project of a card is `COALESCE(project_id, its parent's project_id)`, for OLD and NEW, in `cards_check_archived` and in `card_part_check_archived` (C1.2).
  - `cards_check_archived` lets an update through when OLD and NEW are both deleted (the purge blanks such rows) (C1.3).
  - `tracker_projects_check_archived` refuses only when OLD and NEW are both protected, so archive, unarchive, deletion and restore pass (C1.4).
  - Unarchive closes the open periods of live, placed Tasks only (C1.5). On `columns`, a change of `signable_assignee_id` to NULL alone passes (C1.6).
  - Create, rename: 409 `name_taken`, "A project with this name already exists. It may be archived." instead of today's 500 (C1.7).
  - Due-date reminders leave archived projects out too, through the parent for a Subtask (C1.8).
  - No KEY SHARE lock: a card enters a project only under the workspace lock, which archive takes exclusively; the project row is taken FOR NO KEY UPDATE after it (C1.9). `ERRCODE check_violation` (C1.10); names registered in `lib/helpers.ts` and `realtime/types.ts`, `?archived` validated with `parseWith` (C1.11).
  - Further tests: raw-SQL card changes for archive, delete with release, restore into the archive; Subtask create, change, parts; `purgeTrash` with a card trashed before the archive; removal of the last assignee; an estimate request in an archived project (refused or "nothing to ask", nothing stored); user removal from the workspace and user deletion.
- 2026-12-26 C1 plan round 2: APPROVED, no CRITICAL. Applied: the archive's `left_at` is `clock_timestamp()` read after the lock, so a completion made while it waited is not lost; the archived test is never NULL; the schema is applied again with an archived project present.
- 2026-12-26 C1 DONE at 95db233. Verified on temporary databases (PostgreSQL 16): `tracker-project-archive.integration.test.ts` 26 passed; `tracker-purge.integration.test.ts` 23 passed, with an archived project purged and the schema applied again over it. Whole server suite: unit 2069 passed; integration in 6 shards on fresh databases 1652 passed, 4 failed: one new test of this chunk that asked for a draft nobody was asked for (removed: the answer is "not asked", nothing is stored), two suites with fixed user ids that met a fresh id sequence, and one upload test that timed out under load and passes alone (7 passed). `make check` passed, typecheck passed.
- 2026-12-26 C2 split in two (C2, C8): its plan needed more than five points.
- C2 plan:
  1. `lib/archived-projects.ts`: the fragment `notArchived` for any card alias. It joins these lists: `GET /board` (cards), `listMergedWorkItems`, My Work list, count and nudge, `openWorkRows` (workload, effort, capacity, aging, overdue), `loadActiveFocus`, message threads (the list; a thread opened by its card stays).
  2. `archived_at IS NULL` in: `NAVIGATION_TARGETS` (search and starred, projects and their Tasks; a star is kept and shows again), `listOpenSprints`, `selectProjects` (targets a move offers), `getBoardColumns` (`ownColumns`, `ownWorkflowProjectIds`: a filter would offer columns whose cards are hidden).
  3. Item answers carry `projectArchived: true` when it applies, and nothing otherwise, from one field in `subtaskSelection` (board card, work item, My Work detail) and in the Epic answer. The client is read only by it (C3). Direct links keep answering 200.
  4. Focus: starting or switching to such a Task answers 409 `project_archived`. A session that already runs can still be paused and finished: it changes no card.
  5. Tests first, `modules/tracker/tracker-project-archive-readers.integration.test.ts`: one project with a Task on the Board, a column-less one and a Subtask, all assigned and overdue; each list has them before, has none of them while archived, and answers exactly as before once back; an unrelated Task stays throughout; each direct link opens with the mark.
  Left as they are on purpose: activity feeds (history), Trash entries of cards (their restore is refused until the project is back), notifications already sent, attachments and exports by link.
- C8 plan:
  1. WIP counts leave archived Tasks out (`checkWipLimit` callers: `card-move.ts`, `core/board-card-status-change.ts`, `lib/task-create-backlog.ts`, `tracker-restore-place.ts`, `tracker-convert-from-epic.ts`, `overLimit` in `tracker-convert-read.ts`): nobody can see or move what would fill the column. An archived card that is itself moved (point 3) neither counts nor is held back.
  2. `card-move-position.ts`: `index` counts the cards the Board shows, so archived ones are skipped like hidden Subtasks and keep their place. A bulk move (`lanes`) keeps counting every card, as now.
  3. Deleting a workspace column: its archived cards are in the preview with `archived: true` and must move, as Tasks with Subtasks must (409 `column_has_archived_tasks` otherwise; the dialog keeps them checked). The transaction sets `camel.archived_write` (local to it), which `refuse_archived` lets through.
  4. Changing a workspace column's role or Done: the same setting, so the status of archived cards follows their column. Otherwise one archived card would block the change for everyone.
  5. Tests first, server integration (each WIP caller at the limit with an archived Task in the column; index with an archived card between; both column changes; the setting does not outlive the transaction) and the client test of the dialog.
- 2026-12-26 C2 and C8 plans reviewed (one independent reviewer, two verdicts): both APPROVED, no CRITICAL. Applied:
  - C2: the page of an archived project lists no Tasks; it says that the project is archived and offers to bring it back (C3). `getBoardColumns` keeps choosing the columns from the unfiltered list and filters only what it returns about other projects. Agent boards (`loadAgentBoardColumns`) leave archived Tasks out too. `findTask` answers an `archived` flag that only the POST handlers check, because GET ends a session whose Task it does not find. Threads filter only the list. More reader cases: `subtasks=1` with its counts, guests, My Work active and all, the projects of a move preview, open sprints. The star button is hidden on archived items (C3).
  - C8: the setting is used only when the column is the workspace's own; an archived project's own column stays refused. An archived card gets no assignee from a signable column. The new codes join the client's `REFUSAL_CODES`, and the dialog's choices need archived cards checked. `lanes` carry the flag. Counts are filtered, never the queries that also give positions. The WIP exception covers `applyBoardCardStatusChange` for reopened ancestors. A refusal because of an archived Task with open Subtasks names that Task.
- C2 DONE at 5290065. New `tracker-project-archive-readers.integration.test.ts` 8 passed. Whole server suite on 4 fresh temporary databases: 1662 passed, 2 failed, both an exact comparison of the Focus answer that gained `archived`; adjusted and passing. Unit 2069 passed, `make check` and typecheck passed. The Epic answer carries no mark: an Epic opens only on its project's page.
- C8 DONE at 1399301. New `tracker-project-archive-columns.integration.test.ts` 7 passed; dialog tests 18 passed. Whole server suite on 4 fresh temporary databases: 1669 passed, 2 failed, both matching the text of the lock statement that gained a field; adjusted and passing. `make check`, typecheck passed. Known limit: a role change to Done is still refused while a hidden Task in that column has open Subtasks, as for any Task.
- C3 plan (client; components stay under `features/tracker` unless named):
  1. API and types: `listArchivedProjects`, `archiveTrackerProject`, `unarchiveTrackerProject`; `archivedAt` on `TrackerProject`, `projectArchived` on `WorkItem` and `Card`. The two new events reload wherever `tracker.project.updated` / `.deleted` do (`BoardProjectCatalogSync`, `useBoardEventStream`, `trackerLiveItemEvent`, `boardTypes`, sidebar rows).
  2. Archive: an icon button "Archive project" in the project header for every member; a dialog says what happens (hidden from Board, My Work and lists, read only, anyone brings it back); then Projects with a toast. A running sprint shows the server's sentence and keeps the project.
  3. Filter: a toggle "Archived" in the Projects toolbar swaps the cards for a list of archived projects (icon, name, since when, "Bring back"), searched by the same field. A project's page that is archived says so with "Bring back" in place of "Project not found".
  4. Direct links: `/board/card/:id` of a Task that is not on the Board goes to its own page when it is archived, as a Subtask's does, instead of closing; a card open in the panel while its project is archived does the same instead of "This card was deleted." The item page shows a banner with the project's name and "Bring back", its comments, checklist and images, and no star or Focus button. Every control that writes is off: a disabled `fieldset` around title, breakdown, details, checklist and comments; images and links to other items stay usable (`CardAttachments` without `onUpload`, dependencies `readOnly`).
  5. Tests first: page and component tests for each point (archive, refusal, filter, bring back, both notices, redirect, read-only controls). Browser test `scripts/e2e/convert/project-archive-trash.e2e.mjs`, one sign-in: archive, gone from the Board and My Work, link opens read only, filter, bring back; C6 adds deletion and restore to it. It runs only in CI.
- 2026-12-26 C3 plan reviewed (independent): APPROVED, no CRITICAL. Split into C3 (points 1-3, the Board link of 4) and C9 (the read-only item), and changed:
  - C3: the project page asks for the archived projects in the same load, before it says "not found"; a failure is the load error. The archived list has its own loading, error and empty texts and reloads on project events and reconnect; the toggle has `aria-pressed` and the match count follows the list shown; "No projects yet" does not show when all are archived. `useRoutedCard` asks the server before it says "deleted": only a 404 is a deletion; an archived Task goes to its page with a toast that unsaved changes were not kept. `refusalReason` knows `project_archived`.
  - C9: `useTrackerDetailCatalogs` adds the item's archived project, so that its project, phase, Epic, sprint and estimate show and the banner has its name. `GET /work-items?projectId=` lists one project's Tasks, archived or not, for the names of linked Tasks. Title and description are `readOnly` instead of disabled, and Discard stays. Comments, checklist, images and dependencies take `readOnly` and hide their forms, also in Messages and the inbox; the My Work sheet hides Done. Reading controls (retry, preview, links) stay outside any disabled fieldset; pickers close when an item becomes archived. `handleSave`, the checklist and Focus show the server's sentence.
- C3 DONE at 0cfd479. Client tests written first: `ArchivedProjects.test.tsx` 9, `TrackerProjectPage.archived.test.tsx` 3, `useRoutedCard.test.tsx` 10 passed. Whole client suite, 4193 tests: 7 failed on mocks that lacked the new request, on a second subscription and on the method list; adjusted and passing. `make check`, typecheck passed. The plan of C9 is points 4 and 5 of the C3 plan with its review's changes, reviewed with it.
- C9 DONE at 4c21afd. Tests written first: `TrackerDetailPage.archived.test.tsx` 3, comments, checklist, images, Focus and My Work 1 or 2 each; server readers suite 9 passed on PostgreSQL. Whole suites: client 4201 passed; server integration 1670 passed, 2 failed (attachment upload, times out under load, also on the baseline). `make check`, typecheck passed; it found that new page tests may not live in `pages/` (now in `layout/`, as `FocusPage.conflict`) and that `trackerApi.ts` was over 300 lines (project lifecycle calls moved to `projectLifecycleApi.ts`). Differs from the reviewed plan in one way: the answers of comments and checklist say `projectArchived`, so every place that shows them is covered without a prop. `project-archive.e2e.mjs` is written and runs in CI only (no browser here).

## Amendments
