# Pitch Exploration: user-workspace-separation
Date: 2026-12-05 | Project: camel-kanban | Status: pitch-only

---

## Problem Statement

Users who work across many projects cannot create or manage their own work for workspace Z without switching the active workspace. Board and Tracker are bound to a single `activeWorkspaceId`, so "me" and "the current workspace" are fused. A real user with 11 workspaces (five named "FaS-Track …") reports getting lost looking for their tasks. My Work answers "what is assigned to me" (global read plus `Mark done`), but not "I want to create my task for project Z from here."

## Root Tension

The workspace is a legitimate security and membership boundary. Today it is also overloaded as (1) the user's attention context and (2) the team's project grouping. Both extra loads must be removed without weakening the boundary.

## Key Constraints

- Confirmed with the maintainer: for this user, workspaces are **projects of one team**, not separate orgs or clients. "Project Z" in the feedback means **workspace Z**.
- Every `WorkItem` belongs to exactly one workspace. Writes go through `requireWorkspaceMember` (path-scoped) and, on the client, `client/src/shared/workItemMutations.ts`.
- The dual table (`cards` + `tracker_items`) stays as is (ADR `2026-09-board-tracker-dual-table.md`).
- No silent active-workspace switching (carried from the My Work spec).
- My Work scope is "assigned to me". An item created from a personal surface and not assigned to self disappears from that surface.
- Kanban stays the core view. Cross-workspace or alternative board views were previously rejected.
- Columns are per workspace, so there is no shared column model across workspaces.
- `cards.project_id` / `tracker_items.project_id` → `tracker_projects` (per workspace) already exist. On the board, project is only a taxonomy field.
- Overlapping `key_number` across merged sources silently drops rows (tracker-wins dedup). Any workspace consolidation needs re-keying.
- Global realtime is out of scope (SSE stays active-workspace scoped, as in My Work V1).

---

## Brainstorming Methods Used

### Question Storming — deep
Key insights:
- Creating from a personal surface needs a target decision: Board (which column?) or Tracker (which status/project?).
- Why doesn't the team use `tracker_projects` inside one workspace? Most likely because only a workspace re-scopes the whole UI.
- Is member management being duplicated across the five FaS-Track workspaces?
- How should cross-workspace surfaces behave without realtime?

### First Principles Thinking — creative
Key insights:
- User = a single attention context. Workspace = a security/membership boundary. They were conflated, not inherently coupled.
- Write ≠ switch context: creating in Z needs only a target `workspace_id`, a membership check, and a default placement.
- Two problems get confused: (a) there is no user-level layer; (b) workspace is misused as project grouping because project scoping is weak.

### Six Thinking Hats — structured
Key insights:
- Emotion: an 11-entry switcher with near-identical names feels like being lost, not just slow.
- Benefit: one capture → triage → do surface retains multi-project power users.
- Risk: a new cross-workspace write surface (authz), duplicated "my board" truth, and repeating rejected view variants.

### Reverse Brainstorming — creative
Key insights:
- Raising or removing workspace limits without structure makes the problem worse.
- Copying tasks into a personal board creates two sources of truth. Use a rollup, never copies.
- Making users pick a column out of 11 boards on quick-create kills the flow. Smart defaults are required.
- Merging workspaces without member and key migration silently loses data.

### Role Playing — collaborative
Key insights:
- Multi-project member: "One screen: my tasks plus create, pick the project, done."
- Owner/PM: "Manage the team once, not five times; see all FaS-Track projects together."
- Single-workspace member: "Don't add layers to my experience."
- New user: "What's the difference between a workspace and a project?" The concept ambiguity is the long-term root.

---

## Advisor Synthesis

The advisor confirmed two distinct problems. The maintainer's answer ("projects, one team") makes (b), workspace misused as project, the root cause, while the explicit ask is (a), creating in Z without switching. Shipping only one leaves the other open. It flagged auto-assign-to-self as a hard constraint for create-from-My-Work. It cut the personal cross-workspace kanban (no shared column model; conflicts with the kanban-core decision), raising the workspace cap, global realtime, and ⌘K as a standalone direction (it is a UI mechanism under A).
**Curation source:** advisor tool

---

## Spike Results

**Question:** Do create routes depend on the active workspace?
**Finding:** No. `POST /workspaces/:workspaceId/cards` (`server/src/modules/board/cards.ts`) and `POST /workspaces/:workspaceId/tracker/items` (`server/src/modules/tracker/tracker-items.ts`) both use path-scoped `requireWorkspaceMember`. Card create requires `columnId` and accepts `assigneeIds` (`card-create-persistence.ts`, calls `recordActivity`). Tracker create defaults to the backlog status when `statusId` is omitted (`tracker-item-create.ts:127`).
**Implication:** Cross-workspace create is mostly client work plus a board default-column rule. Direction A is cheap.

**Question:** Is the user near a hard workspace cap?
**Finding:** The cap was removed on purpose in commit `2e5371af` ("feat: remove workspace membership cap"). `POST /workspaces` (`server/src/modules/workspaces/workspaces.ts`) has no count check. `invites.ts`, `members.ts`, `schema.sql` (no trigger or constraint), and `client/src/features/settings/settingsValidation.ts` (name length only) enforce no workspace limit either. The CLAUDE.md "Workspace limit" note is stale: `client/src/lib/workspaceSwitcher.ts` does not exist. The screenshot shows a personal workspace plus 10 others, which is consistent with no cap.
**Implication:** Nothing stops workspace sprawl, so Direction B is more urgent than a cap would suggest. CLAUDE.md should be corrected separately, with the maintainer's approval.

**Question:** Can the board already be scoped by project?
**Finding:** No. Project appears only as a card taxonomy field (`client/src/features/board/BoardCardTaxonomyFields.tsx`). `BoardToolbar`/`BoardContext` have no project filter. Tracker has `TrackerProjectPage`.
**Implication:** Direction B needs real board work, but the data foundation (`project_id` on both tables) already exists.

**Question:** Can existing project-workspaces be merged into one workspace?
**Finding:** Not safely without re-keying. Each workspace has an independent `key_number` sequence, and overlaps cause a silent list drop under tracker-wins dedup (CLAUDE.md, issue #103).
**Implication:** Keep automatic consolidation out of V1. It is a separate, explicit migration phase.

---

## Approach Directions

### Direction A: User Home (extend My Work into a user-level layer)
My Work evolves from read-only triage into a personal home: quick-create with a target-workspace picker, smart default placement, and auto-assign to self, plus basic edits through the existing source-aware mutation path.
+ Directly answers the feedback. The server already supports path-scoped create, so risk is low.
− Leaves the root cause (workspace-as-project sprawl, an 11-name switcher) untouched.

### Direction B: First-class projects inside a workspace
Make `tracker_projects` a navigational scope: Board and Tracker can focus on one project, with a project switcher, so a team needs one workspace with many projects. Consolidating legacy workspaces is a later, explicit migration with re-keying.
+ Fixes the root cause. Members are managed once, and new projects stop creating new workspaces.
− Does not help users already spread across 11 workspaces until a migration path exists. Significant board work.

### Direction C: Grouping/team layer above workspaces
Add a "team/folder" entity that groups workspaces and shares membership.
+ No data migration, and the switcher is tidied immediately.
− Adds a third entity and legitimizes workspace-as-project. Heavier than B for a similar benefit.

---

## Open Questions for pocket-grinding

- [ ] Board default placement for quick-create: first non-done column by position, a per-workspace configured "intake" column, or a user choice remembered per workspace?
- [ ] Quick-create target: Board, Tracker, or both? Should the target type be remembered per workspace?
- [ ] Should quick-create also offer project/phase pickers for the target workspace (reusing `trackerCreatePickerOptions`)?
- [ ] Mutation routing for create: `client/src/shared/workItemMutations.ts` has no create function today. Should cross-workspace create be added there (and covered by `npm run check:mutation-routing`), or will a direct `api.*` create call from My Work be flagged by the guard?
- [ ] Which edits beyond `Mark done` belong in the user home V2 (status, due date, priority)? Each must route through `workItemMutations.ts`.
- [ ] After a create, how does the user home refresh without global realtime (optimistic insert plus refetch)?
- [ ] Workspace switcher interim relief (search, recents/pins) as part of A, or out of scope?
- [ ] Direction B: does project scoping on the board filter columns' cards only, or also need per-project columns?
- [ ] Direction B: what is the migration story for existing project-workspaces (re-key strategy, member merge, activity history)?
- [ ] Is member duplication across project-workspaces actually painful for owners? If yes, B's priority rises; if B can't solve it, revisit C.

---

## Recommended Direction

Direction A now, Direction B next. A is cheap (path-scoped create already exists) and directly answers the user's feedback. B, as a follow-up phase, stops workspace sprawl at the root. C is rejected unless B proves unable to remove member duplication.

---

## Handoff Context (for pocket-grinding)

When pocket-grinding reads this doc:
- Start with this problem statement (Phase 1 context)
- Use Direction A as the working hypothesis for Phase 5 Design Proposals; record B as the planned follow-up, not in A's scope
- Treat Open Questions above as Phase 3 Discovery targets
- Do NOT treat Approach Directions as final architecture — validate through GWT first
- Separate housekeeping (needs maintainer approval): the CLAUDE.md "Workspace limit" note is stale. The cap was removed in `2e5371af`, and `client/src/lib/workspaceSwitcher.ts` does not exist.
