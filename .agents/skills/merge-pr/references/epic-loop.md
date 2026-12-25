# Epic Loop

Use this when the user asks you to work through an epic such as #238. A request for one issue or one PR does not start it. Each child is one issue, normally one PR.

## 1. Read the tree

```bash
gh issue view <E> --json body,state
gh api graphql -F n=<E> -f query='query($n:Int!){repository(owner:"rfxlamia",name:"camel"){issue(number:$n){
  subIssues(first:100){nodes{number title state labels(first:20){nodes{name}}
    subIssues(first:100){nodes{number title state labels(first:20){nodes{name}}}}}}}}}'
```

A child can have children (#464 holds #475 to #478). Work on the leaves. If a third level exists, query it too.

## 2. Update the checklist

After each merge, compare the epic's checklist with the issue states:

- Tick `- [ ] #N` only when `gh issue view <N> --json state` says `CLOSED`.
- A merged PR with `Refs #N` does not finish `#N`. Leave it open.
- A parent such as #464 stays open while a leaf is open. When all its leaves are closed, check its own criteria. If they are met, propose closing it to the user.

Read the body again right before the edit, change only the checkbox characters, and write it back with `gh issue edit <E> --body-file <file>`. Other agents may have edited it. Never reword the epic or close it.

## 3. Pick the next child

Follow the order in the epic's Delivery section, including "in this order" groups. A child is ready when all of these hold:

- It is open and not labelled `needs-decision`, `blocked`, `question` or `epic`.
- Everything it depends on is closed.
- Nobody else works on it: no open PR mentions it (`gh pr list --search "<N> in:title,body"`), and no worktree or branch carries its number (`git worktree list`, `git branch -a --list "*<N>*"`). Branches and worktrees of merged PRs do not count, including PRs that said `Refs #<N>`.
- It has acceptance criteria. If not, run `issue-triage` on it first.

If the child you just merged is only partly done, its remaining criteria come first, unless they wait on the user.

Skip a child that is not ready and record why. Never decide a `needs-decision` question yourself. If the label looks outdated, show the user the text that answers it and ask.

## 4. Deliver it

1. From the main checkout: `make wt-new SLUG=<N>-<slug> BRANCH=<type>/<N>-<slug>`. Add `OWN_DB=1` only when the child changes the schema.
2. Take the route from the issue's triage comment: `pocketto:hotfix` for S, `pocketto:hotfix-in-loop` for M. An L child (`pocket-plan`) goes through `pocketto:pocket-grinding`, which needs the user's answers. Ask, and take another ready child meanwhile.
3. Close out as `AGENTS.md` describes, open the PR, then run `merge-pr` from step 1.

Merge one child at a time. While CI runs on a PR or on `main`, you may code one independent child.

## 5. Stop

Stop and report when:

- `main` is red after one rerun.
- A child is `BLOCKED`. Do not go around it to keep moving.
- No child is ready.
- A step 1 approval is pending and no other child is ready.

When every child is closed, check the epic's own criteria and propose closing it. The user closes it.

Report the children merged with their PRs, the children skipped with the reason, the approvals you need, and the state of `main`. For a new session, use the `handoff` skill and list the PRs this run opened, because ownership in step 1 depends on that list.
