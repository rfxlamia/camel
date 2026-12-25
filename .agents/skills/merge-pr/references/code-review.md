# Code Review

One review per PR asks: **is this code fit to live on `main`?** The audit checks the criteria and the bug hunt checks behaviour. Neither checks this.

## When and who

- `hotfix-in-loop`: dispatch an independent reviewer in close-out step 3, at the same time as the bug hunt and on the same commit. It is not the auditor or the bug hunter.
- `hotfix`: no extra reviewer. Add the checklist below to the prompt of the step 2 reviewer, who already reads the final diff.
- Skip it when the branch changes only Markdown files.

## Reviewer prompt

```
You did not write this code. Review `git diff origin/main...HEAD` in <worktree>.
Read AGENTS.md and the files around each change. Read-only: no edits, commits,
integration tests, migrations or seeds.

Look for:
1. Logic duplicated between chunks, or that an existing helper already covers.
2. Repo rules the guards cannot see: a mutation and its recordActivity() in one
   transaction, version checks with 409, module boundaries, optimistic updates
   that roll back.
3. Dead code, needless abstraction, and changes outside the issue's scope.
4. Tests that would still pass if the feature were broken.

Skip formatting, lint, naming taste, unmet criteria and general bug hunting.

For each finding return: BLOCKING or NOTE, file:line, the concrete cost of
leaving it, and the smallest fix. BLOCKING needs evidence and a real cost to
behaviour, data or later work. Everything else is a NOTE. Report security
findings separately, marked SECURITY.
End with: REVIEW: PASS (no BLOCKING) or REVIEW: FAIL.
```

## Handling findings

1. Check each BLOCKING finding against the code. You may dismiss it only when the code or a command shows its claim is false. Record that proof in the ledger or PR body. If you only disagree ("a matter of taste"), send your reason to the reviewer once: the reviewer withdraws the finding, or you fix it.
2. Fix confirmed ones together with the proven bug-hunt findings, as one hardening chunk or hotfix cycle, then restart the close-out at step 1.
3. Send only the fix diff back to a reviewer to confirm the findings are gone. Do not repeat the full review. A finding still blocking after three rounds means `BLOCKED`.
4. List NOTEs in the PR body. They do not block. If you fix one after the audit, that is a code change: restart at step 1.
5. A SECURITY finding goes to the user in the session only.
