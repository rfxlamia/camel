# Split an issue into shippable outcomes

## Decide whether to split

Use the [triage rubric](../../issue-triage/references/rubric.md) against the full issue, discussion, linked work and code on `origin/main`. Include newly triaged issues and previously classified trackers. Leave pending triage to Step 3.

- Never split an L issue: it is delivered in increments inside the same issue (see Before the loop in `AGENTS.md`). Split an epic or umbrella when it contains at least two distinct outcomes that can ship and be verified separately. Respect explicit timing such as "split when work starts" on an umbrella.
- Keep a single large outcome on its existing route. File count alone does not justify a split. Keep implementation steps and tests with their outcome. For example, CSV export and CSV import may ship separately. The export endpoint, download button and export tests belong together.
- Skip close candidates, active implementation PRs and security issues. Route unknown bug causes to bug hunting first. Put missing information and unresolved product choices in bucket 4 with the exact question.

## Prepare a private proposal

Read all existing sub-issues with paginated `gh api`. Search open and closed issues with `gh issue list --state all --search "<outcome keywords>"` for each slice, including references to the parent. Compare acceptance criteria and merged work, including issues outside the Step 1 snapshot. Reuse matches. Never reopen, reparent or duplicate work. Investigate ambiguous overlap before proposing writes.

Map every parent requirement to one slice, existing issue, delivered change or explicit gap. Skip fully covered parents with no missing links or triage. For partial splits, include unlinked issues found by their parent reference and propose only missing operations. Aim for S or M per child. Apply the rubric separately to each. At least one unfinished outcome must be runnable now for a new split. List prerequisites in dependency order and resolve cycles before proceeding.

Show the following in the session for each parent, with English text for proposed GitHub content.

- Parent number, rationale, coverage, remaining gaps and exact parent label/comment changes.
- For each outcome, the action (create, link existing, already linked or already delivered), issue number if known, action-oriented title, problem, impact, scope boundaries and verified paths.
- Testable acceptance checklist, verification steps, applicable bug evidence, dependencies, status, priority rationale, type, area, size, flags and execution route.

Ask whether to apply this exact breakdown for **#N**. Wait for an explicit yes naming or unambiguously answering that parent. A skip, refusal or silence authorizes no split writes. Show revisions for fresh approval. Never publish a proposal as part of routine triage.

## Apply only the approved breakdown

1. Recheck the parent, discussion, existing children and duplicate search before writing. Stop for renewed approval if scope or proposed actions changed. Use one writer per parent.
2. In dependency order, create only missing issues with `gh issue create --repo rfxlamia/camel --title "<title>" --body-file <scratchpad-file>` and approved labels. Include `Parent: #N`, problem, impact, boundaries, paths, acceptance checklist, verification and real blocker numbers in the body. Avoid closing keywords. Record each returned URL immediately.
3. For each approved missing link, read the child's numeric database `id` via `gh api repos/rfxlamia/camel/issues/M --jq .id`. POST it as integer `sub_issue_id` to `repos/rfxlamia/camel/issues/N/sub_issues` via `gh api`. Never replace an existing parent. Verify membership by reading the sub-issues again.
4. Use Step 3 labels and the standard triage comment for each new child. Mark dependent work `blocked by #M` until resolved. Reuse existing triage where accurate. The 15-issue Step 3 limit applies to the existing backlog. Triage newly created children immediately as part of creation. Never recursively split new children in this run.
5. Once coverage and links are verified, leave the parent open as a tracker. Remove execution status labels, preserve priority and do not add `epic`. Use one standard triage comment with `Status: umbrella`, the split route and a checklist linking the children. Combine with any pending parent triage update. Preserve this tracker status on later passes while the breakdown still applies.

On failure or an uncertain response, stop writes for that parent. Re-read GitHub before any retry. Report confirmed numbers, missing links, outstanding triage and uncreated scope. On a later run propose only the remaining operations for fresh approval, even if just one link remains. Never recreate a child after a failed link or repeat an unchanged comment.
