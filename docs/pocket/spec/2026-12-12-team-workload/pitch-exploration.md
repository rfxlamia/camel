# Pitch Exploration: team-workload
Date: 2026-12-12 | Project: Camel | Status: pitch-only

Reference: a "Team" tab mockup with per-person workload rows (Mon–Fri day dots,
a bar stacked by project, `36/40h · 4h free`, `+4h over`), summary cards, a
"team orbit" and a burndown. Only the **workload rows** are in scope.

---

## Problem Statement
A lead in a Camel workspace cannot see who is overloaded or who has room,
across projects. Assigned work is spread over the Board and Tracker projects,
and Camel has no estimates, capacity or availability data that would turn that
work into a "load" number.

## Root Tension
The reference measures load in **booked hours against capacity**. Camel has
neither, and asking users to fill in estimates conflicts with keeping the kanban
core simple. Load therefore has to be derived from data that already exists:
open assigned items, status and dates. Dates are optional and often empty, so a
date-based week view may show next to nothing (the List/Calendar views failed
for this reason after they shipped).

## Key Constraints
- **Decided by the user (2026-12-12):**
  - Unit of load = **count of active items**. No hours, no new estimate field.
  - Placement = a **section in the Dashboard** (`/dashboard`), not a project
    tab and not a new sidebar item.
  - Widgets = **workload rows only**. Summary cards, team orbit and burndown
    are out of scope.
- All work items live in `cards`. Tracker items have `column_id IS NULL`.
  Assignees are many-to-many through `card_assignees`. Dates are optional:
  `start_date` and `end_date` (from `work-item-merge.sql`) and `due_date`.
  Items carry `project_id`, `phase_id`, `priority_id` and `status_id`.
- Board cards also have a `status_id` (inner join in
  `server/src/lib/work-item-response.ts:29`), so one status rule covers both
  sources.
- "Open" is already defined by My Work: `scope=active` keeps
  `statusGroupExpression() NOT IN (2, 3)`
  (`server/src/modules/my-work/my-work-query.ts:63`). Groups: 0 = backlog/todo,
  1 = started, 2 = completed, 3 = canceled, 4 = anything else (counted as open).
  Reuse this expression rather than writing a second definition of "done".
- No capacity concept exists per person. The WIP limit is **per column**
  (`columns.wip_limit`, `server/src/core/wip.ts`), not per user.
- No project membership table exists. The rows are workspace members.
- The Dashboard today shows board metrics for one workspace
  (`client/src/features/board/DashboardView.tsx`, 253 lines, uses `useBoard()`
  and `activeWorkspaceId`). If a workload section pushes the file over 300
  lines, it must be extracted (the "300-on-touch" rule).
- Feature-module convention (issue #129): new code goes in
  `client/src/features/workload/` and `server/src/modules/workload/`, with a
  `scripts/feature-modules/map.mjs` entry. New files are ≤300 lines. The
  Dashboard imports the section through `features/workload/index.ts` only.
- Request validation uses zod via `server/src/validators/http.ts`. The new
  endpoint is read-only, so `recordActivity()` does not apply.
- UI follows `docs/pocket/rule/creative-brief.md` ("Playful + Calm": pastel
  surfaces, calm structure). An "over" state must read as "rebalance?", not as
  a red alarm.
- GGF, the main prod team, makes one workspace per project. A workspace-scoped
  cross-project view will show them only one project until that is fixed.

---

## Brainstorming Methods Used

### Question Storming — deep
Key insights:
- "Active on day X" can mean three things: the item's start–end range covers X,
  its due date is X, or it is in progress regardless of dates. Each gives a
  different picture.
- Undated items must still be shown somewhere, or the rows look empty.
- A multi-assignee item: count it once for each person, or split it?
- Where does the "over" threshold come from: a fixed number, a setting, or a
  comparison with the team?
- What does the lead do after seeing "over"? Without a drill-down to the items,
  the page is a dead end.

### First Principles Thinking — creative
Key insights:
- Without estimates, load can only mean **open commitments**, not hours.
- Status is more reliable than dates. "Started" means being worked on now.
- Day dots only make sense when dates are filled in. Without them, a row is a
  snapshot of now, not "this week".
- The project segments in a bar come from `project_id`. Cards with no project
  go into one "Board" bucket.

### Six Thinking Hats — structured
Key insights:
- Facts: My Work already queries "my open items across Board and Tracker". The
  same query shape works per user.
- Feelings: a page that singles out "Jonas over" can feel like surveillance.
  The tone has to be neutral.
- Risks: sparse dates make the bars empty or misleading. One large item and
  five small items count differently from the work they represent.
- Benefits: leads running several projects get one place to see each person's
  load.
- Process: start read-only and add actions such as reassign later.

### Reverse Brainstorming — creative
Key insights:
- Dropping undated items makes the page look empty, which repeats the Calendar
  failure.
- Counting done or canceled items inflates the load.
- Counting a multi-assignee item for each person without saying so confuses the
  team total.
- A hard-coded "over" threshold breaks for teams that work in many small items.
- If the page offers no way to act, it gets looked at once and ignored.

### Role Playing — collaborative
Key insights:
- Lead: "Who can take a new item on Monday? Who is drowning?" They need a
  ranking and a sense of remaining room.
- Team member: "Don't make me look lazy because I have few, large items." Show
  the items themselves, not a single score.
- Solo user: the section means nothing to them and needs an honest empty state.
- GGF: limited value until their workspace-as-project usage is fixed.

---

## Advisor Synthesis
The five methods agree that "active item count" is not yet a definition. Two
separate signals are mixed together: a **status snapshot**, which survives
missing dates, and a **week window**, which spreads items over the days and
depends entirely on date coverage. The advisor recommended three things:
reuse My Work's status rule; express "over" as a per-person WIP-style cap on
started items, which fits kanban and needs no estimates; and make a drill-down
into a person's items the minimum interaction. Discarded: weighting the bar by
priority (gives an opaque score), a threshold relative to the team average
(unstable for small teams), and fractional credit for multi-assignee items
(count each item once per assignee, as My Work does, and say so in the UI).
**Curation source:** advisor tool

---

## Spike Results

**Question 1:** How is "open" decided for a board-only card?
**Finding:** Board cards carry a `status_id` that is joined to
`tracker_vocabularies` (`work-item-response.ts:29`). My Work applies
`statusGroupExpression()` to both sources, and its `scope=active` keeps every
group except 2 and 3 (so the catch-all group 4 counts as open).
**Implication:** One shared definition of "open" and "started" for Board and
Tracker. No new status logic is needed.

**Question 2:** What fraction of open, assigned items have a date?
**Finding:** Unresolved. The local Camel database was not running, and seed data
would not be representative anyway. The user approved a read-only aggregate
query on prod, but the prod SSH host was unreachable (connection timed out,
probably needs VPN). The query is in the appendix below: it counts open assigned
items per source, how many have a start, end or due date, how many have a
project, plus open unassigned items and workspace member counts.
**Implication:** Whether a date-based week view is viable cannot be known yet.
The recommended direction must work when dates are sparse.

**Question 3:** Is there an existing per-person capacity?
**Finding:** No. `wip_limit` lives on `columns` only.
**Implication:** "Over" needs a new, lightweight concept, or v1 shows no
"over" state at all.

---

## Approach Directions

### Direction A: Status snapshot
One row per workspace member. The bar shows that person's open items stacked by
project, with started items emphasized and the label `N open · M in progress`.
"Over" means started items exceed a per-person WIP cap. Clicking a row opens
that person's items. No dates are involved.
+ Works whatever the date coverage is. Reuses My Work's query and status rule.
No new input from users.
− Not "this week". It shows now, and does not match the reference's day dots.

### Direction B: Week window
One row per member with Mon–Fri day dots and a bar of the items scheduled this
week (start–end range or due date), stacked by project, with an
`unscheduled N` badge. "This week / Next week" toggle.
+ Closest to the reference. Answers "who is free on Thursday?"
− Depends entirely on dates being filled in. With low coverage it looks empty
and repeats the Calendar failure. It also needs a rule for multi-day ranges.

### Direction C: Snapshot first, week dots as a layer
Direction A is the base of each row. Day dots appear only for dated items, and
undated ones show as a count. The week layer can be turned on later, or
automatically above a coverage threshold.
+ Useful from day one, and grows toward the reference without a rewrite.
− Two signals in one row need careful visual design to stay calm and readable.

---

## Open Questions for pocket-grinding
- [ ] **Date coverage on prod:** run the prepared read-only query once prod is
  reachable (VPN). This decides whether the week layer in Direction C is worth
  building in v1.
- [ ] **"Over" in v1:** use a single workspace-level cap on started items per
  person (a setting with a default), use per-person caps, or show no "over"
  state in v1?
- [ ] **Which items count as load:** "started" only, or "backlog/todo + started"
  with started emphasized? Does an unassigned open item appear (for example as
  an "Unassigned" row)?
- [ ] **Rows:** every workspace member, or only members with open items? How
  are they ordered (most loaded first)?
- [ ] **Drill-down target:** a drawer inside the Dashboard, or a link to My Work
  filtered by assignee (My Work has no "other user" filter today)?
- [ ] **Dashboard scope:** the Dashboard is per workspace and its metrics come
  from `useBoard()`. Does the workload section belong there too, or does it
  need its own data hook and endpoint (`modules/workload`)?
- [ ] **Bucket for cards with no project:** label it "Board", or use the board
  or column name?
- [ ] **Real-time:** refresh through SSE on card or assignee events, or load
  once per Dashboard visit?
- [ ] **GGF:** accept that the section shows one project per workspace for them
  until the workspace-as-project issue is resolved?

---

## Recommended Direction
Direction C, building Direction A (status snapshot) now and adding the week
layer only after prod date coverage is measured. The status snapshot is the
only signal that holds up when dates are missing. The week layer can follow
without a rewrite once coverage justifies it.

---

## Handoff Context (for pocket-grinding)
When pocket-grinding reads this doc:
- Start with this problem statement (Phase 1 context).
- Use Direction C, A first, as the working hypothesis for Phase 5 Design
  Proposals.
- Treat the open questions above as Phase 3 Discovery targets.
- Do NOT treat the approach directions as final architecture. Validate them
  through GWT first.
- Load `docs/pocket/rule/creative-brief.md` before any UI decision.

---

## Appendix: prod date-coverage query (read-only)

Run on the prod host. The `PGOPTIONS` setting forces a read-only transaction.
The SQL returns counts only, no item content. "Open" matches My Work's
`scope=active` (status group NOT IN completed, canceled).

```bash
ssh camel-ggf 'docker exec -i -e PGOPTIONS="-c default_transaction_read_only=on" camel-db \
  sh -c '"'"'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -P pager=off'"'"'' < coverage.sql
```

`coverage.sql`:

```sql
WITH status_group AS (
  SELECT id,
    CASE
      WHEN category = 'backlog' THEN 0
      WHEN category = 'started' THEN 1
      WHEN category = 'completed' THEN 2
      WHEN category = 'canceled' THEN 3
      WHEN category IS NULL AND slot IN ('backlog', 'todo') THEN 0
      WHEN category IS NULL AND slot = 'in_progress' THEN 1
      WHEN category IS NULL AND slot = 'done' THEN 2
      WHEN category IS NULL AND slot = 'canceled' THEN 3
      ELSE 4
    END AS grp
  FROM tracker_vocabularies
),
open_items AS (
  SELECT c.*, sg.grp
  FROM cards c
  JOIN status_group sg ON sg.id = c.status_id
  WHERE c.deleted_at IS NULL AND sg.grp NOT IN (2, 3)
),
open_assigned AS (
  SELECT DISTINCT o.id, o.column_id, o.start_date, o.end_date, o.due_date,
    o.project_id, o.grp
  FROM open_items o
  JOIN card_assignees ca ON ca.card_id = o.id
)
SELECT CASE WHEN column_id IS NULL THEN 'tracker' ELSE 'board' END AS src,
  count(*) AS open_assigned,
  count(*) FILTER (WHERE grp = 1) AS started,
  count(*) FILTER (WHERE start_date IS NOT NULL OR end_date IS NOT NULL
                     OR due_date IS NOT NULL) AS any_date,
  count(*) FILTER (WHERE due_date IS NOT NULL) AS due,
  count(*) FILTER (WHERE start_date IS NOT NULL AND end_date IS NOT NULL) AS start_end,
  count(*) FILTER (WHERE project_id IS NOT NULL) AS in_project
FROM open_assigned
GROUP BY 1;

SELECT count(*) AS open_unassigned
FROM open_items o
WHERE NOT EXISTS (SELECT 1 FROM card_assignees ca WHERE ca.card_id = o.id);

SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY n) AS median_members,
  max(n) AS max_members, count(*) AS workspaces
FROM (SELECT workspace_id, count(*) AS n FROM workspace_members GROUP BY 1) t;
```
