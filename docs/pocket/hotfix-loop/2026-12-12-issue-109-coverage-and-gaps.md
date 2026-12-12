# Hotfix Loop — #109: Improve test suite: ungate CI tests, consolidate duplicate client tests, add coverage

- Issue: https://github.com/rfxlamia/camel/issues/109
- Branch: test/109-coverage-and-gaps
- Baseline SHA: bdfe855b
- Education: skipped (no `## Pocket Education` heading in CLAUDE.md)
- Sync: off
- Pacing: batch through chunk C8 (authorized 2026-12-12, user: "lanjut batch sampai c8"); paused on FM-RULE-1 blocker, resumed after user decision
- Scope: A (coverage) + C (untested files). Item B (client test consolidation, draft AC10–AC14) is out of this loop — second loop after coverage baseline exists. PR will use `Refs #109`, not `Closes`.

## Acceptance Criteria (frozen 2026-12-12)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | `npm run test:coverage --workspace=client` and `--workspace=server` produce v8 coverage reports (text-summary + json-summary + lcov), no thresholds; default `npm run test` unchanged (no coverage). Server numbers exclude db-integration suites. | PASS | server: 171 files passed, Lines 61.75% (5389/8726), coverage-summary.json + lcov.info; client: 225 passed, Lines 88.02% (10494/11921), HistoryPage.tsx 0/73; plain `npm run test` → no coverage dirs @ b4e64fc4 |
| AC2 | CI uploads client and server coverage reports as artifacts (client from the Node 22 leg only); coverage never fails the build. | FAILING | workflow written + `actionlint` OK @ b4e64fc4; needs a real CI run (after push) to verify artifacts |
| AC3 (amended A1) | Server presence router (`realtime/presence-router.ts`, formerly `routes/presence.ts`) and `modules/board/metrics.ts` each have a dedicated passing test file covering their main behaviors. | PASS | `realtime/presence-router.test.ts` 5 passed + `modules/board/metrics.test.ts` 11 passed; presence 88% lines (20–21 = card-editing lambdas), metrics 100%; make check 0, test:feature-modules 0 @ 71691d56 |
| AC4 | Server `modules/board/card-attachment-persistence.ts` has a dedicated passing test file covering its main behaviors. | PASS | `card-attachment-persistence.test.ts` → 6 passed; focused coverage 100% lines (38/38) @ 85036a2a |
| AC5 | Server `lib/helpers.ts` has a dedicated passing test covering `serializeWorkspaceList`, `getHumanColumns`, `recordActivity`, `createScopedBoardService`. | PASS | `lib/helpers.test.ts` 14 passed (hermetic, `env -u DATABASE_URL`); helpers.ts 85% lines (124–126 = getBoard happy path, covered in workspaceAccess.test.ts) @ c5507759 |
| AC6 | Client `features/agent/useAgentChat.ts` has a dedicated passing test file covering its main behaviors. | PASS | `useAgentChat.test.tsx` 14 passed; focused coverage 98.05% lines (151/154) @ 30c30671 |
| AC7 | Client `features/my-work/useMyWorkData.ts` has a dedicated passing test file covering its main behaviors. | PASS | `useMyWorkData.test.tsx` 16 passed; focused coverage 98.64% lines (73/74) @ e2dde627 |
| AC8 (amended A1) | Client `HistoryPage.tsx` (moved to `features/agent/`) has a dedicated passing test file covering its main behaviors. | FAILING | — |
| AC9 (amended A1) | Client `LandingPage.tsx` (moved to `layout/`) has a dedicated passing test file covering its main behaviors. | FAILING | — |

N/A by user decision (2026-12-12): SettingsPage (81-line shell), DashboardPage (5-line wrapper), NotificationsContext (29 lines). Already tested since the issue comment: AgentChatPanel, useAgentBoard, myWorkDataLoader.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | coverage-v8 config + `test:coverage` scripts + CI artifact upload | AC1, AC2 | — | DONE | b4e64fc4 |
| C2 | tests: server presence route + board metrics router | AC3 | — | DONE | c648fed1 |
| C3 | tests: card-attachment-persistence | AC4 | — | DONE | 85036a2a |
| C4 | tests: lib/helpers | AC5 | — | DONE | c5507759 |
| C5 | tests: useAgentChat | AC6 | — | DONE | 30c30671 |
| C6 | tests: useMyWorkData | AC7 | — | DONE | e2dde627 |
| C7 | move HistoryPage to `features/agent/` + tests | AC8 | — | IN_PROGRESS | — |
| C8 | move LandingPage to `layout/` + tests | AC9 | — | TODO | — |
| C2b | move presence router to `realtime/presence-router.ts` + colocate its test | AC3 | — | DONE | 71691d56 |

## Log

- 2026-12-12 Setup. User chose scope A+C (B deferred to a later loop), thin files N/A, sync off. ACs frozen.

- 2026-12-12 C1 plan reviewed (APPROVED round 1, 4 WARNING applied): (1) devDep `@vitest/coverage-v8@4.1.10` exact in client+server, tighten client vitest to `^4.1.10`; (2) both vitest configs: `coverage {provider v8, include src/**/*.{ts,tsx} (server src/**/*.ts), exclude tests/test-support/d.ts/generated/testSetup, reporter text-summary+json-summary+lcov, reportsDirectory ./coverage, reportOnFailure true}`, enabled stays false; (3) scripts `test:coverage` (server keeps --silent=true); (4) ci.yml: server-unit runs `npm run test:coverage --workspace=server -- --maxWorkers=4` + upload `server-coverage`; client-unit `if: matrix.node == 22` runs `npm run test:coverage --workspace=client -- --maxWorkers=2` + upload `client-coverage`, `matrix.node != 22` runs plain test; upload-artifact pinned v7.0.2 SHA, `if: !cancelled()`, `if-no-files-found: warn`, retention 14, `continue-on-error: true`; (5) verify: both coverage runs + summary/lcov exist + presence.ts/HistoryPage.tsx at 0%, plain `npm run test` creates no coverage dir, actionlint, make check, typecheck, build.
- 2026-12-12 C1 DONE b4e64fc4. Verify: server test:coverage 171 passed/99 skipped, summary Lines 61.75%; client test:coverage 225 passed, Lines 88.02%; full `npm run test` green (server 1720 passed, client 2259 passed), no coverage dirs created; lint, typecheck, make check (exit 0), build, actionlint OK. AC2 stays FAILING until CI run shows artifacts.
- 2026-12-12 C2 plan reviewed (APPROVED round 1, WARNINGs applied): (1) `routes/presence.test.ts` with explicit `../realtime.js` mock factory (all 6 exports), `../db/pool.js` stub `{pool:{query}}`, passthrough workspace middleware, app injecting req.workspace/req.user (cast); cases heartbeat 200+args, GET /presence users, DELETE 204+clearPresence(7,3), /events/stream → sseHandler (mock ends res), rejection → 500; (2) `modules/board/metrics.test.ts` with call-recording kysely chain (selectFrom cards, select cols, 3 where calls), mocked core/metrics fns; cases mapping snake→camel, windowDays 14/absent, weeks 0/27/1.5/abc → 400 no DB call, weeks 1/26/4 pass, absent → undefined, rejection → 500; (3) tests only, no behavior change; out-of-scope finding: `/metrics?windowDays=abc` passes NaN unvalidated; (4) verify: focused files, coverage for both, lint/typecheck/make check, full suite.
- 2026-12-12 C2 plan deviation reviewed (APPROVED round 2): feature-module snapshot in `scripts/feature-modules/git-diff.test.mjs` pins `server/src/routes/` files; add `presence.test.ts` before `presence.ts` (sorted), following existing colocated-test precedent.
- 2026-12-12 C2 DONE c648fed1. Verify: focused 16 passed; server suite 173 passed/99 skipped (1736 tests); typecheck OK; make check 0; test:feature-modules 0; biome OK. Out-of-scope finding: `/metrics?windowDays=abc` passes NaN to computeFlowMetrics unvalidated.
- 2026-12-12 C3 plan reviewed (APPROVED round 1, WARNINGs applied): `card-attachment-persistence.test.ts` unit test with fresh fake trx per test (count chain, insert chain), mocked requireBoardCard/lockWorkspaceMutation/recordActivity/attachment-storage, injected storage fake. Cases: happy path 1+2 (ISO normalization Date + non-ISO string, insert values, recordActivity args, invocationCallOrder lock→card→count→write→insert→activity per upload), partial capacity 2+3 → 1, at capacity → 409 capacity + hook availableSlots 0 + removePairs([]), missing card → 404 no count + removePairs([]), 2nd insert fails → removePairs both pairs + recordActivity once, hook payload on non-full card; hook reset afterEach.
- 2026-12-12 C3 DONE 85036a2a. Verify: focused 6 passed, coverage 100% lines; server suite 174 passed/99 skipped (1742 tests); biome OK. `make check` exit 2 and `test:feature-modules` exit 1 — both solely from C2's `server/src/routes/presence.test.ts` (FM-RULE-1: new file under legacy type-folder). C2's earlier guard runs passed only because the file was not yet committed (guard diffs commits vs origin/main). The C2 snapshot edit in git-diff.test.mjs was the wrong fix.
- 2026-12-12 New chunk C2b discovered; same rule also forbids new tests in `client/src/pages/` (C7 HistoryPage, C8 LandingPage). ADR 2026-09-16: tests follow the file and go only in allowed dirs, so the source must move out of the legacy folder first. Batch stopped; user decision needed.
- 2026-12-12 User decision on FM-RULE-1: "Pindah source dulu" — move presence.ts → server/src/realtime/presence-router.ts, HistoryPage → client/src/features/agent/, LandingPage → client/src/layout/, then colocate tests; revert C2 snapshot edit.
- 2026-12-12 C2b plan reviewed (round 1 BLOCKED: missed existsSync(routes/presence.ts) assertion in git-diff.test.mjs ~L1181; round 2 APPROVED): git mv presence.ts → realtime/presence-router.ts (only `./card-editing-router.js` import changes), git mv test → realtime/presence-router.test.ts, update routes.ts import + server/index.md link, git-diff.test.mjs: drop both presence snapshot entries, replace presence existsSync assertion (new location exists, old gone) + retitle test; biome --write; guards after commit.
- 2026-12-12 C2b DONE 71691d56. Verify: focused 5 passed; server suite 174 passed/99 skipped (1742); typecheck 0; make check 0; test:feature-modules 0; build 0.
- 2026-12-12 C4 plan reviewed (APPROVED round 1, WARNINGs applied): `lib/helpers.test.ts` unit; mock only `./workspace-access-deps.js` (vi.hoisted fns), real workspace-access-service; hermetic check with `env -u DATABASE_URL`. Cases: recordActivity minimal/full/cardId 0/rejection propagates; getHumanColumns exact chain; serializeWorkspaceList memberCount 0 kept, undefined absent (toStrictEqual), mixed, empty, extra fields stripped on workspaces+invites; scoped service non-member never calls getCardById, other-workspace card 404, null card 404, happy path args, getBoard non-member 404 w/o fetch; wiring createRemoveMemberDep default {} + opts, createDefaultWorkspaceAccessDeps, module-load call.
- 2026-12-12 C4 DONE c5507759. Verify: focused 14 passed; server suite 175 passed/99 skipped (1756); make check 0; test:feature-modules 0.
- 2026-12-12 C5 plan reviewed (APPROVED round 1, WARNINGs applied): `features/agent/useAgentChat.test.tsx` renderHook w/ props; mock api send/get (default resolved values in beforeEach), real agentQueue/agentFollowUp. Cases: getStreamingFollowUpText filter; no-board createBoard + queued 2nd message (deferred createBoard, boardRef set before resolve) routed to send; pending board send + explanation + boardUpdated; pendingRegenerate → confirm (conversations >2) / cancel; send error toast; done-board follow-up order [streamed, user]; computed (auto-expand, isStreaming, logEvents/tokenCount, sendDisabled on pending board); board→null reset; plus cheap streamed-branch dedup and guard cases.
- 2026-12-12 C5 DONE 30c30671. Verify: focused 14 passed, 98.05% lines; client typecheck 0; client suite 226 passed (2273 tests); make check 0; test:feature-modules 0.
- 2026-12-12 C6 plan reviewed (APPROVED round 1, WARNINGs applied): `features/my-work/useMyWorkData.test.tsx` renderHook; mock `./myWorkDataLoader` loadMyWorkRequest only (importOriginal) + `../../api` stub; deferreds resolved inside act. Cases: classifyLoadError; active mount (workspace options sorted); q-only change no refetch, exact search ids; handlePageChange w/ 60 candidates, no-op in all; active→all stale; out-of-order seq guard (loading stays true); error on mount + error after success hides activeItems; visibilitychange hidden→visible fresh + detailRefreshToken, visible-only no call (document.hidden defined/restored); all-scope page change reloads, same page does not.
- 2026-12-12 C6 note: first run failed (visibility test) because hooks from earlier tests stayed mounted (no RTL auto-cleanup) and their listeners consumed the queued loader mock; fixed with `cleanup()` in afterEach. No plan change.
- 2026-12-12 C6 DONE e2dde627. Verify: focused 16 passed, 98.64% lines; typecheck 0; client suite 227 passed (2289); make check 0; test:feature-modules 0.
- 2026-12-12 C7 plan reviewed (APPROVED round 1, WARNINGs applied): git mv pages/HistoryPage.tsx → features/agent/HistoryPage.tsx (import-depth only); barrel export after AgentComposer; App lazy import via barrel; map.mjs waiver key + git-diff.test.mjs assertions/pinned index updated; client/index.md link. Accepted trade-off: api.ts statically imports the agent barrel, so the HistoryPage lazy chunk folds into main (checked in build output). Test imports ./HistoryPage directly; fake Date only, local-noon fixtures incl. 7/8-day boundary; Retry rendered not clicked; pill/chip queries scoped.
- 2026-12-12 C7 fix-up (amended into the C7 commit before push): biome sorts the barrel's HistoryPage export after `./agentTypes`; pinned index text in git-diff.test.mjs updated to that order (test:feature-modules had failed).

## Amendments

- A1 2026-12-12 AC3/AC8/AC9 path wording updated to the relocated files. Original: "Server `routes/presence.ts` …", "Client `pages/HistoryPage.tsx` …", "Client `pages/LandingPage.tsx` …". Behavioral target unchanged. User approval: chose "Pindah source dulu (Recommended)" (move source out of legacy folders, then colocate tests).
