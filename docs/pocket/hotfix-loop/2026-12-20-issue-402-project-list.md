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
| C2 | Queued edits | — | AC2 | DONE | 6f7a64b7 |
| C2b | Share actual Workspace List rows | AC2 | — | IN_PROGRESS | — |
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
- C2 APPROVED round 1. Share queue with Timeline, match Workspace date handling and verify rollback.

- Ganti tes lama yang melarang editor dengan tes edit prioritas dan verifikasi ID serta versi item yang disimpan.
- Gunakan `createTrackerItemChanges` dengan antrean dan state proyek, serta muat label dan anggota untuk editor.
- Bagikan konfigurasi `TrackerRow` antara Workspace List dan kedua jenis baris proyek lewat context, tanpa mengubah pembungkus drag.
- Uji penyimpanan, kegagalan, dan identitas item di kedua halaman, lalu jalankan `make check` dan typecheck.
- C2 DONE 6f7a64b7. make test-focused WORKSPACE=client FILE=src/pages/TrackerProjectPage.test.tsx → Tests 57 passed (57). FILE=src/pages/TrackerPage.test.tsx → Tests 71 passed (71). FILE=src/features/tracker/useTrackerListData.test.ts → Tests 5 passed (5). make check → Feature module check passed. make typecheck exited 0. AC2 still FAILING: TrackerPage is separate from UnifiedBoardList. Add C2b to replace provisional Tracker presentation with the actual shared Workspace List row.
