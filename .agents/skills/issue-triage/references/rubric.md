# Triage Rubric

Score every check as **pass**, **missing** or **n/a**. An issue is `ready` only when no applicable check is missing and no product decision is open.

## Readiness checks

### All issues

| # | Check | Passes when |
|---|---|---|
| R1 | Problem | The issue says what is wrong or missing, in user or developer terms, not only the proposed solution. |
| R2 | Impact | It says who is affected and how often or how badly (every user, one workspace, CI only, a developer workflow). |
| R3 | Acceptance criteria | Each criterion can be checked by a test, a command or a browser step. "Works better" fails; "Given a board with 0 cards, when I open it, then the empty state shows" passes. |
| R4 | Scope edge | Out-of-scope items are stated, or the AC is narrow enough that scope is obvious. |
| R5 | Code located | You found the code the issue touches in this checkout, or confirmed the work is greenfield. Record the paths. |
| R6 | Not already done | No merged PR or commit on `origin/main` already delivers it. Check `closedByPullRequestsReferences` and `git log -S`. |
| R7 | Dependencies | Blocking issues, PRs or decisions are named, or there are none. |

### Bugs only

| # | Check | Passes when |
|---|---|---|
| B1 | Reproduction | Steps a stranger can follow, from a known starting state. |
| B2 | Environment | Local, a worktree, or production (`camel.ggfsystem.com` via `camel-ggf`). `camel.web.id` is decommissioned; a report naming it needs re-checking. |
| B3 | Signal | For API failures: method, path and status. For UI: screenshot or the visible error. For CI: the job and log excerpt. |
| B4 | Expected vs actual | Both are stated. |

### Conditional flags

These are not pass/fail. Record them because they change how the work runs.

| Flag | Set when | Consequence for the executor |
|---|---|---|
| `schema` | The work adds or changes tables, columns or indexes | `make wt-new ... OWN_DB=1`, `db-migration` skill |
| `ui` | The work changes anything rendered under `client/src/` | Load `docs/pocket/rule/creative-brief.md`; `make wt-dev`; screenshot in the PR |
| `seam` | The work touches tracker or unified edits | Route through `client/src/shared/workItemMutations.ts`; `make check` |
| `realtime` | The work changes SSE or Redis events | `card.*` events use their own registry; see `realtime-debug` skill |
| `prod` | The fix must be verified on production | Deploy to `camel.ggfsystem.com` (SSH alias `camel-ggf`) with the local, git-ignored deploy script after merge, then verify there |

## Status

| Status | Meaning | Label |
|---|---|---|
| `ready` | All applicable checks pass, size and route known | `ready` (remove `question` if present) |
| `needs-info` | One or more checks missing and the reporter or user must supply it | `question` |
| `needs-decision` | A product or architecture choice is open | `needs-decision`; say in the comment what decision and who owns it |
| `blocked` | Waits on another issue, PR or external change | `blocked`; name the blocker as `#M` in the comment |

Every triaged issue carries exactly one status label, except that `blocked` may sit next to `question` when the issue is also missing information. When a later pass changes the status, remove the old status label in the same `gh issue edit`. Umbrella issues carry no status label.

When R3 is missing but the rest is clear, draft the AC yourself in the triage comment and keep the status `needs-info` until the user accepts it.

## Size and route

Estimate from the verified code paths (R5), not from the title.

| Size | Signals | Route |
|---|---|---|
| **S** | One behaviour; about 1–5 files; no schema change; AC fits in 1–3 lines | `pocketto:hotfix` |
| **M** | AC is clear but has 4+ criteria or several vertical slices; or 6–20 files; or one schema change with a clear design | `pocketto:hotfix-in-loop` |
| **L** | Several features or surfaces; open design questions; cross-module changes; more than one PR | `pocketto:pocket-pitching` when the problem is unclear, `pocketto:pocket-grinding` when questions are open for the user, otherwise `pocketto:hotfix-in-loop`. It stays one issue, delivered in increments the user can see (see Before the loop in `AGENTS.md`) |
| epic | Already labelled `epic` | Split into sub-issues, one per shippable slice, each triaged on its own |
| umbrella | A checklist of independent follow-ups that says "split when work starts" (for example a perf follow-up list) | Treat as an epic without the label: triage the umbrella once, then triage each item when it is split out. Do not size the umbrella as a whole |

Overrides:

- A bug with unknown root cause routes to `pocketto:bug-hunting` first, whatever its size. Re-size after the root cause is confirmed.
- An issue whose spec already exists under `docs/pocket/spec/` skips pitching and grinding and routes to `pocketto:hotfix-in-loop` with that spec. Name the spec path in the triage comment.
- A size S item that carries `schema` or `seam` is at least M.
- A doc-only or config-only change stays S even when it touches many files.

## Priority

`P1`, `P2` and `P3` apply to every issue type.

| Priority | Use when |
|---|---|
| `P1` | Production is broken or data is at risk; a security issue; CI on `main` is red; a blocker for other planned work |
| `P2` | A real user-facing defect with a workaround; a planned feature for the current phase; tech debt that slows ongoing work |
| `P3` | Nice to have; polish; tech debt with no current pain; exploratory tooling |

Rules:

- Every issue with the `security` label is at least `P2`; exploitable on production makes it `P1`.
- Do not raise an existing priority silently. Show the old and new value and why.
- Prefer one `P1` at a time. If a sweep produces several, flag that to the user.

## Stale review

For `triage stale`, an issue is a candidate when it has no update for 30+ days, or when merged work may have overtaken it. Decide with evidence:

| Verdict | Evidence required |
|---|---|
| close (done) | Merged PR or commit that delivers the AC |
| close (obsolete) | The code, feature or environment no longer exists (for example `camel.web.id`) |
| merge into #M | Another open issue covers the same AC |
| refresh | Still valid, but paths, AC or context are out of date; list what changed |
| keep | Still valid and still accurate |

Closing still needs a per-issue confirmation from the user.
