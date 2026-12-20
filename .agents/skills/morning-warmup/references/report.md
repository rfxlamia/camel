# Warmup Report

Write the report in the user's language. Issue titles stay as they are. Keep it short enough to read over coffee: one line per item, details only where a decision is needed.

## Template

```markdown
# Warmup YYYY-MM-DD

**main CI:** green | red (P1) — <workflow, run title, url>

## Pull requests
| PR | Title | Result |
|---|---|---|
| #371 | fix(messages): ... | commented: 1 blocking, 2 nits |
| #367 | feat(messages): ... | reviewed, no new commits |
| #365 | wip: ... | draft, not reviewed |
| #341 | ... | security finding withheld (details below, not on GitHub) |

## Triage
| Issue | Labels added / removed | Status | Size → route |
|---|---|---|---|
| #370 | +bug +P2 +ready | ready | S → pocketto:hotfix |

Checked, no change: #347, #321
Priority changes proposed (not applied): #362 P2 → P1, because ...
Pending triage (over the 15-issue limit): #301, #298

## Issue splits
- #410 → created #421 (ready), reused #399, created #422 (blocked by #421)
- #411 → pending approval, no changes
- #412 → partial, #423 created but linking failed. Resume with #423.

## 1. Quick wins
- #370 <title> — S, ready. <why it is quick>

## 2. Bugs
- #369 <title> — P2, M, root cause known → pocketto:hotfix-in-loop
- #352 <title> — P2, root cause unknown → pocketto:bug-hunting

## 3. Other ready work
- #362 <title> — P2, L → pocketto:pocket-grinding

## 4. Decisions and clarifications
- #360 <title> — needs-decision: <the exact question, with the options>
- #358 <title> — question: <what is missing>

## 5. Close as not planned
- #312 <title> — <reason>. Evidence: <merged PR, commit, removed code or duplicate #M>

## Today's plan
1. #370 → pocketto:hotfix (quick win, unblocks ...)
2. #369 → pocketto:hotfix
3. Decide #360
```

## Buckets and precedence

Omit the split section when empty. Separate proposed titles from confirmed issue numbers. Show remaining scope and failed operations for incomplete splits.

Keep tracking parents and pending split proposals out of execution buckets and today's implementation plan, even for P1 or bug labels. Surface unresolved questions in bucket 4. Rank verified children individually, excluding blocked or untriaged work from the plan.

For each remaining open issue, use at most one bucket. Check the buckets in this order and stop at the first that matches:

| Order | Bucket | Matches |
|---|---|---|
| 1st | 5. Close as not planned | A stale-check close verdict, or no product benefit with a stated reason (below). Never a P1 issue, and never one with an open PR |
| 2nd | 4. Decisions and clarifications | Status `needs-decision` or `question` |
| 3rd | 1. Quick wins | Status `ready`, size S, no `schema` or `seam` flag, and not a bug with unknown root cause |
| 4th | 2. Bugs | Label `bug` and status `ready` or none; sort P1 → P3, then oldest first |
| 5th | 3. Other ready work | Status `ready` and not matched above: size M or L, or size S with a `schema` or `seam` flag; sort by priority |

Issues that match none (`blocked`, including blocked bugs, `epic`, umbrella, or pending triage) go on one line at the end: "Not actionable today: #347 (blocked by #349), #321 (umbrella)". Empty buckets say "none".

## Choosing today's plan

- A red `main` CI or a P1 issue comes first.
- Then quick wins, at most two, preferring ones that unblock other issues.
- Then one bug or one item from "Other ready work", not both.
- At most four items in total.
- A decision the user can make in a minute may be a plan item; name it.
- Never plan an issue with an open PR; list the PR instead.
- Use the route from the issue's latest triage comment.

## "No product benefit" needs a reason

Tie the reason to the product direction in `docs/pocket/rule/creative-brief.md` and the shipped feature set, for example: duplicates an existing feature, serves a view the user already rejected, or fixes code that no longer exists. Without such a reason, the issue belongs in bucket 4 as a question, not bucket 5.
