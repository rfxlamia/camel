# Hotfix Loop — #237 item 4: Milestones on the timeline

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
| M1 | A member can list (`GET /api/workspaces/:ws/tracker/projects/:projectId/milestones`, date order), add (`POST` same path `{ name, date }`) and remove (`DELETE /api/workspaces/:ws/tracker/milestones/:id`) milestones of a live project in their workspace. Invalid input (empty or >200-char name, date not YYYY-MM-DD) gets 400 from zod; a foreign or deleted project or milestone gets 404. Add and remove each write one event through `recordActivity` (`tracker_milestone_created`, `tracker_milestone_deleted`) and publish `tracker.project.updated`. | PASS | tracker-milestones.integration.test.ts 5/5 (also under TZ=Asia/Jakarta); tracker-milestone-schemas.test.ts 10/10; verify: server 1633 passed, client 1626 passed, typecheck/make check/inline-400 EXIT 0 @ ccf5b7a |
| M2 | The timeline shows each milestone in the window as a diamond marker with its name at its date. An Add milestone form (name + date) adds one, and each marker has a remove control. | PASS | TrackerTimelinePanel.test 6/6 (load, add, add error, remove, out-of-order loads, load error); TrackerTimeline.test milestone row; trackerTimelineModel placeMilestones; api.tracker milestone methods; verify: server 1633, client 1638 passed, typecheck/make check/inline-400 EXIT 0 @ a8ef30f |
| E1 | At least one Playwright e2e test (`scripts/e2e/collaboration.e2e.mjs`, run by `npm run test:e2e` in the UI screenshots workflow) signs in as the demo user, adds a comment and a checklist item on a card, and opens a project timeline. | PENDING CI | E1: scripts/e2e/collaboration.e2e.mjs (node --check + biome clean; runs in the UI screenshots workflow on the PR, browser download not approved locally, pending CI). G1: verify server 1633, client 1638 passed, typecheck/make check/inline-400 EXIT 0; RUN_INTEGRATION comments+checklist+notifications+milestones 13 files, 86 passed @ c66fbf5 |
| G1 | On the final HEAD: `npm run test`, `npm run typecheck`, `make check` and the new integration tests (`RUN_INTEGRATION=1`) pass. | PASS | verify on c66fbf5: server 1633 passed, client 1638 passed, typecheck/make check/inline-400 EXIT 0; RUN_INTEGRATION comments+checklist+notifications+milestones 13 files, 86 passed @ c66fbf5 |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server milestones module | M1 | — | DONE | ccf5b7a |
| C2 | Milestone markers and form on the timeline | M2 | — | DONE | a8ef30f |
| C3 | Collaboration e2e test and final guards | E1, G1 | — | DONE | c66fbf5 |

## Log

- 2026-12-09 ACs frozen (agent).

- 2026-12-09 C1 plan reviewed (APPROVED B+, no CRITICAL; applied: date read as text (zone-safe), explicit zod messages with fieldErrors, non-member case added). Plan verbatim:
  # M-C1 — Project milestones API (issue #237, AC M1)
  
  ## AC (frozen)
  M1: GET/POST /api/workspaces/:ws/tracker/projects/:projectId/milestones (date order; POST {name, date}) and
  DELETE /api/workspaces/:ws/tracker/milestones/:id. Invalid name (empty or >200 chars) or a date not YYYY-MM-DD → 400 via zod.
  Foreign/deleted project or milestone → 404. Add and remove each record one recordActivity event
  (tracker_milestone_created / tracker_milestone_deleted) and publish tracker.project.updated.
  
  ## Design
  - schema.sql (append, idempotent):
    CREATE TABLE IF NOT EXISTS tracker_milestones (
      id SERIAL PRIMARY KEY,
      workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      project_id INTEGER NOT NULL REFERENCES tracker_projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
      date DATE NOT NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE INDEX IF NOT EXISTS idx_tracker_milestones_project_date ON tracker_milestones (project_id, date, id);
    Hard delete (no soft delete needed; YAGNI).
  - types-collab.ts: TrackerMilestones interface + add to CollabTables.
  - lib/helpers.ts: extend recordActivity union with the two event types.
  - tracker/tracker-milestone-schemas.ts: `milestoneIdParam = positiveIdParam("invalid milestone id")`;
    `milestoneBody = z.object({ name: z.string().trim().min(1).max(200), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(valid calendar date) })`.
  - tracker/tracker-milestones.ts: Router({mergeParams:true}) with requireWorkspaceMember.
    GET  /tracker/projects/:projectId/milestones → 200 {milestones:[{id,projectId,name,date,createdAt}]} order by date, id; 404 if project not in ws or deleted.
    POST same path → validate params/body (sendValidationError), transaction: project lookup (ws, deleted_at null) → not_found; insert; recordActivity(trx, actor, ws, "tracker_milestone_created", {payload:{milestoneId, projectId, name, date}}); 201 body; publishEvent(ws,{type:"tracker.project.updated", actor}).
    DELETE /tracker/milestones/:milestoneId → transaction: select milestone join tracker_projects where milestone.workspace_id=ws and project deleted_at null → not_found 404; delete; recordActivity "tracker_milestone_deleted" payload {milestoneId, projectId, name}; 204; publish.
    Dates serialized with existing formatDate/formatTimestamp from tracker-phase-serialize.ts.
  - tracker/index.ts export trackerMilestonesRouter; routes.ts mount after trackerPhasesRouter.
  
  ## Tests first
  - tracker-milestone-schemas.test.ts (unit): accepts trimmed name + valid date; rejects empty name, 201-char name, "2026-13-01", "2026-02-30", "12/09/2026", missing date.
  - tracker-milestones.integration.test.ts (BASE 2400, setupCollabFixture; create project via SQL insert into tracker_projects; cleanup tracker_projects for ws in beforeEach):
    1. POST two milestones (later date first) → GET returns date order; response shape.
    2. POST invalid name / bad date → 400 with error body.
    3. Foreign-workspace project, deleted project, missing project → 404 on GET and POST; DELETE of foreign-ws milestone or unknown id → 404; bad id → 400.
    4. POST then DELETE → card_events has exactly one tracker_milestone_created and one tracker_milestone_deleted for workspace; publishEvent called with type tracker.project.updated each time; GET empty after delete.
  - tracker-migration-style check not needed; schema covered by integration run.
  
  ## Out of scope
  No editing (rename/move date) — the issue asks for add/show/remove. Client in M-C2.
- 2026-12-09 C1 DONE ccf5b7a. /tmp/verify-mc1.log

- 2026-12-09 C2 plan reviewed (APPROVED B, no CRITICAL; applied: biome-ignore for reloadKey, request sequence counter + out-of-order test, 0-based col, workspaceId number, trim-disabled Add, truncated names with title, page test mock). Plan verbatim:
  # M-C2 — Milestone markers, add and remove on the timeline (issue #237, AC M2)
  
  ## AC (frozen)
  M2: The timeline shows each milestone in the window as a diamond marker with its name at its date. An Add milestone
  form (name + date) adds one, and each marker has a remove control.
  
  ## Design (client only; server API from C1 at ccf5b7a)
  - trackerTypes.ts: `TrackerMilestone { id; projectId; name; date; createdAt }`.
  - trackerApi.ts: `listTrackerMilestones(ws, projectId) → {milestones}` (GET),
    `createTrackerMilestone(ws, projectId, {name, date})` (POST), `deleteTrackerMilestone(ws, id)` (DELETE).
  - trackerTimelineModel.ts: `placeMilestones(milestones, windowStart, days)` → in-window entries `{milestone, col}` (col 1-based),
    date-sorted; out-of-window dropped.
  - New `TrackerTimelineMilestones.tsx` (row component used by TrackerTimeline): when given milestones, renders a row
    labelled "Milestones" under the day header: a `<ul aria-label="Milestones">` on the same day grid; each `<li>` sits at
    its column with an aria-hidden rotated square (diamond), the name, sr-only ", Dec 20", and when `onRemove` is set a
    small button "Remove milestone <name>". If none are in the window, the row is omitted.
  - TrackerTimeline: new optional props `milestones?: TrackerMilestone[]`, `onRemoveMilestone?: (m) => void`.
  - New `useTrackerMilestones(workspaceId, projectId, reloadKey)` hook: loads list on mount and whenever reloadKey (the
    `project` object, which useTrackerProjectData replaces on tracker.project.updated) changes; `add(name,date)` and
    `remove(m)` call the API then reload; `error` string on failure ("Couldn't load milestones." / server message for add /
    "Couldn't remove the milestone."). Ignores stale responses after unmount.
  - New `TrackerMilestoneForm.tsx`: "Add milestone" ghost button toggles a form (aria-label "Add milestone") with Name
    text input (maxLength 200, required), Date input type=date (required), Add + Cancel. Submit disabled while empty or
    saving; on success the form closes and clears; on failure shows role=alert message and keeps values.
  - TrackerTimelinePanel: new `workspaceId: number | null` prop; uses the hook; renders the form in the toolbar and
    passes milestones/onRemove to TrackerTimeline; shows hook error as role=alert. Remove asks no confirm (one click,
    milestone is cheap to re-add — default listed in PR).
  - TrackerProjectPage passes `workspaceId={activeWorkspaceId}`; its test's api mock gains `listTrackerMilestones`
    (resolves `{milestones: []}`).
  - tracker index exports TrackerMilestone type if needed.
  All new files ≤300 lines.
  
  ## Tests first
  - trackerTimelineModel.test: placeMilestones keeps in-window ones with right col, drops before/after, sorts by date.
  - TrackerTimeline.test: given milestones, the "Milestones" list shows "Beta" (in window) not "GA" (outside), remove
    button calls onRemoveMilestone with the milestone; no list when none in window.
  - TrackerTimelinePanel.test (new, mocks ../../api): loads milestones for ws/project and shows them; Add milestone form
    posts {name,date} and the new one shows after reload; error from create shows alert and keeps the form; Remove calls
    deleteTrackerMilestone(ws, id) and the marker disappears.
  - api.tracker.test: the three API methods hit the right URLs/methods/body.
  
  ## Out of scope
  Edit/rename/drag a milestone. Milestones in the List view.
- 2026-12-09 C2 DONE a8ef30f. /tmp/verify-mc2.log

- 2026-12-09 C3 plan reviewed (review 1 CHANGES_REQUIRED (ambiguous Add button) fixed by region-scoped exact selectors and client workspace choice; re-review APPROVED A-). Plan verbatim:
  # M-C3 — Collaboration e2e test and final guards (issue #237, ACs E1, G1)
  
  ## AC (frozen)
  E1: At least one Playwright e2e test (scripts/e2e/collaboration.e2e.mjs, run by `npm run test:e2e` in the UI screenshots
  workflow) signs in as the demo user, adds a comment and a checklist item on a card, and opens a project timeline.
  G1: On the final HEAD: npm run test, npm run typecheck, make check and the new integration tests (RUN_INTEGRATION=1) pass.
  
  ## Design
  New scripts/e2e/collaboration.e2e.mjs in the style of nudge/avatar e2e (node:test + playwright chromium, BASE_URL,
  DEMO_USERNAME/PASSWORD, csrfHeaders helper from avatar.e2e).
  - before: sign in via the login form; GET /api/workspaces → the demo's workspace (the personal one, else the first);
    GET /api/workspaces/:ws/board → first column id; POST /api/workspaces/:ws/cards {columnId, title:"E2E collab <ts>"};
    POST /api/workspaces/:ws/tracker/projects {name:"E2E roadmap <ts>"}. Unique names via Date.now().
  - after: DELETE the card and the project (best effort) and close the browser.
  - test 1 "comment and checklist on a card": goto /board, click the card by its title text, within the panel:
    fill "Add an item" → click Add → the "Checklist" region shows the item; fill "Write a comment" → click "Comment" →
    the "Comments" region shows the body. Then GET the card's comments and checklist APIs and assert they persisted.
  - test 2 "project timeline with a milestone": goto /tracker/p/:id?view=timeline; the "View" group's Timeline button is
    pressed; click "Add milestone", fill Name and Date (today, browser-local YYYY-MM-DD), Add; the "Milestones" list shows
    the name; click "Remove milestone <name>"; the list detaches.
  No new deps; Playwright is already used by the workflow. The browser download isn't approved here, so the run is in
  CI (the UI screenshots workflow runs npm run test:e2e). Locally: `node --check` and the API setup calls are exercised
  against a dev server with curl.
  
  G1: final verify on HEAD plus RUN_INTEGRATION runs for comments, checklist, notifications and tracker milestones.
  
  ## Changes after review 1 (CHANGES_REQUIRED, grade B)
  - CRITICAL fixed: every button is looked up inside its own region with exact names:
    `panel.getByRole("region",{name:"Checklist"})` → Add (exact); `panel.getByRole("region",{name:"Comments"})` → Comment
    (exact); test 2 looks inside `getByRole("form",{name:"Add milestone"})` for Name, Date and Add (exact). The panel is the
    dialog named `Card details: <title>`.
  - Workspace: after sign-in, wait for the Main navigation, then use the client's own choice, localStorage
    `activeWorkspaceId`; if it is unset, GET /api/workspaces must return exactly one workspace (asserted) and that one is used.
  - E1 counts as PASS only once the UI screenshots workflow (which runs npm run test:e2e) has passed on the PR; until then
    the ledger marks it pending CI and the PR says so.
  - The .mjs is formatted with tabs (biome lints scripts/**); assertions stay inside regions so Activity text can't match.
- 2026-12-09 C3 DONE c66fbf5. /tmp/verify-mc3.log

## Amendments

- none
