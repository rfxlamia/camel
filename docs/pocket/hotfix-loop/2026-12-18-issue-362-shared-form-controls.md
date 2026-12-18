# Hotfix Loop — #362: [UI Refactor] Standardize theme-aware form controls and selection primitives

- Issue: https://github.com/rfxlamia/camel/issues/362
- Branch: refactor/362-shared-form-controls
- Baseline SHA: f30ad5a
- Education: implement-by-agent
- Sync: off (AGENTS.md loop default)
- Pacing: batch run authorized from the start (AGENTS.md loop default)
- V rule: tests first, then logic; at least one e2e (scripts/e2e/*.e2e.mjs, runs in CI ui-screenshots job only; Playwright browsers can't download in the thread container).
- PR size: the repo keeps PRs at 20 files or fewer. The full issue touches ~40 files, so it ships in waves. Wave 1 (this PR, C1–C6) delivers the shared contract plus the issue's named first consumers and ships `Refs #362` with the remaining AC listed open. Later waves migrate the remaining audit candidates and close the issue.

## Assumed defaults (flag to V)
- D1 Theme radius tokens: `rounded-field` (inputs/selects/textareas, = radius-md), `rounded-chip` (selectable chips, Pastel pill, Apple radius-md), `rounded-toolbar` (toolbar controls, Pastel pill, Apple radius-md). Apple's utility-class rule that reshapes `.rounded-full` text buttons no longer has to match migrated controls.
- D2 Sizes: `default` (px-3 py-2 text-sm, settings forms), `compact` (h-9 px-2.5 text-sm, rows and inline selects), `toolbar` (h-9, coarse h-11, px-3.5 text-sm).
- D3 Select stays native (`appearance-none` + one shared chevron icon). Searchable pickers stay on TrackerPropertyPicker.
- D4 Neutral chip tone maps to semantic tokens (bg-subtle / text-content / hover:bg-contrast), selected ring `ring-content`, focus outline `outline-focus`; identical in Pastel, correct in Apple Dark.

## Acceptance Criteria (frozen 2026-12-18; numbering follows the issue's AC order)

| AC | Statement | Verify | Status | Evidence |
|----|-----------|--------|--------|----------|
| AC1 | An audit doc in docs/ lists client form/selection controls with file paths, marks each as migrated, migration candidate (with planned wave) or intentional exception (with reason). | file review | FAILING | — |
| AC2 | `client/src/shared/ui/` exports Input, Select, Textarea and a selectable Chip (plus FormField). Their classes use semantic theme tokens (surface/content/field/focus/line/subtle/disabled/radius tokens), no raw `neutral-*`/`primary-*`/`white` colours. | unit test + grep | FAILING | — |
| AC3 | InviteMemberSection and MemberRow render the same shared Select (default vs compact variant): same chevron, same border/focus/disabled treatment; InviteMemberSection.tsx and MemberRow.tsx contain no local chevron SVG and no `appearance-none`. | unit test | FAILING | — |
| AC4 | Board filter chips (FilterChipGroup and Due this week) render the shared Chip; shared/ui imports nothing from features/; label/assignee/project semantics, toggle and clear stay in features/board. | unit test + `make check` + grep | FAILING | — |
| AC5 | My Work toolbar and new-task target controls use shared components; no radius-class substitution (`replace\(\s*["'/]rounded`) remains in client/src; every surface the issue names (ProfileDetails, PasswordSettings, TimezoneSection, CardDateFields, TrackerDateFields, ColumnSettings, ColumnStatusRoleField, BoardToolbar, TrackerPropertyPicker search) and every other audit candidate uses shared components, unless the audit marks it an exception with a reason from the issue's allowed list (native browser behaviour, specialized editor). | grep + unit test | FAILING | — |
| AC6 | No new searchable picker/listbox is introduced; TrackerPropertyPicker/CardOptionList remain the single searchable picker path (reused or generalized). | diff review | FAILING | — |
| AC7 | Shared controls define size, radius, padding, border, typography and normal/hover/focus/disabled/invalid (fields) and selected (chip) states centrally; consumers pass no radius/padding overrides for these. | unit test | FAILING | — |
| AC8 | In Pastel Light, Apple Light and Apple Dark the migrated controls share one radius/height per variant within the theme while themes differ (Apple uses its own radius); at 375px wide the migrated rows don't clip or overlap. | e2e (computed styles per theme, 375px) + CI screenshots | FAILING | — |
| AC9 | Keyboard/touch behaviour, accessible names/states (aria-pressed, aria-invalid, aria-describedby, labels), focus behaviour, validation, permissions and filter behaviour of migrated consumers are unchanged (existing consumer tests pass unchanged in intent). | unit tests + existing e2e | FAILING | — |
| AC10 | Switching theme/mode keeps form drafts, typed values and selections in shared controls, and application state (e.g. active Board filters, route) — no remount. | unit test + e2e | FAILING | — |
| AC11 | Focused tests, existing Board filter regression (incl. Clear all #336, board-filters e2e), client lint, typecheck, build and `make test-gate` pass; CI green. | commands + CI | FAILING | — |
| AC12 | Creative brief documents the shared control contract (variants, radius tokens, states) and any intentional design changes. | file review | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Theme radius tokens + shared Input/Textarea/Select/FormField in shared/ui with state tests | — | AC2, AC7, AC10 | DONE | e893449 |
| C2 | Shared selectable Chip; Board filter chips + Due this week use it | AC2, AC4 | AC7 | DONE | b4fc583 |
| C3 | Invite Member + Manage Members use shared Select/Input/FormField | AC3 | AC9 | TODO | — |
| C4 | My Work toolbar + new-task target controls use shared controls (toolbar/compact) | — | AC5 | TODO | — |
| C5 | e2e form-controls (themes, 375px, theme switch keeps draft + filters) | AC8, AC10 (re-check at final gate) | AC9 | TODO | — |
| C6 | Audit doc + creative brief contract section | AC1, AC12 | AC6 | TODO | — |
| W2 | Later wave(s), split into real chunks before running: migrate remaining audit candidates (settings forms, Board column settings/toolbar/date, duplicate input class constants, Tracker fields/picker search) | AC5, AC7, AC9 | — | TODO (next PR) | — |

AC6 and AC11 complete at the closing gate (diff review / gate commands). AC7 and AC9 complete in the last migration wave; AC8 and AC10 are re-checked at the final gate. Wave 1's PR ships `Refs #362`; AC5 stays FAILING (not DEFERRED); the loop's closing gate runs at the final wave.

## Log
- 2026-12-18 AC list: advisor round 1 RETURNED (AC5 audit loophole, AC10 narrower than issue, chunk ownership); fixed. Round 2 advisor approval: "all round-1 returns are fixed; only the AC1/AC12 recheck in W2 is noted." Frozen 2026-12-18. W2 must update audit doc + brief; AC1/AC12 re-checked at final gate.
- 2026-12-18 C1 plan reviewed (APPROVED round 1, 4 WARNINGs applied). Plan: (1) tests red-first in shared/ui/formControls.test.tsx: token + variant classes (default `px-3 py-2 text-sm`, compact `h-9 px-2.5 text-sm`, toolbar `h-9 any-pointer-coarse:h-11 px-3.5 text-sm rounded-toolbar` without rounded-field), aria-invalid-driven invalid state (ok-state hover/focus gated by `not-aria-invalid:`/`enabled:`; invalid wins over disabled), disabled, no raw colour utilities (regex limited to colour utilities, error-500 allowed), Select native + `appearance-none` + one ChevronDown `data-slot="select-chevron"` + pr-9/pr-8, consumer className on wrapper `relative inline-block`, select `w-full`; Input `leadingIcon` + pl-9; FormField render-prop children(fieldProps) merging consumer id/aria-describedby, aria-invalid only on error; CSS fs check of radius tokens. Theme continuity case goes in features/settings/ThemeContinuity.test.tsx (shared/ui must not import features). (2) index.css `--ui-radius-field/chip/toolbar` + `@theme inline --radius-*`; apple.css chip/toolbar = radius-md. (3) shared/ui/formControls.tsx (fieldClass, Input, Textarea, Select, FormField; `variant` prop) + index.ts; comment that atomClasses input atoms go away in W2. (4) verify focused red/green, make check, typecheck, build + grep `.rounded-field`.
- 2026-12-18 C1 DONE e893449. Verify: `make test-focused WORKSPACE=client FILE=src/shared/ui/formControls.test.tsx` red first (module missing), then "16 passed"; ThemeContinuity.test.tsx "1 passed" (Input draft + Select "admin" survive Apple + dark, same node); `make check` exit 0; `make typecheck` ok; `npx vite build` exit 0 and built CSS contains `.rounded-field{border-radius:var(--ui-radius-field)}` and `.rounded-toolbar`. AC2/AC7/AC10 advanced, still FAILING.
- 2026-12-18 C2 plan reviewed (APPROVED round 1; 1 WARNING applied: keep `transition-[scale,box-shadow] duration-150 ease-out`). Plan: (1) tests red first: shared/ui/Chip.test.tsx (button type=button, aria-pressed, base `inline-flex h-7 max-w-full items-center gap-1.5 rounded-chip text-sm font-semibold` + transition + `focus-visible:outline-focus` + `active:scale-[.97] motion-reduce:transition-none`; default tone `bg-subtle text-content hover:bg-contrast`, `tone` replaces it; selected `ring-2 ring-content` + one aria-hidden `data-slot="chip-check"`; `px-2.5`, `inset="leading"` → `pr-2.5 pl-1`; `leading` before `truncate` label; className/onClick/tabIndex/onFocus pass through; no raw palette colours); BoardFilterControls.test.tsx: Due this week + Label chip have `rounded-chip`, not `rounded-full`, pressed toggle shows chip-check. (2) shared/ui/Chip.tsx `chipClass` + `Chip` (ComponentPropsWithRef<"button">, props spread before type/aria-pressed) + index.ts. (3) FilterChipGroup and Due this week render Chip; filterChipClass/NEUTRAL_TONE removed; board logic unchanged. (4) apple.css: add `.rounded-chip` to the pill selector so Apple chips keep 12px padding-inline. (5) verify focused board + Chip tests, make check, build grep `.rounded-chip`.
- 2026-12-18 C2 DONE b4fc583. Verify: Chip.test.tsx red (module missing) then "9 passed"; BoardFilterControls.test.tsx red (new shared-chip case failed) then "11 passed"; BoardActiveFilters "5 passed"; BoardPageSurface.filters "8 passed"; full client vitest "283 files, 2775 passed"; make check exit 0; typecheck ok; build exit 0 with `.rounded-chip{border-radius:var(--ui-radius-chip)}` and the Apple pill rule now covering .rounded-chip. AC4 met in code (Board filter chips + Due this week use shared Chip; shared/ui imports nothing from features; domain logic stays in board); AC2 met in code (Input/Select/Textarea/FormField/Chip exported). Both stay FAILING until re-verified at the gate (AC4 also needs board-filters e2e in CI).
