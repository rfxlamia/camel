# Hotfix Loop — #236: starred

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
| AC1 | User can star/unstar boards projects tasks, persisted per user; sidebar list count and links obey access rights. | PASS | PostgreSQL persistence/access/link checks and UI control/count tests on 43a79e74; full suite exit 0 |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C1 | Starred boards | — | AC1 | DONE | 15fa6467df29161764ffbbe3c005e87a4c2ab4cd |
| C2 | Starred projects | — | AC1 | DONE | 569efc143b1d4b20fd3529a0a4eed263dbec70d6 |
| C3 | Starred tasks | AC1 | AC1 | DONE | 43a79e74ddf6b36d02c4502da73c1f96f6dc4b14 |

## Log

- Setup: baseline clean; seven chunks established before implementation. No new chunks.

## Amendments

None.

### C1 reviewed plan (round 1, APPROVED, 0 CRITICAL)

- Tambahkan tabel preferensi `user_stars` yang idempotent serta router modul `starred`; identitas board memakai workspace karena saat ini satu board berada di setiap workspace.
- Sediakan GET/PUT/DELETE per pengguna; cek keanggotaan pada setiap baca dan tulis, sehingga akses yang dicabut langsung menyembunyikan judul, link, dan count. Operasi ini hanya mengubah preferensi, bukan work item.
- Tambahkan provider, tombol star board, dan section Starred di sidebar; gunakan request boundary serta alur pergantian workspace yang sudah ada, dengan pending state dan error plain.
- Daftarkan modul pada feature map dan composition root, pertahankan batas 300 baris, tanpa menyentuh avatar atau nudge.
- Tulis test sebelum implementation untuk isolasi pengguna, idempotensi, akses dicabut, dan sidebar; verifikasi targeted test serta `npm run test` penuh dan simpan output di ledger sebelum commit `(refs #236)`.

Correction reviewed: list explicitly scoped to active workspace, caption "In this workspace". No switch needed. Warnings accepted: unique key/FKs, shared validators, stale request rejection and revoked-access clearing tests.

### C1 verification on 15fa6467df29161764ffbbe3c005e87a4c2ab4cd

- Node 22.23.4; DATABASE_URL points to local Docker PostgreSQL; ANTHROPIC_API_KEY=test. No production/shared schema migration.
- Initial red tests: missing starred-data.js/index module (logs retained in evidence). Full first run exposed missing feature-map test entry; updated within reviewed registration scope. Node 26 baseline superseded due existing localStorage incompatibility.

Command: `PATH=<Node22> DATABASE_URL=<local> ANTHROPIC_API_KEY=test npm run test` (exit 0). Full output: `evidence/issue-236/c1-full-retry.log`

```text
# Subtest: Given server/src/modules/board/foo.ts containing res.status(400).json({ error: "x" }) Then exit 1 and stdout contains server/src/modules/board/foo.ts:<line>
ok 16 - Given server/src/modules/board/foo.ts containing res.status(400).json({ error: "x" }) Then exit 1 and stdout contains server/src/modules/board/foo.ts:<line>
# Subtest: docs diff errors propagate instead of being treated as changes or a no-op
ok 32 - docs diff errors propagate instead of being treated as changes or a no-op
# pass 36
# fail 0
 Test Files  154 passed | 80 skipped (234)
      Tests  1547 passed | 443 skipped (1990)
 Test Files  157 passed (157)
      Tests  1505 passed (1505)
# pass 156
# fail 0
```

Command: `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/starred/starred.integration.test.ts` (exit 0). Full output: `evidence/issue-236/c1-server.log`

```text
 Test Files  1 passed (1)
      Tests  1 passed (1)
```

Command: `npm run test --workspace=client -- src/features/starred/Starred.test.tsx` (exit 0). Full output: `evidence/issue-236/c1-client.log`

```text
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

Command: `RUN_INTEGRATION=1 npm run test --workspace=server -- src/db/apply-schema.integration.test.ts` (exit 0). Full output: `evidence/issue-236/c1-migration.log`

```text
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

Command: `npm run typecheck` (exit 0). Full output: `evidence/issue-236/c1-typecheck.log`

```text
> camel-kanban@0.1.0 typecheck
> npm run typecheck --workspace=server && npm run typecheck --workspace=client
> @camel/server@0.1.0 typecheck
> tsc --noEmit
> @camel/client@0.1.0 typecheck
> tsc --noEmit
```

Command: `make check` (exit 0). Full output: `evidence/issue-236/c1-check.log`

```text
Checked 1096 files in 1656ms. No fixes applied.
Work item mutation routing check passed.
Event write routing check passed.
Feature module check passed.
```

C1 DONE. AC1 remains FAILING pending projects/tasks. No new chunks.

### C2 reviewed plan (round 1, APPROVED, 0 CRITICAL)

- Perluas target Starred di `starred-data.ts` menjadi union board dan project aktif, dengan predicate membership yang sama untuk list serta write.
- Perluas validasi router dan tipe transport client untuk `project`; abaikan proyek yang soft-deleted atau berasal dari workspace lain.
- Tambahkan tombol star terpisah dari link pada `SidebarProjects`, memakai provider C1 dan link `/tracker/p/:id`.
- Tambahkan test sebelum implementasi untuk persistensi project, isolasi workspace, soft-delete, dan tombol project; lalu jalankan targeted test serta `npm run test` penuh sebelum commit terpisah `(refs #236)`.

Warnings accepted: atomic project/workspace/deleted checks, labeled sibling button, foreign workspace target even with both memberships, soft-delete removes list/count and rejects re-star, click does not navigate.

### C2 verification on 569efc143b1d4b20fd3529a0a4eed263dbec70d6

Node 22.23.4; test-only local PostgreSQL configuration. No new chunks.

Command: `npm run test` (exit 0); full output: `evidence/issue-236/c2-full.log`

```text
# pass 36
# fail 0
 Test Files  154 passed | 80 skipped (234)
      Tests  1547 passed | 443 skipped (1990)
 Test Files  157 passed (157)
      Tests  1506 passed (1506)
# pass 156
# fail 0
```

Command: `RUN_INTEGRATION=1 npm run test --workspace=server -- <chunk integration paths>` (exit 0); full output: `evidence/issue-236/c2-server.log`

```text
 Test Files  1 passed (1)
      Tests  1 passed (1)
```

Command: `npm run test --workspace=client -- <chunk test paths>` (exit 0); full output: `evidence/issue-236/c2-client.log`

```text
 Test Files  2 passed (2)
      Tests  13 passed (13)
```

Command: `npm run typecheck` (exit 0); full output: `evidence/issue-236/c2-typecheck.log`

```text
> camel-kanban@0.1.0 typecheck
> npm run typecheck --workspace=server && npm run typecheck --workspace=client
> @camel/server@0.1.0 typecheck
> tsc --noEmit
> @camel/client@0.1.0 typecheck
> tsc --noEmit
```

Command: `make check` (exit 0); full output: `evidence/issue-236/c2-check.log`

```text
Checked 1096 files in 672ms. No fixes applied.
Work item mutation routing check passed.
Event write routing check passed.
Feature module check passed.
```

### C3 reviewed plan (round 1, APPROVED, 0 CRITICAL)

- Tambahkan task aktif dari tabel `cards` yang sudah digabung ke katalog target Starred; gunakan `column_id` untuk membedakan sumber board dan tracker, serta helper key yang ada untuk link tracker.
- Pertahankan satu predicate target/membership untuk list dan write; task deleted atau target workspace lain tidak boleh muncul atau di-star.
- Perluas router dan transport untuk `task`, lalu tambahkan tombol star pada header detail card board dan detail tracker, memakai provider yang sama.
- Tulis test sebelum implementasi untuk kedua sumber task, persistensi per pengguna, link, unstar, akses dicabut, dan delete; periksa wiring tombol serta count daftar gabungan.
- Jalankan targeted test dan suite penuh sebelum commit C3 terpisah; AC1 baru boleh dinyatakan PASS setelah board, project, dan task semuanya terverifikasi.

Clarification reviewed: active means non-deleted; completed/canceled may be starred. Warnings accepted: shared tracker key_number NOT NULL predicate, updated href after workspace rename/source move, both detail controls with reload/count tests.

### C3 verification on 43a79e74ddf6b36d02c4502da73c1f96f6dc4b14

Node 22.23.4; test-only local PostgreSQL configuration. No new chunks.

Command: `npm run test` (exit 0); full output: `evidence/issue-236/c3-full.log`

```text
# pass 36
# fail 0
 Test Files  154 passed | 80 skipped (234)
      Tests  1547 passed | 443 skipped (1990)
 Test Files  158 passed (158)
      Tests  1508 passed (1508)
# pass 156
# fail 0
```

Command: `RUN_INTEGRATION=1 npm run test --workspace=server -- <chunk integration paths>` (exit 0); full output: `evidence/issue-236/c3-server.log`

```text
 Test Files  1 passed (1)
      Tests  1 passed (1)
```

Command: `npm run test --workspace=client -- <chunk test paths>` (exit 0); full output: `evidence/issue-236/c3-client.log`

```text
 Test Files  3 passed (3)
      Tests  17 passed (17)
```

Command: `npm run typecheck` (exit 0); full output: `evidence/issue-236/c3-typecheck.log`

```text
> camel-kanban@0.1.0 typecheck
> npm run typecheck --workspace=server && npm run typecheck --workspace=client
> @camel/server@0.1.0 typecheck
> tsc --noEmit
> @camel/client@0.1.0 typecheck
> tsc --noEmit
```

Command: `make check` (exit 0); full output: `evidence/issue-236/c3-check.log`

```text
Checked 1097 files in 1316ms. No fixes applied.
Work item mutation routing check passed.
Event write routing check passed.
Feature module check passed.
```

AC1 PASS on 43a79e74; must re-verify on final HEAD. C3 task-specific command paths: server src/modules/starred/starred.integration.test.ts; client src/shared/StarredTaskControls.test.tsx src/features/starred/Starred.test.tsx src/features/board/ContextPanel.test.tsx.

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
