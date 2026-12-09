# Hotfix Loop — #236: global-search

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
| AC2 | Cmd+K/Ctrl+K or sidebar button opens palette searching tasks, projects and application navigation pages (not documents); keyboard selection Escape empty state working links and no unauthorized results. | PASS | Search integration and 57 client tests plus full suite; current-workspace entities and global app navigation |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C4 | Global search | AC2 | AC2 | DONE | ea5bda866dd1bdd8965c524cb39f7524c2565df3 |

## Log

- Setup: baseline clean; seven chunks established before implementation. No new chunks.

## Amendments

None.

### C4 reviewed plan (round 1, APPROVED, 0 CRITICAL)

- Ekstrak katalog target serta pembentuk link Starred ke kernel server agar pencarian memakai identitas task, key, dan predicate akses yang sama.
- Tambahkan endpoint pencarian dalam workspace aktif untuk task dan project non-deleted, dengan query terbatas, pencarian judul/key, parameter SQL, serta hasil yang tetap memerlukan membership.
- Tambahkan feature `search`: dialog native yang dibuka Cmd+K/Ctrl+K atau tombol sidebar, dengan scope workspace yang terlihat; halaman navigasi berasal dari daftar aplikasi, termasuk Focus bila diaktifkan.
- Lengkapi pilihan keyboard, Enter, Escape, pemulihan fokus, empty/loading/error state, link yang bekerja, dan pembuangan respons query atau workspace lama.
- Tulis test sebelum implementasi untuk akses, deleted target, wildcard/key, shortcut, keyboard, serta stale response; daftarkan feature map dan jalankan targeted test, typecheck, `make check`, serta suite penuh sebelum commit C4.

Warnings accepted: explicit role dialog only while open, consume Escape before page handlers; mobile closes menu and restores focus to main when trigger unmounts; hide stale snapshots during loading/errors; reject foreign canonical prefix; deterministic limit/literal wildcard; navigation pages remain available on entity request failure; re-run Starred integration. Entity scope explicitly current workspace, unlike cross-workspace AC3.

### C4 verification on ea5bda866dd1bdd8965c524cb39f7524c2565df3

Node 22.23.4; test-only local PostgreSQL configuration. No new chunks.

Command: `npm run test` (exit 0); full output: `evidence/issue-236/c4-full.log`

```text
# pass 36
# fail 0
 Test Files  154 passed | 81 skipped (235)
      Tests  1547 passed | 446 skipped (1993)
 Test Files  159 passed (159)
      Tests  1515 passed (1515)
# pass 156
# fail 0
```

Command: `RUN_INTEGRATION=1 npm run test --workspace=server -- <chunk integration paths>` (exit 0); full output: `evidence/issue-236/c4-server.log`

```text
 Test Files  3 passed (3)
      Tests  6 passed (6)
```

Command: `npm run test --workspace=client -- <chunk test paths>` (exit 0); full output: `evidence/issue-236/c4-client.log`

```text
 Test Files  5 passed (5)
      Tests  57 passed (57)
```

Command: `npm run typecheck` (exit 0); full output: `evidence/issue-236/c4-typecheck.log`

```text
> camel-kanban@0.1.0 typecheck
> npm run typecheck --workspace=server && npm run typecheck --workspace=client
> @camel/server@0.1.0 typecheck
> tsc --noEmit
> @camel/client@0.1.0 typecheck
> tsc --noEmit
```

Command: `make check` (exit 0); full output: `evidence/issue-236/c4-check.log`

```text
Checked 1107 files in 1067ms. No fixes applied.
Work item mutation routing check passed.
Event write routing check passed.
Feature module check passed.
```

C4 PASS; re-verify final HEAD. Focus route additionally requires an active session, matching its existing route guard; red test captured in /tmp/camel-236-c4-focus-red.log then passed. Targeted server: search/search.integration.test.ts starred/starred.integration.test.ts my-work/my-work-query.search.test.ts. Targeted client: features/search/GlobalSearch.test.tsx features/starred/Starred.test.tsx shared/StarredTaskControls.test.tsx layout/AppLayout.test.tsx layout/sidebar/Sidebar.test.tsx.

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
