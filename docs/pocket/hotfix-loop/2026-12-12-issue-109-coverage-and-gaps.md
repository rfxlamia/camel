# Hotfix Loop — #109: Improve test suite: ungate CI tests, consolidate duplicate client tests, add coverage

- Issue: https://github.com/rfxlamia/camel/issues/109
- Branch: test/109-coverage-and-gaps
- Baseline SHA: bdfe855b
- Education: skipped (no `## Pocket Education` heading in CLAUDE.md)
- Sync: off
- Pacing: checkpoint
- Scope: A (coverage) + C (untested files). Item B (client test consolidation, draft AC10–AC14) is out of this loop — second loop after coverage baseline exists. PR will use `Refs #109`, not `Closes`.

## Acceptance Criteria (frozen 2026-12-12)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | `npm run test:coverage --workspace=client` and `--workspace=server` produce v8 coverage reports (text-summary + json-summary + lcov), no thresholds; default `npm run test` unchanged (no coverage). Server numbers exclude db-integration suites. | FAILING | — |
| AC2 | CI uploads client and server coverage reports as artifacts (client from the Node 22 leg only); coverage never fails the build. | FAILING | — |
| AC3 | Server `routes/presence.ts` and `modules/board/metrics.ts` each have a dedicated passing test file covering their main behaviors. | FAILING | — |
| AC4 | Server `modules/board/card-attachment-persistence.ts` has a dedicated passing test file covering its main behaviors. | FAILING | — |
| AC5 | Server `lib/helpers.ts` has a dedicated passing test covering `serializeWorkspaceList`, `getHumanColumns`, `recordActivity`, `createScopedBoardService`. | FAILING | — |
| AC6 | Client `features/agent/useAgentChat.ts` has a dedicated passing test file covering its main behaviors. | FAILING | — |
| AC7 | Client `features/my-work/useMyWorkData.ts` has a dedicated passing test file covering its main behaviors. | FAILING | — |
| AC8 | Client `pages/HistoryPage.tsx` has a dedicated passing test file covering its main behaviors. | FAILING | — |
| AC9 | Client `pages/LandingPage.tsx` has a dedicated passing test file covering its main behaviors. | FAILING | — |

N/A by user decision (2026-12-12): SettingsPage (81-line shell), DashboardPage (5-line wrapper), NotificationsContext (29 lines). Already tested since the issue comment: AgentChatPanel, useAgentBoard, myWorkDataLoader.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | coverage-v8 config + `test:coverage` scripts + CI artifact upload | AC1, AC2 | — | IN_PROGRESS | — |
| C2 | tests: server presence route + board metrics router | AC3 | — | TODO | — |
| C3 | tests: card-attachment-persistence | AC4 | — | TODO | — |
| C4 | tests: lib/helpers | AC5 | — | TODO | — |
| C5 | tests: useAgentChat | AC6 | — | TODO | — |
| C6 | tests: useMyWorkData | AC7 | — | TODO | — |
| C7 | tests: HistoryPage | AC8 | — | TODO | — |
| C8 | tests: LandingPage | AC9 | — | TODO | — |

## Log

- 2026-12-12 Setup. User chose scope A+C (B deferred to a later loop), thin files N/A, sync off. ACs frozen.

- 2026-12-12 C1 plan reviewed (APPROVED round 1, 4 WARNING applied): (1) devDep `@vitest/coverage-v8@4.1.10` exact in client+server, tighten client vitest to `^4.1.10`; (2) both vitest configs: `coverage {provider v8, include src/**/*.{ts,tsx} (server src/**/*.ts), exclude tests/test-support/d.ts/generated/testSetup, reporter text-summary+json-summary+lcov, reportsDirectory ./coverage, reportOnFailure true}`, enabled stays false; (3) scripts `test:coverage` (server keeps --silent=true); (4) ci.yml: server-unit runs `npm run test:coverage --workspace=server -- --maxWorkers=4` + upload `server-coverage`; client-unit `if: matrix.node == 22` runs `npm run test:coverage --workspace=client -- --maxWorkers=2` + upload `client-coverage`, `matrix.node != 22` runs plain test; upload-artifact pinned v7.0.2 SHA, `if: !cancelled()`, `if-no-files-found: warn`, retention 14, `continue-on-error: true`; (5) verify: both coverage runs + summary/lcov exist + presence.ts/HistoryPage.tsx at 0%, plain `npm run test` creates no coverage dir, actionlint, make check, typecheck, build.

## Amendments

(none)
