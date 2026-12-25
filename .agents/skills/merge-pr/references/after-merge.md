# After the Merge

Run these in order once `gh pr view <N> --json state` says `MERGED`.

## 1. Update the main checkout

The main checkout is the first entry of `git worktree list`.

```bash
git -C <main-checkout> branch --show-current      # must print main
git -C <main-checkout> status --porcelain         # must be empty
git -C <main-checkout> pull --ff-only origin main
```

If it is on another branch or has changes, leave it alone: no stash, no commit, no checkout. Run `git fetch origin main`, tell the user, and go on. `make wt-new` branches from `origin/main`, so the loop does not need this pull.

After a successful pull, run in the main checkout:

- `npm ci` if the merge changed `package-lock.json`.
- `make db-migrate` if the gate reported a schema change. This updates the shared local database.

If the pull was skipped and the schema changed, run `make db-migrate` from the next worktree that contains `origin/main`.

## 2. Wait for CI on `main`

```bash
gh run list --branch main --workflow CI --commit <merge-commit> --json databaseId,status,conclusion
gh run watch <run-id> --exit-status
```

You may plan or code one independent child while this runs. Do not merge anything: a second push to `main` cancels this run.

## 3. Check the issues

Compare the issues that closed with the gate's `closes` line. If a wrong issue closed, tell the user. A PR that says `Refs #N` leaves `#N` open, and its remaining criteria are still work.

## 4. Remove the worktree

Only for the worktree this run created for this PR, and only when `main` is green:

```bash
make wt-rm SLUG=<slug>              # from the main checkout
make wt-rm SLUG=<slug> DROP_DB=1    # when this run created it with OWN_DB=1
```

If it refuses because of uncommitted files, report them. Never force it. The branch stays.

## When `main` is red

1. Read the failed log. Rerun the failed job once.
2. Green now: go on, and handle the flaky test under "File what you find" in `AGENTS.md`.
3. Red again: **stop the loop.** Merge nothing, even if the next PR is unrelated and green, and start no new child.
4. You may investigate read-only, or in a new worktree. Keep the merged PR's worktree.
5. Report the failing test, the log excerpt, whether the merged PR caused it, and one proposal: a fix, or a revert with its command (`git revert -m 1 <merge-commit>`). The user chooses. You may prepare the repair as a PR while you wait. Merging it needs the user's approval, because the gate's `main` line stays `FAIL` until it lands.
