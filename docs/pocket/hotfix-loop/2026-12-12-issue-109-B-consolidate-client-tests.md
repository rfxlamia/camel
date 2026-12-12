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
| AC10 | A shared helper in `client/src/shared/` builds an auto api mock (a `vi.fn` per method) plus an `ApiError` stub, has its own unit test, and is adopted by the 6 files that mock `../api`: TrackerPage, TrackerProjectPage, TrackerCreateModal, MyWorkDetailSheet, MyWorkPage, BoardPage. | PASS | C1–C3; `grep -l apiModuleMock` over the 6 files → 6, forwarding `vi.mock("../api", () =>` in them → 0; `apiMock.test.ts` 8 tests pass; full client 230/2314 pass; NO_DROPS (5751b4e3). `ApiError` = real class re-exported (see C1 note) |
| AC11 | `api.test.ts` and `api.tracker.test.ts` no longer both assert the same serialization (same endpoint, method and body). | PASS | Audit at baseline 112b8a0d and at the C6 commit: `/api/...` paths asserted per file, `comm -12` → empty; `grep -nE "tracker\|work-items" client/src/api.test.ts` → only the method-key list and prose strings (`"Build a task tracker"`). Already satisfied before C6, so no cross-file removal was needed; the two within-file removals below are rule-G hygiene. |
| AC12 (amended A2) | Repeated tracker fixtures in TrackerPage, TrackerProjectPage, TrackerRow and TrackerCreateModal tests are consolidated into one test-support module in `client/src/shared/`. | PASS | C4: `client/src/shared/trackerFixtures.test-support.ts` imported by all 4 files; grep `const persiapan`/`const releaseProject`/`name: "Feature"` in the 4 files → 0; focused 4 files 187 pass; full client 230/2314; NO_DROPS (4cbc605a) |
| AC13 | MyWorkDetailSheet and MyWorkPage tests: duplicated fixtures and setup are consolidated. | PASS | C5: `client/src/shared/myWorkFixtures.test-support.tsx` (`makeMyWorkItem`, `myWorkResponse`, `LocationProbe`, `setDocumentHidden`) used by both; api resets → `resetApiMock()`; grep local `function response`/`function LocationProbe` → 0, MyWorkPage `makeItem` → 0 (DetailSheet keeps a thin wrapper for its own defaults); focused 50 pass; full 230/2314; NO_DROPS (bec8b18c) |
| AC14 | Overlap across the focus/board-context tests (11 files, ~4.4k lines) is checked, the report is recorded here, and duplicates are removed. | PASS | Report: "AC14 overlap report" below. C7a 8f0afdf0 (BoardContext harness shared, 1 duplicate `it` removed) + C7b 98ebca2c (FocusSession builder shared); 11 files 4442 → 4030 lines; full client 230/2311 pass; NO_DROPS |
| (item 2) | Coverage thresholds on core/concurrency modules | DEFERRED | user approved 2026-12-12; follow-up #291 |

Baseline line counts: TrackerPage.test 2865, TrackerProjectPage.test 1473, TrackerCreateModal.test 865, TrackerRow.test 819, MyWorkDetailSheet.test 1508, MyWorkPage.test 1004, BoardPage.test 998, api.test 1749, api.tracker.test 567.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | shared api-mock helper + unit test; adopt in TrackerPage.test | — | AC10 | DONE | a69072ed |
| C2 | adopt helper in TrackerProjectPage.test + TrackerCreateModal.test | — | AC10 | DONE | e0a78e0e |
| C3 | adopt helper in MyWorkDetailSheet.test, MyWorkPage.test, BoardPage.test | AC10 | — | DONE | 5751b4e3 |
| C4 | tracker fixtures test-support (TrackerPage, TrackerProjectPage, TrackerRow, TrackerCreateModal) | AC12 | — | DONE | 4cbc605a |
| C5 | MyWork fixtures/setup consolidation | AC13 | — | DONE | bec8b18c |
| C6 | dedupe api.test + api.tracker.test serialization | AC11 | — | DONE | 33be3f18 |
| C7 | focus/board-context overlap audit + duplicate removal | AC14 | — | SPLIT → C7a, C7b | — |
| C7a | BoardContext.* harness consolidation (6 files) + duplicate `it` in focusFlag | — | AC14 | DONE | 8f0afdf0 |
| C7b | focus session fixtures (5 focus files) + overlap report for all 11 files | AC14 | — | DONE | 98ebca2c |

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

### C4 plan (pre-review)

1. New `client/src/shared/trackerFixtures.test-support.ts` (kernel dir, amended A2; `.test-support` is excluded from coverage and line budget; imports only kernel types). Exports: `makePhase(o: Partial<TrackerPhase> & { id })` and `makeProject(o: Partial<TrackerProject> & { id })` with the boilerplate every file repeats (`subtitle: ""`, null dates, `position: 1024`, `version: 1`, `phases: []`, `2026-08-01T00:00:00Z` timestamps, phase `projectId: 1`); shared constants `persiapan` (phase 9 "Persiapan") and `releaseProject` (project 1 "Rilis v2", `phases: [persiapan]`), byte-identical in all four files today; `featureLabel` (label 3 "Feature", oklch 260; identical in TrackerPage and TrackerRow); `makeWorkItem(o: Partial<WorkItem> & { id; status })` with the shared WorkItem defaults of TrackerPage `makeItem` and TrackerRow `makeRowItem` (key CA-1, "Workspace Rename", source tracker, `labels: [featureLabel]`, assignee Alice 7, version 1, 2026-07-04 timestamps, priority null).
2. TrackerPage.test: import `persiapan`, `releaseProject`, `featureLabel`; `projectB`/`zeroPhaseProject` via `makeProject`/`makePhase`; `makeItem` = `makeWorkItem({ status: statuses[0]!, ...overrides })`; `labels[0]` literal → `featureLabel`.
3. TrackerProjectPage.test: import `persiapan`; `pengembangan = makePhase({ id: 10, name: "Pengembangan", position: 2048 })`; `project = makeProject({ id: 1, name: "Rilis v2", phases: [persiapan, pengembangan] })`. `projectItem` stays local (TrackerItem type, different defaults).
4. TrackerRow.test: import `persiapan`, `releaseProject`, `featureLabel`; `makeRowItem` = `makeWorkItem` with its own extra defaults (id 1, project 1 / phase 9, null dates, `priority: priorities[0]`). TrackerCreateModal.test: `projectA` = imported `releaseProject`; `projectB`, `phaseBuild`, `projectWeb` via makers. Status/priority vocabularies stay local in each file: ids, positions and colours differ per file and tests read them, so merging would change fixtures.
5. Verify: 4 focused files (`it` counts unchanged), typecheck, biome, full coverage + cov-compare NO_DROPS, each file below its baseline (2865/1473/819/865 and below its C1/C2 size), `make check` (import wall) + `test:feature-modules` after commit. Completes AC12.

Review round 1 (sonnet): CHANGES_REQUIRED — CRITICAL: the import wall (`collectImportViolations` → `walkScanTree`, `scripts/feature-modules/import-wall-scan.mjs:87-120`) scans test files too, so `pages/TrackerPage.test.tsx` / `pages/TrackerProjectPage.test.tsx` importing `../features/tracker/trackerFixtures.test-support` fails FM-RULE-4 (deep import into feature module must use index.ts). Verified by reading the walk. WARNINGs: `makePhase` callers must pass `projectId` for projectB phase 12 (2) and phaseBuild (3); `makeWorkItem` must not default project fields.
Status: BLOCKED (needs a user decision on the AC12 location; fixing it changes frozen AC12 wording "in `features/tracker/`"). Batch run stopped per loop rules. No C4 code written.
Review round 2 (sonnet): APPROVED_WITH_WARNINGS, no CRITICAL; `checkImports`/`checkPlacement`/line budget run read-only on the new path → no violations. Step 1 path text updated; `labels: [featureLabel]` stays a `makeWorkItem` default.
2026-12-13 unblocked by amendment A2; batch resumed. Plan revision: module path becomes `client/src/shared/trackerFixtures.test-support.ts` (kernel; legal import target from `pages/` and `features/`); explicit `projectId` for projectB's phase 12 (2) and phaseBuild (3); `makeWorkItem` defaults carry no project fields (TrackerRow's wrapper adds id 1, projectId 1, phaseId 9, null dates, priority); TrackerRow `labels = [featureLabel]`.

C4 verification (working tree = commit content):
- typecheck clean (after dropping imports the fixtures made unused)
- focused TrackerPage, TrackerProjectPage, TrackerRow, TrackerCreateModal → `Test Files 4 passed (4)`, `Tests 187 passed (187)`
- `npm run test:coverage --workspace=client` → `Test Files 230 passed (230)`, `Tests 2314 passed (2314)`, `Lines 88.96% (10606/11921)`; cov-compare `NO_DROPS`, exit 0
- lines (baseline → C3 HEAD → C4): TrackerPage.test 2865 → 2834 → 2767; TrackerProjectPage.test 1473 → 1430 → 1410; TrackerRow.test 819 → 819 → 782; TrackerCreateModal.test 865 → 847 → 799; `it` counts 71/48/25/31 unchanged
- Status/priority vocabularies kept per file (values differ and are asserted).

### C5 plan (pre-review)

1. New `client/src/shared/myWorkFixtures.test-support.tsx` (kernel, next to `myWorkTypes`; `.test-support` excluded from coverage/line budget). Exports `makeMyWorkItem(overrides & { id; key })` = today's MyWorkPage `makeItem` body verbatim (source "tracker", description "", status name/slot derived from `statusCategory`, Atlas/7 workspace, 2026-09-11 timestamps); `myWorkResponse(items)` (`{ items, nextCursor: null }`); `LocationProbe` (pathname+search `<output data-testid="location">`); `setDocumentHidden(hidden)` (`Object.defineProperty(document, "hidden", { configurable: true, value: hidden })`).
2. MyWorkPage.test: `makeItem` → imported `makeMyWorkItem` (alias import `makeMyWorkItem as makeItem` to keep call sites), `response` → `myWorkResponse as response`, local `LocationProbe` removed; `beforeEach` `defineProperty(... get: () => false)` and the 4 in-test toggles (L462–485) → `setDocumentHidden(true|false)`; the 3 api `mockReset()` lines → `resetApiMock()`.
3. MyWorkDetailSheet.test: `makeItem` becomes a thin wrapper over `makeMyWorkItem` with its own defaults (source "board", description "A detail description", `columnId: 3`, `columnName: "In progress"`, `dueDate`/`doneAt`/`startedAt: null`) and, unless the caller passes `status`, forces `status.name = "In progress"` / `slot = "in_progress"` (today's fixed values, which matter for the two `statusCategory: "completed"` calls at ~L938/L991); `response`/`LocationProbe` imported; `beforeEach` hidden setup → `setDocumentHidden(false)`; the 12 api `mockReset()` lines → one `resetApiMock()` placed before the `ticketIntake.getConfig` default.
4. Semantics note: `resetApiMock()` resets every api fn created in the file, not only the listed ones; any test that relied on an implementation leaking from an earlier test would now fail loudly (caught by the focused run). No `it` removed.
5. Verify: focused both files (`it` 21/22 unchanged), typecheck, biome, full coverage + cov-compare NO_DROPS, each file below its C4 HEAD size (981/1469) and baseline; `make check` + `test:feature-modules` after commit. Completes AC13.

Review round 1 (sonnet): APPROVED_WITH_WARNINGS, no CRITICAL. Applied W1 (DetailSheet wrapper passes its defaults into the base call so `identity.source` = "board", and sets the full fixed `status` object unless the caller passes one); W2 (`resetApiMock()` before the `ticketIntake.getConfig` default; hoisted non-api mocks reset separately). Verified: no api fn outside the old reset lists is stubbed in either file.

C5 verification (working tree = commit content):
- typecheck clean; biome clean
- focused MyWorkPage + MyWorkDetailSheet → `Test Files 2 passed (2)`, `Tests 50 passed (50)`
- `npm run test:coverage --workspace=client` → `Test Files 230 passed (230)`, `Tests 2314 passed (2314)`, `Lines 88.96% (10606/11921)`; cov-compare `NO_DROPS`, exit 0
- lines (baseline → C4 HEAD → C5): MyWorkPage.test 1004 → 981 → 911; MyWorkDetailSheet.test 1508 → 1469 → 1416; `it` counts 21/22 unchanged

### C6 plan (pre-review)

Audit (before planning): the URL literals asserted in `api.test.ts` and `api.tracker.test.ts` do not intersect (`grep -oE` of quoted `/api/...` paths per file, `comm -12` → empty). `api.test.ts` has no tracker/work-item endpoint test; its only tracker mention is the method-key list in "preserves all top-level and nested API method keys". So no cross-file pair asserts the same endpoint+method+body, even at baseline. The duplication that does exist is within each file:
1. `api.test.ts` "preserves fieldErrors for integer-array assigneeIds on ApiError" (`unified 400 body parsing`) and "preserves Board structured field errors" (`scoped board API paths`) both call `createCard(7, { columnId: 1, title })` → POST `/cards`, 400 with `fieldErrors` → assert `rejects.toMatchObject({ message, status: 400, fieldErrors })`. Remove the first; survivor: "preserves Board structured field errors".
2. `api.tracker.test.ts` "updateTrackerItem PATCHes with version" and "updateTrackerItem PATCHes project, phase, and date fields" both PATCH `/tracker/items/CA-1` and assert the body is sent verbatim. Merge into one test "updateTrackerItem PATCHes title, project, phase, dates and version" whose body has `title`, `projectId`, `phaseId`, `startDate`, `endDate`, `version` and `toEqual`s all of them; remove the other.
3. Both removals logged under "Removed tests" with the surviving test. No other test changes.
4. Verify: focused `api.test.ts` + `api.tracker.test.ts` (it count −1 each), typecheck, biome, full coverage + cov-compare NO_DROPS, both files below baseline (1749, 567); re-run the URL-intersection audit; `make check` + `test:feature-modules` after commit. AC11 PASS rests on the audit (cross-file intersection empty) on the commit.

Review round 1 (sonnet): APPROVED_WITH_WARNINGS, no CRITICAL. Confirmed no cross-file overlap beyond literals (`it.each` tables, multipart test, compat surface). Applied: honest AC11 evidence wording (already true at baseline); second audit via `grep -nE "tracker|work-items"`.

C6 verification (working tree = commit content):
- typecheck clean; biome clean
- focused `api.test.ts` + `api.tracker.test.ts` → `Test Files 2 passed (2)`, `Tests 89 passed (89)`
- `npm run test:coverage --workspace=client` → `Test Files 230 passed (230)`, `Tests 2312 passed (2312)` (2314 − 2 removed), `Lines 88.96% (10606/11921)`; cov-compare `NO_DROPS`, exit 0
- lines: api.test 1749 → 1724 (`it` 62 → 61); api.tracker.test 567 → 546 (`it` 25 → 24)

### C7 audit (orientation) and split

Test titles of all 11 files were listed side by side. Findings:
- Duplicate harness, not duplicate behavior, is the main overlap. All 6 `features/board/BoardContext.*.test.tsx` files repeat the same `vi.mock("../../api")` forwarding block (7–8 fns + `ticketIntake`/`focus` namespaces + local `ApiError`), the same `MockEventSource` (two variants: basic, and basic + `onopen`/`onmessage`), an identical `testUser` (same hash in all 6), and a `setupApiMocks` whose only differences are the workspace list, `getActivity` resolving `[]` vs `{ events: [] }`, and the `focus.getConfig` default.
- The 5 focus files repeat a `FocusSession` builder (`makeSession` ×3, `makeReadySession`, `makeBoardSession`/`makeTrackerSession`) that differ only in a few defaults.
- Duplicate test: `BoardContext.focusFlag.test.tsx` "sets true when getConfig resolves enabled:true" is covered by "defaults to false while getConfig is pending" in the same file (it resolves `{ enabled: true }` and asserts `"true"`).
- Not duplicates (different layer or different flag): FocusPage "Start fails 5xx" (UI) vs FocusSessionContext "exposes a retryable error when Start fails with 5xx" (context state); focusSeams "focus flags on the real provider" (`hasActiveFocusSession`/`focusSessionHydrated`) vs focusFlag (`focusModeEnabled`); focusSeams `membership.removed` fan-out vs guards membership auto-finish; attachments vs focusSeams fan-out (different events).
The whole of C7 needs more than 5 plan bullets, so it is split into C7a and C7b (same AC14; C7b closes it with the written report).

### C7a plan (pre-review)

1. New `client/src/features/board/boardContextHarness.test-support.ts` (only `features/board` tests import it, so no cross-module import). Exports `MockEventSource` (the superset class: `static instances`, `url`, `onopen`/`onmessage` null, `close = vi.fn()`), `testUser` (the identical `User`), and `setupBoardContextApi({ workspaces = [workspace A id 7], activity = { events: [] } } = {})` which stubs through `apiMock`: `getWorkspaces({ workspaces, invites: [] })`, `getBoard({ columns: [] })`, `getMetrics(null)`, `getActivity(activity)`, `getSettings({ settings: {} })`, `heartbeat({ ok: true })`, `getPresence({ users: [] })`, `ticketIntake.getConfig({ enabled: false })`, `focus.getConfig({ enabled: false })`.
2. Each of the 6 files: `vi.mock("../../api", ...)` → `apiModuleMock()` (real `ApiError`; saveCard's `(message, status, code)` calls match the real constructor); destructure only the api fns a test still references (`const mockFocusGetConfig = apiMock.focus.getConfig` where used); keep `vi.stubGlobal("EventSource", MockEventSource)` in each file with the imported class; import `testUser`; local `setupApiMocks` → `setupBoardContextApi` with that file's exact variant (focusGuard: workspaces 1+2, then `focus.getConfig` `{ enabled: true }`; viewMode: 7+9, activity `[]`; focusFlag: 7, activity `[]`; focusSeams keeps its `workspaces` parameter (default 7+99); attachments/saveCard: defaults). The `workspaceSelection` mocks stay local (they differ per file).
3. Remove `BoardContext.focusFlag.test.tsx` "sets true when getConfig resolves enabled:true"; survivor "defaults to false while getConfig is pending" (logged).
4. Semantics: the inline `ticketIntake.getConfig`/`focus.getConfig` defaults were set once at module load and never reset; now they are set in each `beforeEach` via the helper (files only use `vi.clearAllMocks`, which keeps implementations; focusFlag's explicit `mockFocusGetConfig.mockReset()` after setup stays).
5. Verify: focused 6 files (`it` counts unchanged except focusFlag −1), typecheck, biome (explicit paths), full coverage + cov-compare NO_DROPS, each file below baseline (245/190/238/469/368/274), `make check` + `test:feature-modules` after commit.

Review round 1 (sonnet): APPROVED_WITH_WARNINGS, no CRITICAL. Applied: no `any` in the harness, biome run on it explicitly; focusFlag keeps `mockFocusGetConfig.mockReset()` after the shared setup; confirmed `useBoardEventStream` assigns `onopen`/`onmessage`, so the superset `MockEventSource` is safe; `vi.stubGlobal` stays per file. Reviewer pointed C7b at two within-file candidates (FocusSessionContext version_conflict resume vs switchTo; guards deleted-finish 409/5xx).

C7a verification (working tree = commit content):
- typecheck clean (dropped `User` type imports the shared `testUser` made unused); biome clean
- focused 6 BoardContext files → `Test Files 6 passed (6)`, `Tests 30 passed (30)`
- `npm run test:coverage --workspace=client` → `Test Files 230 passed (230)`, `Tests 2311 passed (2311)` (2312 − 1 removed), `Lines 88.96% (10606/11921)`; cov-compare `NO_DROPS`, exit 0
- lines: attachments 238 → 177, focusFlag 190 → 123 (`it` 3 → 2), focusGuard 368 → 318, focusSeams 469 → 410, saveCard 274 → 208, viewMode 245 → 192; other `it` counts unchanged (2/5/7/8/6)

### C7b plan (pre-review)

1. New `client/src/shared/focusFixtures.test-support.ts` (kernel, because `pages/FocusPage.test.tsx` cannot deep-import `features/focus` — FM-RULE-4): `makeFocusSession(overrides)` with defaults id 1, `state: "ready"`, `accumulatedSeconds: 0`, `runningSince: null`, `version: 1`, `source: "board"`, `taskId: 481`, `taskKey: "CA-42"`, `returnPath: "/board/card/481"`, `finishedAt: null`; plus `FOCUS_RUNNING_SINCE = "2026-09-04T10:00:00.000Z"`.
2. FocusTimer.test: import `makeFocusSession as makeSession` (identical defaults). FocusEntryButton.test: `makeSession = (o = {}) => makeFocusSession({ version: 2, ...o })`. FocusPage.test: `makeSession = (o = {}) => makeFocusSession({ taskKey: "CAM-42", ...o })`.
3. FocusSessionContext.test: `makeReadySession` → `makeFocusSession({ id: 2, ...o })`; `makeRunningSession` → `makeFocusSession({ state: "running", accumulatedSeconds: 1200, runningSince: FOCUS_RUNNING_SINCE, version: 2, ...o })`; `makePausedSession` unchanged. Guards test: `makeBoardSession` → running/600/`FOCUS_RUNNING_SINCE`/v2; `makeTrackerSession` → id 2, running/300/`FOCUS_RUNNING_SINCE`/v1, tracker 77 "CAM-77" "/tracker/CAM-77". Every field equals today's literal.
4. Overlap report (closes AC14), recorded in the ledger: BoardContext harness consolidated (C7a); session builders consolidated (C7b); FocusSessionContext.test vs guards harness kept local (their `vi.hoisted` handler sets and mocked `subscribe*` hooks differ; sharing would need mock factories to import shared mutable state); within-file candidates kept: "version_conflict adopts the body session silently on resume" vs "switchTo version_conflict adopts ..." (different actions/endpoints), guards "deleted finish 409" vs "5xx" (different error branches); one duplicate test removed in total (C7a). No `it` removed in C7b.
5. Verify: focused 5 files (`it` counts unchanged), typecheck, biome (explicit paths), full coverage + cov-compare NO_DROPS, each file below baseline (391/787/259/571/650), `make check` + `test:feature-modules` after commit.

Review round 1 (sonnet): APPROVED_WITH_WARNINGS, no CRITICAL. Field-for-field match confirmed for every wrapper; no builder is called from a `vi.mock`/`vi.hoisted` factory. Applied: FocusTimer's now-unused `FocusSession` type import replaced by the fixture import; line counts checked per file.

C7b verification (working tree = commit content):
- typecheck clean; biome clean
- focused FocusTimer, FocusEntryButton, FocusPage, FocusSessionContext, FocusSessionContext.guards → `Test Files 5 passed (5)`, `Tests 72 passed (72)`
- `npm run test:coverage --workspace=client` → `Test Files 230 passed (230)`, `Tests 2311 passed (2311)`, `Lines 88.96% (10606/11921)`; cov-compare `NO_DROPS`, exit 0
- lines: FocusEntryButton 391 → 380, FocusSessionContext 787 → 773, FocusTimer 259 → 243, guards 571 → 567, FocusPage 650 → 639; `it` counts 9/24/7/15/17 unchanged

### AC14 overlap report (focus/board-context tests, 11 files)

| Overlap found | Files | Outcome |
|---|---|---|
| Same BoardProvider harness copied 6× (api forwarding block + local `ApiError`, `MockEventSource`, identical `testUser`, `setupApiMocks` variants) | the 6 `features/board/BoardContext.*.test.tsx` | Consolidated in C7a: `apiModuleMock()` + `features/board/boardContextHarness.test-support.ts` (`MockEventSource`, `testUser`, `setupBoardContextApi({ workspaces, activity })`); per-file variants passed as arguments |
| `FocusSession` builder copied 5× with 1–4 differing defaults | FocusTimer, FocusEntryButton, FocusPage, FocusSessionContext, FocusSessionContext.guards | Consolidated in C7b: `shared/focusFixtures.test-support.ts` (`makeFocusSession`, `FOCUS_RUNNING_SINCE`); thin per-file wrappers keep each file's defaults |
| Duplicate test: focusFlag "sets true when getConfig resolves enabled:true" ⊂ "defaults to false while getConfig is pending" | BoardContext.focusFlag | Removed (C7a), logged below |
| `workspaceSelection` module mocks | BoardContext.* | Kept local: 3 files replace the module, 3 wrap `importOriginal`, and `readSavedWorkspaceId`/`persistWorkspaceId` differ |
| FocusSessionContext.test vs guards harness (`vi.hoisted` state, `WorkspaceContext`/`ToastContext`/`../board` mocks, `createWrapper`) | FocusSessionContext.test, .guards | Kept local: the hoisted handler sets and the mocked `subscribe*` hooks differ per file; sharing would need mock factories to import shared mutable state |
| Same scenario at different layers (not duplicates) | FocusPage "Start fails 5xx" (UI) vs FocusSessionContext "retryable error when Start fails with 5xx" (state); FocusEntryButton "409 session_active" (dialog) vs FocusSessionContext "session_active adopts" (adoption); focusSeams vs guards `membership.removed` (fan-out vs auto-finish); focusSeams "focus flags on the real provider" (`hasActiveFocusSession`) vs focusFlag (`focusModeEnabled`) | Kept |
| Same file, different branch (not duplicates) | FocusSessionContext "version_conflict … on resume" (`focus.patch`, then next call uses adopted version) vs "switchTo version_conflict" (`focus.post`); guards "deleted finish 409" (`version_conflict` body branch) vs "5xx" (generic error branch) | Kept |

Net: 11 files 4442 → 4030 lines; 1 duplicate test removed; coverage unchanged (NO_DROPS).

## Closing gate (HEAD 98ebca2c)

Re-verification on HEAD 98ebca2c (2026-12-13):
- `npm run lint` → exit 0 (`Checked 1402 files … No fixes applied.`); `npm run typecheck` → exit 0; `npm run build` → exit 0
- `npm run test` → server `Test Files 175 passed | 99 skipped (274)`, `Tests 1766 passed | 550 skipped (2316)`; client `Test Files 230 passed (230)`, `Tests 2311 passed (2311)`; exit 0
- `npm run test:coverage --workspace=client` → `Lines 88.96% (10606/11921)`; cov-compare vs baseline JSON → `total 88.96% -> 88.96%`, `NO_DROPS`, exit 0
- `make check` → exit 0; `npm run test:feature-modules` → pass 156, fail 0
- AC10: `apiModuleMock` in the 6 files → 6; forwarding `vi.mock("…api", () =>` in them → 0; `apiMock.test.ts` → `Tests 8 passed (8)`
- AC11: `/api/…` path intersection api.test ∩ api.tracker.test → 0; `tracker|work-items` in api.test outside the method-key list → only prose strings (L675, L749, L778)
- AC12: `trackerFixtures.test-support` imported by 4/4 files; local `const persiapan` / `const releaseProject` / `name: "Feature"` → 0 in each
- AC13: `myWorkFixtures.test-support` imported by 2/2 files; local `function response` / `function LocationProbe` → 0 in each
- AC14: report present (C7 audit + AC14 overlap report); 11 files 4442 → 4030 lines
- Rule G: every touched test file below baseline (19 files listed by `git diff --name-only 112b8a0d..HEAD`, plus `api.test.ts` 1749 → 1724 and `api.tracker.test.ts` 567 → 546); only new test file is `shared/apiMock.test.ts`; 3 removed `it`s logged below
- Commit messages `112b8a0d..HEAD`: no closing keyword (all `refs #109`)

Independent audit (opus, 2026-12-13, HEAD 369b202a): **AUDIT: PASS**. AC10–AC14 MET; 0 closing keywords in 9 commits; A1 (#291 open) and A2 approvals present. Auditor re-ran: 21 touched test files 457 tests pass; full client coverage 230/2311, 88.96%, cov-compare NO_DROPS with all 493 baseline files matched; `make check` exit 0. Non-blocking notes:
- AC10: real `ApiError` instead of a stub accepted as meeting intent; no explicit user approval quoted for that reading (asked at the push/PR confirmation).
- AC11: condition already held at baseline (also at `c3b52503`, when the issue was written); reported as such.
- AC12: TrackerRow/TrackerCreateModal still define the same one-line `Backlog`/`High` vocab inline (the "values differ per file" note is true only for TrackerPage/TrackerProjectPage).
- AC14: FocusSessionContext.test and .guards keep identical local `testUser` (not mentioned in the report; harness kept local by design).
- Ledger C4 line notes were taken before the pre-commit biome pass: committed sizes at 4cbc605a are TrackerPage 2765, TrackerProjectPage 1409, TrackerRow 776 (all still below baseline).

## Removed tests

| Chunk | Removed test (file, baseline line) | Surviving test asserting the same behavior | Why |
|---|---|---|---|
| C6 | `api.test.ts` ~L1459 "preserves fieldErrors for integer-array assigneeIds on ApiError" | `api.test.ts` "preserves Board structured field errors" | Same call (`createCard(7, { columnId: 1, title })` → POST `/cards`), same 400 + `fieldErrors` pass-through assertion. `shared/apiRequest.ts` copies `fieldErrors` generically, so the dropped "assigneeIds must be an array of integers" wording exercised no distinct line. |
| C6 | `api.tracker.test.ts` ~L192 "updateTrackerItem PATCHes with version" and ~L210 "updateTrackerItem PATCHes project, phase, and date fields" | `api.tracker.test.ts` "updateTrackerItem PATCHes title, project, phase, dates and version" (merged) | Same endpoint + method; `trackerApi.ts` serializes the patch with an unconditional `JSON.stringify`. The merged test sends and `toEqual`s all six fields (title, projectId, phaseId, startDate, endDate, version). Net −1 test. |
| C7a | `features/board/BoardContext.focusFlag.test.tsx` "sets true when getConfig resolves enabled:true" | same file, "defaults to false while getConfig is pending" | The survivor resolves `focus.getConfig` with `{ enabled: true }` and waits for `focus-enabled` = "true" — the same `setFocusModeEnabled(true)` path; the removed test only skipped the pending phase. |

## Amendments

- A3 2026-12-13 AC10 reading confirmed: the helper's `ApiError` is the real class (not a hand-written stub). User chose "Push + PR, Closes #109 (Recommended)", whose option text stated the real `ApiError` reading counts as approved.
- A2 2026-12-13 AC12 location. Original: "... consolidated into one test-support module in `features/tracker/`." New: "... in `client/src/shared/`." Reason: the import wall (FM-RULE-4) scans test files, so `pages/*.test.tsx` cannot deep-import `features/tracker/`. User: "Amend: ke shared/ (Recommended)"; batch run continued through C7: "Lanjut batch (Recommended)".
- A1 2026-12-12 Item 2 "consider thresholds" DEFERRED — user: "Follow-up issue (Recommended)"; follow-up #291.
