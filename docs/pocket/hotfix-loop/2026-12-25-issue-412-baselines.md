# Hotfix Loop — #412: Capture project baselines and report schedule variance

- Issue: https://github.com/rfxlamia/camel/issues/412
- Contract: [project planning ADR](../adr/2026-12-project-planning.md), "Scheduling on Timeline" (Baselines)
- Branch: feat/412-baselines (worktree `.worktree/412-baselines`, own DB `camel_kanban_412_baselines`, API 3171, client 5343)
- Baseline SHA: e1a175a6
- Education: not enabled; implement-by-agent
- Sync: off
- Pacing: batch run authorized by AGENTS.md

## Acceptance Criteria (frozen 2026-12-25)

Source for all: issue #412 "Acceptance criteria" and the ADR. advisor approval: independent reviewer returned revision 1 (definitions belonged in the frozen text) and APPROVED revision 2, with no product decision needed.

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | On the project Timeline a manager saves a snapshot under a name. A project keeps several, each listed with its name and saved date. Names are unique within a project, ignoring case. A snapshot holds every live phase (id, name, start, end as stored) and every live Task of the project (id, key, title, phase id, effective start and end by the Timeline's rule, canceled flag), including undated, unphased and canceled Tasks, whatever filter is on. Subtasks and Epics are not included. | FAILING | — |
| AC2 | A saved baseline never changes: later edits, deletion, conversion or moves of phases or Tasks leave it as saved. The API has no update or delete, and the database rejects UPDATE of a baseline row, and DELETE of one unless its project row is being hard-deleted (cascade from project or workspace). | PASS | tracker-baselines.integration.test.ts (RUN_INTEGRATION=1) 17 passed: unchanged after edit/move/delete, UPDATE and DELETE raise, hard-deleted project and workspace succeed; no PATCH/DELETE route @ 9a82eeb0 |
| AC3 | Comparing with a selected baseline shows, for Tasks and phases, planned and current start and end and the difference of each in whole calendar days (positive = later), the same in every time zone. A missing date shows as empty with no difference. Added work shows current dates only; removed work shows the saved key or name and planned dates only. The comparison covers the whole project whatever Epic or sprint filter is on. | FAILING | — |
| AC4 | Items are matched by id. Changed: a Task's start, end, phase or canceled state differs, or a phase's start or end differs. A rename, or a status change other than cancel or uncancel, is not a change. Added: live now and not in the snapshot. Removed: in the snapshot and no longer a live phase, or no longer a live Task of this project (deleted, moved, converted). The comparison lists changed, added and removed work; unchanged work is omitted, and a message says so when nothing differs. | FAILING | — |
| AC5 | No comparison is shown until the user picks a baseline, also after a reload, and the user can return to none. The selector stays available when the project has a baseline but no current phases or Tasks. | FAILING | — |
| AC6 | Only Owners, Admins and the project's managers save baselines; others get 403 from the server and see no save control. Every workspace member can list and compare them. Non-members, and a baseline requested under another project or workspace, get 404 (same as requireWorkspaceMember and neighbouring tracker routes). | FAILING | — |

## Verification

- AC1: server integration test (incl. start only, due only, reversed dates); client test; browser check.
- AC2: integration test: baseline reads the same after editing and deleting a phase and a Task and moving a Task; direct UPDATE and DELETE raise; deleting the project row or workspace succeeds.
- AC3: unit + client tests; browser check. Scenario from the issue: save two baselines, move dates between and after them, add and remove Tasks, compare with each, check day differences and that both baselines are unchanged.
- AC4: unit + client tests; browser check; same scenario.
- AC5: client test; browser check.
- AC6: integration test; client test.

Not in scope: no rename or delete of a baseline ("manage" = save; the ADR calls them immutable), so a mistakenly named baseline stays. Project start/end dates and dependencies are not part of a snapshot. An official active baseline and its use in health (issue "Out of scope").

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server: `tracker_baselines` table with a JSONB snapshot, immutability triggers, create/list/read endpoints | AC2 | AC1, AC6 | DONE | 9a82eeb0 |
| C2 | Client: save control and baseline list on the Timeline | AC1, AC6 | — | TODO | — |
| C3 | Client: compare with a selected baseline (none by default) | AC3, AC4, AC5 | — | TODO | — |

## Log

- 2026-12-25 C1 plan reviewed (APPROVED round 1, four warnings folded in). Plan verbatim:

  - What: store immutable named baselines of a project. New table `tracker_baselines(id SERIAL, project_id INTEGER NOT NULL REFERENCES tracker_projects ON DELETE CASCADE, name TEXT NOT NULL, saved_by_name TEXT NOT NULL, snapshot JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT now())`, unique index (project_id, lower(name)), one trigger function (BEFORE UPDATE OR DELETE) that raises on every UPDATE and on DELETE while the parent project row still exists. No other FK (no user FK, no workspace FK). Appended idempotently to `server/src/db/schema.sql` (CREATE ... IF NOT EXISTS, CREATE OR REPLACE FUNCTION, DROP TRIGGER IF EXISTS + CREATE TRIGGER as the file already does); Kysely type in `server/src/db/types-tracker.ts`.
  - Where: new `server/src/modules/tracker/tracker-baselines.ts` (router: GET and POST `/tracker/projects/:projectId/baselines`, GET `.../baselines/:id`) and `tracker-baseline-store.ts` (queries); export in module `index.ts`; mount in `server/src/routes.ts`. No PATCH/DELETE route.
  - How (save): zod body `{name}` (trimmed, required, max 100); transaction with `shareWorkspaceLock` + `checkProjectManager` (404/403 with `manageRefusal`); ONE `INSERT ... SELECT jsonb_build_object(...)` statement (consistent snapshot) with `ON CONFLICT DO NOTHING` -> 409 `name_taken`; phases = live phases ordered by position, dates `::text` as stored; tasks = cards of the project with item_type='task', deleted_at null, key_number not null, column null or column on no board; key = `<prefix>-<key_number>` (prefix from `derivePrefix`), start = LEAST(start_date, X), end = GREATEST(start_date, X) where X is end_date without a column and due_date with one (the client `itemDates` rule); canceled = status category 'canceled'. Then `recordProjectActivity` ('tracker_project_updated', payload {projectId, name, baselineSaved}) in the same transaction and `publishEvent` `tracker.project.updated`.
  - How (read): any workspace member; the project must be live in this workspace and the baseline must belong to it, else 404; list returns {id, name, createdAt, savedBy} newest first, detail adds phases and tasks.
  - Test (written first): `tracker-baselines.integration.test.ts` (RUN_INTEGRATION=1, own DB): snapshot content incl. undated, unphased, canceled, start-only, due-only, reversed dates, Subtask/Epic/deleted excluded; unchanged after editing/deleting phase and Task and moving a Task; direct UPDATE and DELETE raise; hard delete of project and of workspace succeeds; duplicate name (case) 409; owner/admin/manager 201, member and other manager 403 with no row or event; non-member and foreign project/baseline 404; invalid id/name 400. Verify: `make db-migrate` (twice), the focused test, `make check`, `make typecheck`.

  Warnings folded in: `category IS NOT DISTINCT FROM 'canceled'`; `COALESCE(jsonb_agg(...), '[]')` with stable order; trigger raises on UPDATE or while the project row exists and otherwise returns OLD; added tests for member reads, list fields and order, soft-deleted project 404, foreign-project baseline 404, empty project, custom status; `saved_by_name` is the actor's display name; POST answers 201 with a list item, 409 `{ error, code: "name_taken" }`; activity `name` is the project name and `baselineSaved` the baseline name; schema apply tests run with RUN_INTEGRATION=1.
- 2026-12-25 C1 red run: the new test file failed 17/17 before the routes existed. C1 DONE 9a82eeb0. Verify: `make db-migrate` twice → Schema applied; focused test → 17 passed; apply-schema 2 and full-migration 5 passed; `make typecheck` and `make check` clean.

## Amendments
