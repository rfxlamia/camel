# Hotfix Loop — #109 (loop B): consolidate duplicate client tests

- Issue: https://github.com/rfxlamia/camel/issues/109
- Previous loop (items 1, 2 and untested files): `2026-12-12-issue-109-coverage-and-gaps.md`, PR #288
- Branch: test/109-consolidate-client-tests
- Baseline SHA: 112b8a0d
- Education: skipped (no `## Pocket Education` heading in CLAUDE.md)
- Sync: off
- Pacing: checkpoint; batch run C2–C7 authorized by user 2026-12-12 ("jalankan semua chunk secara batch sampai c7")
- Coverage baseline: client Lines 88.96% (10606/11921), per-file in `2026-12-12-issue-109-B-coverage-baseline.json` (`npm run test:coverage --workspace=client` @ 112b8a0d, 229 files / 2306 tests)
- Goal: close #109 (PR body `Closes #109` after closing gate)

## Acceptance Criteria (frozen 2026-12-12)

Global rule G (applies to AC10–AC14): the client suite stays green; every removed `it` is logged here with the surviving test that asserts the same behavior; client total line coverage and every baseline file's line coverage stay ≥ baseline (checked with `cov-compare` against the baseline JSON); every touched test file ends with fewer lines than at baseline.

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC10 | A shared helper in `client/src/shared/` builds an auto api mock (a `vi.fn` per method) plus an `ApiError` stub, has its own unit test, and is adopted by the 6 files that mock `../api`: TrackerPage, TrackerProjectPage, TrackerCreateModal, MyWorkDetailSheet, MyWorkPage, BoardPage. | PASS | C1–C3; `grep -l apiModuleMock` over the 6 files → 6, forwarding `vi.mock("../api", () =>` in them → 0; `apiMock.test.ts` 8 tests pass; full client 230/2314 pass; NO_DROPS (C3 commit). `ApiError` = real class re-exported (see C1 note) |
| AC11 | `api.test.ts` and `api.tracker.test.ts` no longer both assert the same serialization (same endpoint, method and body). | FAILING | — |
| AC12 | Repeated tracker fixtures in TrackerPage, TrackerProjectPage, TrackerRow and TrackerCreateModal tests are consolidated into one test-support module in `features/tracker/`. | FAILING | — |
| AC13 | MyWorkDetailSheet and MyWorkPage tests: duplicated fixtures and setup are consolidated. | FAILING | — |
| AC14 | Overlap across the focus/board-context tests (11 files, ~4.4k lines) is checked, the report is recorded here, and duplicates are removed. | FAILING | — |
| (item 2) | Coverage thresholds on core/concurrency modules | DEFERRED | user approved 2026-12-12; follow-up #291 |

Baseline line counts: TrackerPage.test 2865, TrackerProjectPage.test 1473, TrackerCreateModal.test 865, TrackerRow.test 819, MyWorkDetailSheet.test 1508, MyWorkPage.test 1004, BoardPage.test 998, api.test 1749, api.tracker.test 567.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | shared api-mock helper + unit test; adopt in TrackerPage.test | — | AC10 | DONE | a69072ed |
| C2 | adopt helper in TrackerProjectPage.test + TrackerCreateModal.test | — | AC10 | DONE | e0a78e0e |
| C3 | adopt helper in MyWorkDetailSheet.test, MyWorkPage.test, BoardPage.test | AC10 | — | DONE | (this commit) |
| C4 | tracker fixtures test-support (TrackerPage, TrackerProjectPage, TrackerRow, TrackerCreateModal) | AC12 | — | TODO | — |
| C5 | MyWork fixtures/setup consolidation | AC13 | — | TODO | — |
| C6 | dedupe api.test + api.tracker.test serialization | AC11 | — | TODO | — |
| C7 | focus/board-context overlap audit + duplicate removal | AC14 | — | TODO | — |

## Log

- 2026-12-12 Setup. User froze AC10–AC14 + G; item 2 thresholds DEFERRED to #291; sync off. Note: FM-RULE-1 forbids new files under `client/src/pages/`, so page tests are consolidated in place (editing existing files is allowed); new helpers go in `client/src/shared/` or `features/<name>/`.

### C1 plan (pre-review)

1. New `client/src/shared/apiMock.test-support.ts` (`.test-support` = excluded from coverage and the 300-line rule; kernel dir so FM-RULE-1 allows it). Exports `apiMock`: a Proxy typed `{ [K in keyof typeof api]: Mock }` (type-only import of `api`) that lazily creates one stable `vi.fn` per accessed method. Default implementation throws `apiMock.<name> called without a stub` (keeps today's failure mode, where an unlisted method was `undefined` and threw TypeError). Non-string props and `then` return `undefined` so the Proxy is not treated as a thenable. Also `resetApiMock()` (mockReset on every created fn, which restores the throwing default) and `apiModuleMock()` returning `{ api: apiMock, ApiError }`.
2. `ApiError` in the mocked module is the real class from `./apiRequest`, not a hand-written subclass: five source files import `ApiError` from `shared/apiRequest` directly, so a separate stub class would break `instanceof` there. This is how the AC10 wording "ApiError stub" is met: the mocked `../api` module exports a working `ApiError` without per-file stubs.
3. New `client/src/shared/apiMock.test.ts`: stable identity per method; distinct fns per method; unstubbed call throws with the method name; `mockResolvedValue` works; `resetApiMock` clears calls and restores the throwing default; `then`/symbol access is `undefined`; `apiModuleMock().ApiError` is the real `ApiError` (instanceof + status/code).
4. `client/src/pages/TrackerPage.test.tsx`: `vi.mock("../api", async () => (await import("../shared/apiMock.test-support")).apiModuleMock())`; drop the 10 hoisted api fns and the forwarding block and the local `ApiError` class; rename `mockX` → `apiMock.x` (word-boundary sed for the 10 names). Keep non-api hoisted mocks and the existing `vi.clearAllMocks()` afterEach (same reset semantics as today). No `it` removed.
5. Verify: focused TrackerPage.test + apiMock.test; client typecheck; biome check; full client suite; `test:coverage` + cov-compare vs baseline JSON (no drops); TrackerPage.test < 2865 lines; after commit `make check` + `npm run test:feature-modules`.

Review round 1 (sonnet, independent): APPROVED_WITH_WARNINGS, no CRITICAL. Warnings applied to the plan:
- Throw-by-default dropped: the 10 listed fns are plain `vi.fn()` today and return `undefined` when unstubbed, so throwing would change behavior. The helper creates `vi.fn()` with no implementation (zero behavior change); `resetApiMock` = `mockReset`.
- Proxy only answers names matching `/^[a-z]\w*$/` and not in `then`, `toJSON`, `constructor`, `nodeType`, `asymmetricMatch`; symbols return `undefined`. No `any` in the helper (biome `noExplicitAny` is relaxed only for `*.test.*`); use the default `Mock` type.
- Verification adds: `it(`/`test(` count before/after (no test removed), line count vs `git show 112b8a0d:` length, grep for leftover `mock<ApiName>` identifiers = 0.
- Real `ApiError` kept (reviewer: acceptable, stricter than a stub, `ticketIntakeBus` has no import-time side effects); flagged to the user at the checkpoint as the reading of AC10's "ApiError stub".

C1 implementation note: a first pass renamed every `mockX` to `apiMock.x`; biome then wrapped the longer lines and the file grew to 2879 lines (rule G violation). Final form keeps the old local names via one `const { listWorkItems: mockListWorkItems, ... } = apiMock;` (6 names in use; the other 4 forwarded methods were never referenced by a test and now come from the auto mock).

C1 verification (working tree = commit content):
- `npm run test --workspace=client -- src/pages/TrackerPage.test.tsx src/shared/apiMock.test.ts` → `Test Files 2 passed (2)`, `Tests 77 passed (77)` (71 TrackerPage + 6 apiMock)
- `npm run typecheck --workspace=client` → clean
- `npm run test:coverage --workspace=client` → `Test Files 230 passed (230)`, `Tests 2312 passed (2312)` (baseline 229/2306 + new apiMock.test), `Lines 88.96% (10606/11921)`
- cov-compare vs baseline JSON → `total 88.96% -> 88.96%`, `NO_DROPS`, exit 0
- post-commit a69072ed: `make check` exit 0 (`Feature module check passed.`); `npm run test:feature-modules` → pass 156, fail 0
- TrackerPage.test: 2865 → 2834 lines; `it(` count 71 → 71 (no test removed); leftover `apiMock.<name>` rename grep = n/a (names kept by destructure)

### C2 plan (pre-review)

1. `client/src/pages/TrackerProjectPage.test.tsx`: replace `vi.mock("../api", ...)` (L63–93, forwarding block + local `ApiError` class) with `vi.mock("../api", async () => (await import("../shared/apiMock.test-support")).apiModuleMock())`; drop the 16 api names from the `vi.hoisted` destructure/values; import `apiMock` and destructure only the names still referenced (`const { listWorkItems: mockListWorkItems, ... } = apiMock;`), same pattern as C1.
2. Its inline default `listTrackerMilestones: () => Promise.resolve({ milestones: [] })` moves into the top-level `beforeEach` (L226) as `apiMock.listTrackerMilestones.mockResolvedValue({ milestones: [] })` (top-level beforeEach runs for every nested describe; `vi.clearAllMocks` / `vi.restoreAllMocks` in afterEach do not reset `vi.fn` implementations in vitest 4).
3. `client/src/features/tracker/TrackerCreateModal.test.tsx`: same `vi.mock("../../api", ...)` swap (L17–40, including its local `ApiError` with `fieldErrors` as 5th arg, which matches the real constructor `(message, status, code?, retryAfterMs?, fieldErrors?)`); replace the 4 module-level `vi.fn()` consts with `const { listTrackerVocabularies, getWorkspaceMembers, listTrackerProjects, createWorkItem } = apiMock;`.
4. No `it` removed; `vi.clearAllMocks` usage unchanged.
5. Verify: both files focused (it counts unchanged: 48, 31), client typecheck, biome, full client coverage run + cov-compare NO_DROPS, line counts below baseline (1473, 865), post-commit `make check` + `test:feature-modules`.

Review round 1 (sonnet): APPROVED_WITH_WARNINGS, no CRITICAL. Confirmed in @vitest/spy 4.1.10 that `restoreAllMocks` only restores `spyOn` spies and `clearAllMocks` keeps implementations. Warnings applied: line count checked after biome; only referenced names destructured (typecheck). Note: api methods that were unlisted (e.g. `createTrackerMilestone`, `getWorkItem`) now resolve to `vi.fn()` returning `undefined` instead of being `undefined`; no test in these files triggers them.

C2 verification (working tree = commit content):
- focused `npm run test --workspace=client -- src/pages/TrackerProjectPage.test.tsx src/features/tracker/TrackerCreateModal.test.tsx` → `Test Files 2 passed (2)`, `Tests 81 passed (81)`
- `npm run typecheck --workspace=client` → clean
- `npm run test:coverage --workspace=client` → `Test Files 230 passed (230)`, `Tests 2312 passed (2312)` (unchanged from C1), `Lines 88.96% (10606/11921)`; cov-compare `NO_DROPS`, exit 0
- lines: TrackerProjectPage.test 1473 → 1430, TrackerCreateModal.test 865 → 847; `it`/`test` count (incl. `.each`) 48 → 48, 31 → 31

### C3 plan (pre-review)

1. Helper: `api` has three nested namespaces (`chat`, `ticketIntake`, `focus`, from `features/{chat,agent,focus}/*Api.ts`). Add namespace support to `apiMock.test-support.ts`: `ApiMock` maps function keys to `Mock` and namespace keys to `{ [J in keyof Api[K]]: Mock }`; a typed `NAMESPACES: Record<NamespaceKey, true>` (NamespaceKey = non-function keys of `typeof api`) makes typecheck fail if a namespace is added to or removed from `api` without updating the helper; accessing a namespace returns a stable child Proxy whose methods are stable `vi.fn()`s (same name rules); `resetApiMock` resets child fns too. Unit tests added for namespace identity/stubbing/reset.
2. `BoardPage.test.tsx`: swap `vi.mock("../api", ...)` (L59–88, local `ApiError` with `fieldErrors`, inline `createColumn`/`updateColumn: vi.fn()`) for `apiModuleMock()`; drop api entries from `vi.hoisted` (`applyTemplate`, `createCard`, `moveCard`, `mockGetWorkspaceMembers`, `mockListTrackerVocabularies`, `mockListTrackerProjects`); destructure them from `apiMock` under the same local names. The existing `beforeEach` `mockReset()` calls keep working on the same fns.
3. `MyWorkPage.test.tsx`: swap the block (L55–63); drop the 3 api fns and the hoisted `TestApiError` class; replace `MockApiError` usages (L522, L545) with the real `ApiError` imported from `../api` (mocked module re-exports the real class); delete the stray `export { MockApiError };` at L1004 (nothing imports the test file).
4. `MyWorkDetailSheet.test.tsx`: swap the block (L73–90); drop the 11 api fns, `mockFocusConfig` and the hoisted `HoistedApiError` class (and any `MockApiError` usage → `ApiError` from `../api`); `const mockFocusConfig = apiMock.focus.getConfig`; the inline `ticketIntake.getConfig` default (`vi.fn().mockResolvedValue({ enabled: false })`, never reset today) becomes `apiMock.ticketIntake.getConfig.mockResolvedValue({ enabled: false })` in the top-level `beforeEach`.
5. Verify: focused 3 files + apiMock.test, `it` counts unchanged (incl. `.each`), typecheck, biome, full client coverage + cov-compare NO_DROPS, line counts below baseline (998, 1004, 1508), post-commit `make check` + `test:feature-modules`. Completes AC10 (6 files adopted + helper unit test).

Review round 1 (sonnet): APPROVED_WITH_WARNINGS, no CRITICAL. Confirmed `chat`/`ticketIntake`/`focus` are the only namespaces. Applied: no `any` in the helper (`(...args: never[]) => unknown`); `mockFocusConfig` alias at module level + unit test for namespace identity across `resetApiMock`. Noted: unlisted calls in the render tree (`api.focus.get`, `api.ticketIntake.getHistory`, sidebar `listTrackerProjects`) threw TypeError before and still fail in the same try/then path.
Implementation note: the conversion script mapped `focus.getConfig`'s forward to a top-level `getConfig`; fixed by hand to `const mockFocusConfig = apiMock.focus.getConfig;`.

C3 verification (working tree = commit content):
- focused BoardPage, MyWorkPage, MyWorkDetailSheet, apiMock tests → `Test Files 4 passed (4)`, `Tests 79 passed (79)`
- `npm run typecheck --workspace=client` → clean
- `npm run test:coverage --workspace=client` → `Test Files 230 passed (230)`, `Tests 2314 passed (2314)` (+2 namespace unit tests), `Lines 88.96% (10606/11921)`; cov-compare `NO_DROPS`, exit 0
- lines: BoardPage.test 998 → 964, MyWorkPage.test 1004 → 981, MyWorkDetailSheet.test 1508 → 1469; `it` counts 18→18, 21→21, 22→22

## Removed tests

(none yet)

## Amendments

- A1 2026-12-12 Item 2 "consider thresholds" DEFERRED — user: "Follow-up issue (Recommended)"; follow-up #291.
