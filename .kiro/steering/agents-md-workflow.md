---
inclusion: always
---

# Following the AGENTS.md workflow in Kiro

`AGENTS.md` at the repo root is the source of truth for this project. Kiro loads it automatically. Follow it as written. This file only maps Claude Code terms used there to Kiro equivalents.

## Skills

- `pocketto:<name>` in AGENTS.md is the skill `<name>` in `.kiro/skills/` (for example `pocketto:hotfix` is `skill::hotfix`). Load it with `load_resource` before doing the work it covers.
- Pocketto skills copied from plugin `pocketto` 4.2.3: hotfix, hotfix-in-loop, bug-hunting, pocket-* and others. For PRs use the global `create-pull-request` skill (`pocketto:create-pr` is not copied). `validate-plan` comes from the global skill set.
- Project skills (`db-migration`, `test-runner`, `camel-server`, `issue-triage`, `morning-warmup`, `merge-pr`, and others) live in `.agents/skills/`. `ardia` is a global skill.

## Subagents and the advisor

- An independent reviewer in AGENTS.md is `invoke_sub_agent`. Use `semantic_reviewer` for diff review. Use `general-task-execution` for bug-hunt and other tasks. Put the full task and constraints in the prompt, because the subagent shares no context.
- "Ask the advisor" has no Kiro equivalent. Where AGENTS.md says "the advisor (or an independent reviewer when no advisor exists)", use the reviewer subagent.
- Subagent prompts that must be read-only (proactive bug hunt) must say so explicitly: no edits to tracked files, no integration tests, migrations or seeds on the shared database.

## Unchanged rules

- Commands such as `make test-gate`, `make check`, `make wt-new`, `gh pr create --body-file`, and the Ardia browser rules apply as written.
- Security findings go to the user in the session only, never to GitHub.
