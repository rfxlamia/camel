# ADR: Work items live in one table

**Date:** 2026-12-13
**Status:** accepted
**Supersedes:** [2026-09-board-tracker-dual-table.md](./2026-09-board-tracker-dual-table.md)
**Issues:** [#203](https://github.com/rfxlamia/camel/issues/203) · [#211](https://github.com/rfxlamia/camel/issues/211) · [#103](https://github.com/rfxlamia/camel/issues/103)
**Spec:** [single-table-merge.md](../spec/2026-10-06-work-items-single-table/single-table-merge.md)

## Context

The September ADR kept board cards in `cards` and Tracker items in `tracker_items`, merged at read time, and wrapped the seam in detection gates (key-collision cron, mutation-routing guard, p95 latency warning, a 2027 revisit reminder). Issue #203 replaced that with one table. Production cut over on 2026-10-08: every `tracker_items` row was copied into `cards` with `column_id NULL`, and writes to the old tables were blocked by a trigger.

The contract step that was meant to follow two weeks later (drop the old tables, remove the shim) waited until 2026-12-13. Before removing anything we re-read production (read-only):

- 180 of 180 `tracker_items` rows point at a card with the same key in the same workspace.
- 449 of 449 item events and 81 of 81 item-less project/phase events have a `card_events` copy; 12 of 12 labels and 93 of 93 assignees have their `card_labels` / `card_assignees` copies.
- No row reached any old table after the cutover, and no workspace has a duplicate key or a counter below its highest key.

## Decision

**All work items are rows of `cards`.** A row with `column_id IS NULL` is a Tracker item; a row with a column is a board card. Both draw keys from `workspaces.tracker_key_counter`, and `uq_cards_workspace_key` enforces one `(workspace_id, key_number)` per workspace, soft-deleted rows included. Events live in `card_events`, labels in `card_labels`, assignees in `card_assignees`.

**The legacy tables are dropped by a guarded block in `schema.sql`.** On every migration run the block returns at once when `tracker_items` does not exist, which is the case for every fresh database. When the legacy tables do exist, it drops `tracker_items`, `tracker_item_labels`, `tracker_item_assignees`, `tracker_events` and the trigger function only if every legacy item points at an existing card in the same workspace and every legacy event has its `card_events` copy. Otherwise the migration raises `work-item-contract: unmigrated tracker rows` and the whole transaction rolls back, so the server does not start and nothing is lost. Labels and assignees are not re-checked there because users may legitimately edit them on the merged cards; their parity was verified by hand before this shipped. The drop uses no `CASCADE`, so an unknown dependent fails loudly instead of disappearing.

**The table keeps the name `cards`.** The original plan renamed it to `work_items`. That touches roughly 130 server files and every raw SQL string for no change a user can see, and the HTTP paths (`/cards/:id`, `/work-items/:key`) would stay as they are anyway. We decided against it on 2026-12-13. Revisit only if a new feature makes the name actively misleading.

**Shared edits use the item key (#664, increment 3).** The client calls `PATCH /work-items/:key` for both Board and column-less items. Board field edits share the writer behind the numeric `PATCH /cards/:id` alias. Board status changes still apply column rules. The client no longer selects the PATCH endpoint by `source`, so the mutation-routing guard was retired. Increment 5 removed the temporary `source` alias. Board membership follows `columnId != null`. My Work identifies tasks by workspace and key. Existing filter and detail URLs remain valid.

**The 100 ms p95 gate is retired, knowingly breached.** On 2026-12-13 production reported p95 116–131 ms for `GET /work-items` (p50 about 21 ms, about 139 samples), above the September threshold. That threshold existed to decide whether a table merge was worth doing; the merge is done, so it no longer triggers anything. The 15-minute threshold warning is removed. The per-request `work_items_list_slow` log and the latency snapshot in the internal `/health` payload stay. The larger cost we know of is the Tracker list refetching the whole workspace on every `card.*` event, tracked in [#302](https://github.com/rfxlamia/camel/issues/302).

## What was removed

- Key-collision check (`check:key-collisions`, `core/work-item-debt.ts`), its nightly workflow, the host cron example and `deploy/DEBT-CHECKS.md`. The cron was never installed on the production host.
- The 2027-09-01 ADR revisit workflow.
- `recordTrackerActivity` and its event-write allowlist entry; only `recordActivity` writes `card_events`.
- The legacy `tracker_items` response shim, the `tracker_item_assignees` loader and the tracker-wins dedupe in My Work.
- One-shot cutover tooling (`cutover-snapshot` script and preconditions, compile-only tracker contract smoke file), `work-item-merge.sql`, `work-item-merge-guard.sql` and the `WORK_ITEM_MERGE` switch.
- Kysely types for the four legacy tables.

## Consequences

- New work-item features write to `cards` only; a query against a legacy table now fails typecheck (Kysely) or at runtime (raw SQL).
- A database that still holds unmigrated tracker data cannot be upgraded past this change. Restore the pre-merge backup and run the October 2026 merge first.
- Once the drop has run in production, the only way back is restoring the dump taken right before that deploy.

## References

- Tests: `server/src/db/work-item-contract.integration.test.ts` (fresh schema, idempotency, guarded drop and refusals)
- Plan history: [2026-10-06-work-items-single-table](../plans/2026-10-06-work-items-single-table/) (T20–T22 replaced by the hotfix loop for #211; T22 rename skipped)
