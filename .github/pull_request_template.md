## What

<!-- What this PR delivers, in one to three sentences. -->

## Why

<!-- The problem it solves. Link the tracking issue: `closes #N` (final PR for the issue) or `refs #N` (one slice of it). -->

Closes #

## How to Test

<!-- Steps a reviewer can follow, and the commands you ran with their result. -->

- [ ] `make check`
- [ ] Focused tests: `make test-focused WORKSPACE=... FILE=...`
- [ ] `make test-gate` (once before opening the PR; not needed when only `*.md` files change)

## Checklist

- [ ] Every acceptance criterion in the linked issue is met, or the remaining ones are listed above
- [ ] PR stays at 20 files or fewer
- [ ] UI change: follows the [creative brief](../docs/pocket/rule/creative-brief.md) and has before/after screenshots
- [ ] Schema change: written with the `db-migration` skill and applied with `make db-migrate` on an own-DB worktree
- [ ] Board/tracker seam files: ADR [work items single table](../docs/pocket/adr/2026-12-work-items-single-table.md) has been read
- [ ] Needs a production check after merge (deploy and verify on camel-ggf)

<!-- Delete checklist lines that do not apply. -->
