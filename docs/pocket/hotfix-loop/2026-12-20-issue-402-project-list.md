# Hotfix Loop — #402 Project List

- Issue: https://github.com/rfxlamia/camel/issues/402
- Branch: feat/402-project-list
- Baseline SHA: f6e3222de086403477b07b9900a170fc4a3d99c9
- Education: implement-by-agent
- Sync: off
- Pacing: batch through completion authorized by AGENTS.md

## Acceptance Criteria (frozen 2026-12-20)

| AC | Statement | Status | Evidence |
|---|---|---|---|
| AC1 | Project List filters to current project, defaults to phase including No phase, group creation inherits project and phase. | PASS | Project tests @ f67ef857 |
| AC2 | Edit in Project List appears on same ID in Workspace List. | FAILING | — |
| AC3 | Per-phase reorder survives reload, same drag eligibility, Timeline opens correct detail. | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C1 | Shared grouped list | AC1 | AC2, AC3 | DONE | f67ef857 |
| C2 | Shared item editing | AC2 | — | IN_PROGRESS | — |
| C3 | Ordering and Timeline regression coverage | AC3 | — | TODO | — |

## Amendments

None.

## Log

- 2026-12-20 advisor approval: Sonnet confirmed all three issue criteria and preservation of directory, Timeline and milestones. Verify via focused tests and UI.
- C1 APPROVED round 1, no critical findings. Update outdated assertions, test filter reset and retain empty CTA.

- Tambahkan tes halaman terlebih dahulu untuk filter fase, Tanpa fase kosong, isolasi proyek, dan nilai awal saat membuat tugas.
- Ekstrak tata letak, filter grup, dan kolom `TrackerItemsList` agar kedua halaman memakai komponen yang sama.
- Gunakan komponen itu di `TrackerProjectPhaseList` dengan grup fase dan Tanpa fase, pertahankan editor, pembuatan tugas, dan drag per fase.
- Jalankan tes halaman proyek dan Workspace List serta `make check`.
- C1 DONE f67ef857. make test-focused WORKSPACE=client FILE=src/pages/TrackerProjectPage.test.tsx → Tests 2 failed | 55 passed (57) before, Tests 57 passed (57) after. FILE=src/pages/TrackerPage.test.tsx → Tests 71 passed (71). make check → Feature module check passed. Exit 0.
