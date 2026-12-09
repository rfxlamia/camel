# Hotfix Loop — #236: card-presence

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
| AC4 | Editing card fields shows '<name> is editing' to OTHER users on board card, clears on finish/expiry, workspace isolated and extends existing PresenceContext/Redis mechanism. | PASS | Server HTTP/PG + Redis lease tests, actual client editor/picker/session/expiry tests and full suite; requires final HEAD re-verification |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C6 | Card presence protocol | — | AC4 | DONE | 37d6617c6440607c62634c27f0ffa6c139447755 |
| C7 | Editor and card presence lifecycle | AC4 | AC4 | DONE | 85ded63c6aaf73120a4896e35c8ba74955d166e6 |

## Log

- Setup: baseline clean; seven chunks established before implementation. No new chunks.

## Amendments

None.

## Upcoming implementation notes (not reviewed, not implemented)

C6 should extend createPresenceManager -> hub -> realtime singleton with setCardEditing/cardEditors. Keep workspace online presence unchanged. Separate Redis keys `camel:workspace:<ws>:editing:<card>:<user>:<session>` so old sessions/tabs cannot clear new leases; 30s TTL, memory fallback, expire/prune on operations, merge/deduplicate sessions by card/user with latest expiry. Store only workspace/card/user/displayName/expiresAt; req.user supplies identity. PresenceLike scanIterator supports string or string[] batches; set EX and mGet already exist. Parse invalid/expired Redis payloads defensively. No activity event because metadata is ephemeral, no card fields change.

New kernel helpers under server/realtime may perform real PG authorization: canEditCard requires matching live board card (column_id nonnull), workspace and membership; filterAuthorizedCardEditors checks both live board cards and editor memberships before returning stored names. Route GET/POST /presence/editing uses existing requireWorkspaceMember plus body validation (positive safe 32-bit cardId, boolean editing, bounded session token without colons). Add real scratch-schema integration for authorization helpers and unit Redis/fallback/session/expiry tests; existing realtime suite must still pass. AuthUser requires email nullable, emailVerified and needsUsername. Do not migrate public/shared DB.

C7 should extend existing PresenceContext with scoped editing snapshot and stable write callback, poll every 3s, prune expiry locally every poll even while GET hangs, clear on authorization errors, hide stale workspace/user snapshot immediately. Keep usePresence throwing semantics unchanged; a separate optional hook lets CardView tests without a provider render no indicator. New shared cardEditingApi uses existing createApiRequest, no facade mock changes. New shared useCardEditingLease hook: internal begin/end controller plus optional controlled boolean for inline picker state; workspace/card/user identity scopes state. Unique crypto.randomUUID per active phase; heartbeat every 10s; coalesce in-flight beats and serialize stop behind pending start to avoid stop/start races; unmount/scope change sends best-effort stop. Self is never shown.

Board: ContextPanelEditor owns lease; ContextPanelEditorView Details section receives optional start/end callbacks on focus/input/blur, save wrapper ends, unmount clears. This avoids touching 300-line useContextPanelEditor. TrackerDetailPage (currently ~194 lines) also edits board-source cards: hook only for source board; field focus/input starts, blur/save/discard ends. Its handleSave/changeProperty return void and enqueue asynchronous writes, so do not await .then on them. TrackerRow is 294 lines: controlled openPicker lease for board-source inline property editing must stay <=300. CardView is 247 lines, add small CardEditingIndicator inside CardBody with lavender pill `<name> is editing`; aggregate sessions by user, filter self, expiry. New tests should exercise actual editor view events with lease + provider, session ordering, heartbeat, stop/save/blur/unmount/scope, self/other visibility and expiry. No work-item mutation routing changes.

### C6 reviewed plan (round 1, APPROVED, 0 CRITICAL)

- Perluas presence manager, hub, dan singleton realtime yang ada dengan lease editing per workspace/card/user/session, TTL 30 detik, serta fallback in-process ketika Redis tidak tersedia.
- Gunakan key session terpisah, heartbeat pembaruan lease, parsing defensif, expiry, dan deduplikasi per pengguna agar tab atau request lama tidak menghapus editor baru.
- Tambahkan GET/POST `/presence/editing` pada router presence dengan payload tervalidasi; identitas berasal dari sesi auth, dan card harus merupakan board card live dalam workspace yang dapat diakses.
- Filter hasil terhadap card live dan membership editor terkini sebelum mengembalikan nama; metadata ephemeral ini tidak mengubah work item.
- Tulis test sebelum implementasi untuk Redis/fallback, multi-session, finish/expiry, workspace isolation, serta otorisasi PostgreSQL pada scratch schema; jalankan regresi realtime, targeted test, dan suite penuh sebelum commit C6.

Warnings accepted: unique per-edit-cycle session and session-only stop; Redis error/recovery/expiry tests; real HTTP validation/auth/membership/card ownership tests with existing membership middleware and scratch PG lookup seam; GET rechecks memberships and live cards every read, dedupe by card/user. C7 heartbeat <TTL and independent expiry pruning required.

### C6 verification on e35c676e545027ac010ad799076f7446115131ae

Node 22.23.4; test-only local PostgreSQL configuration. No new chunks.

Command: `npm run test` (exit 0); full output: `evidence/issue-236/c6-full.log`

```text
# pass 36
# fail 0
 Test Files  155 passed | 83 skipped (238)
      Tests  1551 passed | 451 skipped (2002)
 Test Files  160 passed (160)
      Tests  1518 passed (1518)
# pass 156
# fail 0
```

Command: `RUN_INTEGRATION=1 npm run test --workspace=server -- <chunk integration paths>` (exit 0); full output: `evidence/issue-236/c6-server.log`

```text
 Test Files  3 passed (3)
      Tests  24 passed (24)
```

Command: `npm run typecheck` (exit 0); full output: `evidence/issue-236/c6-typecheck.log`

```text
> camel-kanban@0.1.0 typecheck
> npm run typecheck --workspace=server && npm run typecheck --workspace=client
> @camel/server@0.1.0 typecheck
> tsc --noEmit
> @camel/client@0.1.0 typecheck
> tsc --noEmit
```

Command: `make check` (exit 0); full output: `evidence/issue-236/c6-check.log`

```text
Checked 1118 files in 802ms. No fixes applied.
Work item mutation routing check passed.
Event write routing check passed.
Feature module check passed.
```

C6 DONE; AC4 remains FAILING until C7. Targeted command: RUN_INTEGRATION=1 npm run test --workspace=server -- src/realtime/card-editing.test.ts src/realtime/card-editing.integration.test.ts src/realtime.test.ts (24 passed). HTTP factory uses the same production membership middleware with real scratch SQL lookup and the session seam injected; production is mounted behind API requireAuth.

### C7 reviewed plan (round 1, APPROVED, 0 CRITICAL)

- Komposisikan state editing ke dalam `PresenceProvider` yang ada, dengan transport terketik, snapshot terpisah per user/workspace, polling 3 detik, pruning expiry lokal, dan pembersihan saat akses ditolak.
- Tambahkan lease hook dengan session unik per siklus editing, heartbeat 10 detik, serta stop yang diserialisasi setelah request sebelumnya; lifecycle dimulai dari field/picker, bukan sekadar membuka detail.
- Hubungkan form card board, detail tracker untuk board-source card, dan picker inline board-source; hentikan lease saat blur, save/discard, unmount, atau perubahan scope, lalu tampilkan pill lavender `<name> is editing` hanya kepada pengguna lain.
- Pertahankan jalur mutasi work item yang ada dan batas 300 baris, tanpa menyentuh `BoardContext` atau logika avatar/nudge.
- Tulis test sebelum implementasi untuk event editor nyata, heartbeat/order request, finish, self/other, expiry tanpa respons baru, dan stale workspace; jalankan regresi Presence/Card/Tracker serta suite penuh sebelum commit, kemudian re-verifikasi HEAD akhir dan audit AC independen.

Warnings accepted: React logical focus boundary (deferred blur cancelled by focus capture, including portals); exclude kebab menu from inline controlled editing; void save means accepted action, not confirmed persistence; tests StrictMode/card switch/pending unmount/overlapping cycles/failed beats; synchronous user+workspace snapshot reset, late-expired response filtering; actual tracker board-source picker and tracker-only tests. Composition uses optional separate CardEditingContext inside existing PresenceProvider to retain usePresence/mocks.

### C6 same-scope correction review (round 2, APPROVED, 0 CRITICAL)

C7 reviewed draft preserved unstaged while verifying the C6 correction; no new chunk or AC.

- Make successful Redis SCAN+mGet authoritative: validate remote rows, replace local workspace snapshot with validated Redis keys/rows, and return only that snapshot. Use local fallback only when Redis unavailable or read fails; reads never renew expiry.
- Add regression test two managers sharing Redis: A starts, B reads/stops, A healthy read clears lease and later outage cannot revive it; adjust recovery tests to require explicit heartbeat after recovery instead of preserving undelivered local-only leases.
- Run manager/HTTP/realtime targeted tests and full root suite before amending C6 only; preserve C7 draft, update C6 SHA/evidence ledger transparently, then continue C7.

Warnings accepted: snapshot replacement only after complete successful read, keep original session keys, preserve other workspaces, protect interleaved writes and newer reads. Red: /tmp/camel-236-c6-correction-red.log — two-manager stop and deferred-read tests fail against original manager.

C6 amended locally (not published): e35c676e545027ac010ad799076f7446115131ae → 37d6617c6440607c62634c27f0ffa6c139447755. Only manager and its tests staged; C7 draft preserved. Correction stayed inside reviewed C6 scope, round 2 APPROVED. Fresh full working-tree suite includes unchanged C7 draft (1554 server, 1527 client, guards pass); no claim C7 was included in C6 commit.

C6 correction `red` raw output (`evidence/issue-236/c6-correction-red.log`):
```text
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯
 Test Files  1 failed (1)
      Tests  2 failed | 5 passed (7)
```

C6 correction `server` raw output (`evidence/issue-236/c6-correction-server.log`):
```text
 Test Files  3 passed (3)
      Tests  27 passed (27)
```

C6 correction `typecheck` raw output (`evidence/issue-236/c6-correction-typecheck.log`):
```text
> tsc --noEmit
> tsc --noEmit
```

C6 correction `check` raw output (`evidence/issue-236/c6-correction-check.log`):
```text
Checked 1125 files in 933ms. No fixes applied.
Work item mutation routing check passed.
Event write routing check passed.
Feature module check passed.
```

C6 correction `full-retry` raw output (`evidence/issue-236/c6-correction-full-retry.log`):
```text
# pass 36
# fail 0
 Test Files  155 passed | 83 skipped (238)
      Tests  1554 passed | 451 skipped (2005)
 Test Files  161 passed (161)
      Tests  1527 passed (1527)
# pass 156
# fail 0
```

C7 verification resumed without changing code. Its implementation was present and frozen throughout the successful full suite above; that same real run verifies the C7 candidate, rather than claiming a second invocation. Final HEAD will be re-tested after C7 commit. Targeted C7 client command includes board/CardEditingPresence, shared/PresenceContext, board/CardView, board/ContextPanel, tracker/TrackerRow, shared/StarredTaskControls, pages/TrackerDetailPage (93 passed). Added save-in-flight red test then moved lease finish to action acceptance so old completion cannot end a new cycle.

### C7 verification on 3456790d294a7e3d8a2b35cbee0c340bda62fdd0

Node 22.23.4; test-only local PostgreSQL configuration. No new chunks.

Command: `npm run test` (exit 0); full output: `evidence/issue-236/c7-full.log`

```text
# pass 36
# fail 0
 Test Files  155 passed | 83 skipped (238)
      Tests  1554 passed | 451 skipped (2005)
 Test Files  161 passed (161)
      Tests  1527 passed (1527)
# pass 156
# fail 0
```

Command: `RUN_INTEGRATION=1 npm run test --workspace=server -- <chunk integration paths>` (exit 0); full output: `evidence/issue-236/c7-server.log`

```text
 Test Files  3 passed (3)
      Tests  27 passed (27)
```

Command: `npm run test --workspace=client -- <chunk test paths>` (exit 0); full output: `evidence/issue-236/c7-client.log`

```text
 Test Files  7 passed (7)
      Tests  93 passed (93)
```

Command: `npm run typecheck` (exit 0); full output: `evidence/issue-236/c7-typecheck.log`

```text
> camel-kanban@0.1.0 typecheck
> npm run typecheck --workspace=server && npm run typecheck --workspace=client
> @camel/server@0.1.0 typecheck
> tsc --noEmit
> @camel/client@0.1.0 typecheck
> tsc --noEmit
```

Command: `make check` (exit 0); full output: `evidence/issue-236/c7-check.log`

```text
Checked 1125 files in 933ms. No fixes applied.
Work item mutation routing check passed.
Event write routing check passed.
Feature module check passed.
```

### C7 same-scope correction review (round 2, APPROVED, 0 CRITICAL)

Independent final auditor found ListRow's inline board-source column picker omitted. AC4 returns FAILING until corrected and reverified. Existing C7 scope explicitly includes inline board-source pickers; reviewer confirmed no new chunk or AC.

- Add red DOM integration to existing CardEditingPresence.test.tsx using actual ListView picker: open publishes start, column select/Escape close publishes stop, unmount stops; retain existing mutation callback.
- Connect ListRow menuOpen controlled state using useCardEditingLease(card.id, menuOpen); no additional effect, no mutation/avatar changes, stay below 300 lines.
- Run targeted ListView/presence + full root suite, typecheck/check/build; amend only unpublished C7, record replacement SHA, reverify final HEAD and independently re-audit.

Reviewer: APPROVED, 0 CRITICAL. Warnings accepted: idle list emits no start; real picker selection/Escape/unmount; existing pending-start serialization regression retained.

C7 correction red: `npm run test --workspace=client -- src/features/board/CardEditingPresence.test.tsx`, exit 1:
```text
AssertionError: expected last "vi.fn()" call to have been called with [ 1, 42, Any<String>, true ]
Received: undefined
Test Files 1 failed (1)
Tests 1 failed | 9 passed (10)
```
Green: `npm run test --workspace=client -- src/features/board/CardEditingPresence.test.tsx src/features/board/ListView.test.tsx`, exit 0:
```text
Test Files 2 passed (2)
Tests 20 passed (20)
```
`npm run typecheck`, `make check`, `npm run build`: exit 0 after correction. Raw logs copied below. Earlier final retry passed 1554 server/1527 client but predates loading the new ListView regression; retained as superseded evidence. A fresh full suite on the frozen corrected tree is required before C7 amend.

C7 corrected full suite exit 0 on frozen tree:
```text
# pass 36
# fail 0
Test Files 155 passed | 83 skipped (238)
Tests 1554 passed | 451 skipped (2005)
Test Files 161 passed (161)
Tests 1528 passed (1528)
# pass 156
# fail 0
```
C7 amended locally before publication: 3456790d294a7e3d8a2b35cbee0c340bda62fdd0 → 85ded63c6aaf73120a4896e35c8ba74955d166e6. Only ListView and its regression staged; no new chunk. Previous C7 record preserved as historical evidence. Precommit passed. Final HEAD re-verification follows.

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
