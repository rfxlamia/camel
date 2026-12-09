# Hotfix Loop — #236: my-work-badge

- Issue: https://github.com/rfxlamia/camel/issues/236
- Branch: t3/fc41b4c2
- Baseline SHA: e6ebf02bdddfcaab751a982fa002391682f6665c
- Education: implement-by-agent (no Pocket Education heading)
- Sync: off
- Pacing: batch through PR; user authorization relayed by parent: "ya lanjutkan secara otonom sampai PR dibuat"
- Freeze: 2026-12-08; source issue body and parent-approved normalization.
- Shared requirements: casual-lite copy, no emoji, plain errors; recordActivity for mutations changing work items. Preferences and ephemeral presence do not change work items.
- Scope exclusions: avatars, nudge; PR Refs #236 only.

## Acceptance Criteria (frozen 2026-12-08)

| AC | Statement | Status | Evidence |
|---|---|---|---|
| AC3 | Nav badge counts all active tasks assigned to current user across accessible workspaces independent of My Work page filters and updates after task changes. | PASS | Count > page size, accessible workspace/user scope, status/assignment/membership changes; shared provider refresh tests and full suite |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C5 | My Work badge | AC3 | AC3 | DONE | 079eb635d72a2855e3f00fd9f0db57c57f00ec12 |

## Log

- Setup: baseline clean; seven chunks established before implementation. No new chunks.

## Amendments

None.

### C5 reviewed plan (round 1, APPROVED, 0 CRITICAL)

- Tambahkan count query pada modul `my-work` yang menghitung seluruh task non-deleted yang assigned ke pengguna terautentikasi dan memiliki membership aktif, tanpa cursor atau filter halaman.
- Gunakan ekspresi status aktif My Work yang sudah ada untuk kedua sumber task; expose `GET /my-work/count` melalui router yang sudah memeriksa auth.
- Tambahkan badge count di nav desktop/mobile pada kedua mode, dengan request khusus yang tidak membaca query atau state filter halaman My Work.
- Refresh melalui event card/tracker, bus mutation My Work yang sudah ada, reconnect, perubahan membership, focus window, dan polling terbatas untuk perubahan workspace lain; buang respons lama serta snapshot gagal.
- Tulis test sebelum implementasi untuk count lebih dari satu halaman, lintas workspace/pengguna, completed/canceled/deleted, perubahan task, filter independen, dan stale response; jalankan targeted test serta suite penuh sebelum commit C5.

Warnings accepted: status kind predicate, distinct membership/assignee joins; a single shared provider for desktop/mobile; fixed-window 150ms refresh (never extended by later events), poll 15s for other workspaces; test every refresh seam; normalize PG count to nonnegative safe number; reject unauthenticated count and ignore arbitrary filters. Context7 Kysely 0.29.2 unavailable; closest indexed 0.29.6 documents count/raw select and execution APIs.

### C5 verification on 079eb635d72a2855e3f00fd9f0db57c57f00ec12

Node 22.23.4; test-only local PostgreSQL configuration. No new chunks.

Command: `npm run test` (exit 0); full output: `evidence/issue-236/c5-full.log`

```text
# pass 36
# fail 0
 Test Files  154 passed | 82 skipped (236)
      Tests  1547 passed | 448 skipped (1995)
 Test Files  160 passed (160)
      Tests  1518 passed (1518)
# pass 156
# fail 0
```

Command: `RUN_INTEGRATION=1 npm run test --workspace=server -- <chunk integration paths>` (exit 0); full output: `evidence/issue-236/c5-server.log`

```text
 Test Files  2 passed (2)
      Tests  4 passed (4)
```

Command: `npm run test --workspace=client -- <chunk test paths>` (exit 0); full output: `evidence/issue-236/c5-client.log`

```text
 Test Files  3 passed (3)
      Tests  48 passed (48)
```

Command: `npm run typecheck` (exit 0); full output: `evidence/issue-236/c5-typecheck.log`

```text
> camel-kanban@0.1.0 typecheck
> npm run typecheck --workspace=server && npm run typecheck --workspace=client
> @camel/server@0.1.0 typecheck
> tsc --noEmit
> @camel/client@0.1.0 typecheck
> tsc --noEmit
```

Command: `make check` (exit 0); full output: `evidence/issue-236/c5-check.log`

```text
Checked 1113 files in 649ms. No fixes applied.
Work item mutation routing check passed.
Event write routing check passed.
Feature module check passed.
```

AC3 PASS; re-verify on final HEAD. Server targeted: src/modules/my-work/my-work-count.integration.test.ts src/modules/my-work/my-work-query.search.test.ts. Client targeted: src/features/my-work/MyWorkCount.test.tsx src/layout/sidebar/Sidebar.test.tsx src/layout/AppLayout.test.tsx. Fixed-window 150ms refresh, all-workspace fallback poll 15s.

### Final HEAD re-verification: 85ded63c6aaf73120a4896e35c8ba74955d166e6

Node 22.23.4, local test PostgreSQL only. Full raw logs retained in `evidence/issue-236/final-*.log`. Tests create/drop isolated scratch schemas. No browser multi-user end-to-end smoke claimed.

Command: `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/starred/starred.integration.test.ts src/modules/search/search.integration.test.ts src/modules/my-work/my-work-count.integration.test.ts src/realtime/card-editing.test.ts src/realtime/card-editing.integration.test.ts src/realtime.test.ts src/db/apply-schema.integration.test.ts` (exit 0)

```text
 Test Files  7 passed (7)
      Tests  35 passed (35)
```

Command: `npm run test --workspace=client -- src/features/starred/Starred.test.tsx src/shared/StarredTaskControls.test.tsx src/features/search/GlobalSearch.test.tsx src/features/my-work/MyWorkCount.test.tsx src/features/board/CardEditingPresence.test.tsx` (exit 0)

```text
 Test Files  5 passed (5)
      Tests  25 passed (25)
```

Command: `npm run test` (exit 0)

```text
# pass 36
# fail 0
 Test Files  155 passed | 83 skipped (238)
      Tests  1554 passed | 451 skipped (2005)
 Test Files  161 passed (161)
      Tests  1528 passed (1528)
# pass 156
# fail 0
```

Command: `npm run typecheck` (exit 0)

```text
> camel-kanban@0.1.0 typecheck
> npm run typecheck --workspace=server && npm run typecheck --workspace=client
> @camel/server@0.1.0 typecheck
> tsc --noEmit
> @camel/client@0.1.0 typecheck
> tsc --noEmit
```

Command: `npm run build` (exit 0)

```text
✓ built in 5.65s
```

Command: `make check` (exit 0)

```text
Checked 1125 files in 581ms. No fixes applied.
Work item mutation routing check passed.
Event write routing check passed.
Feature module check passed.
```

Command: `npm run check:key-collisions --workspace=server` (exit 0)

```text
{"event":"work_item_key_collision_check","status":"ok","count":0}
```

### Independent final acceptance audit

Fresh-context read-only auditor reviewed the complete baseline..85ded63c6aaf73120a4896e35c8ba74955d166e6 diff, fresh final-HEAD outputs, and all commit bodies. AC1 MET; AC2 MET; AC3 MET; AC4 MET. Initial P1 ListView picker omission corrected within reviewed C7 scope and confirmed closed. No additional concrete regression found. All seven commit bodies use refs #236 without closing keywords.

Evidence limits: PostgreSQL scratch schemas, DOM tests, mocked Redis multi-instance/time; no browser E2E or real Redis smoke claimed. Other-workspace badge updates may take the 15-second fallback interval.

```text
AUDIT: PASS
```

All seven recorded chunk SHAs verified ancestors of HEAD. Tracked tree clean; four local ledgers intentionally not committed. PR uses Refs #236 because other epic features remain separate.

### Parent checkout integration — 2026-12-08

User: "jangan push dari worktree t3. merge dulu ke main local dan buat pr dari sana". Delegated push cancelled. Integrated audited feature HEAD 85ded63c with origin/main b5086cf6 into local main 251ce25e; retained both UserAvatar and editing lease imports in ListView. PR branch feat/236-navigation-presence created from local main in /Users/rfxlamia/project/camel. Original seven chunk commits retained. Root typecheck, make check and build passed. Root full suite re-run uses ANTHROPIC_THINKING_ENABLED=true to avoid local development .env disabling test-default thinking. Local database migration applied successfully.

Final merged HEAD 251ce25e verification: npm run test exit 0 — server 1588 passed/455 skipped, client 1548 passed, root guards 36 passed, feature-module guards 156 passed. npm run typecheck, make check, npm run build, git diff --check exit 0. Full output logs: /tmp/camel-236-root-tests.log, /tmp/camel-236-root-typecheck.log, /tmp/camel-236-root-check.log, /tmp/camel-236-root-build.log.

Published from primary checkout: https://github.com/rfxlamia/camel/pull/248, branch feat/236-navigation-presence, head 251ce25e4598137f718f25ec73222898c9e3aa59. Pre-push hook passed with Git environment isolated from fixture repos. Temporary hook override removed. Local main remains at same merge HEAD; remote main was not pushed.
