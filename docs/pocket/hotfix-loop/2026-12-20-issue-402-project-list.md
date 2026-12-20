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
| AC2 | Edit in Project List appears on same ID in Workspace List. | PASS | Cross-view test @ 75d3d8e9 |
| AC3 | Per-phase reorder survives reload, same drag eligibility, Timeline opens correct detail. | PASS | Mixed reorder and Timeline @ 70e65df6 |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C1 | Shared grouped list | AC1 | AC2, AC3 | DONE | f67ef857 |
| C2 | Queued edits | — | AC2 | DONE | 6f7a64b7 |
| C2b | Share actual Workspace List rows | AC2 | — | DONE | 75d3d8e9 |
| C3 | Ordering and Timeline regression coverage | AC3 | — | DONE | 70e65df6 |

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
- C2b APPROVED round 1. Preserve column picker, use local imports and read back saved state.

- Uji kontrol Workspace List di proyek dan baca ulang item yang diedit melalui `UnifiedBoardList`.
- Pindahkan `UnifiedListMetadata` ke modul Tracker dan bagikan baris berisi tautan detail, status, serta menu properti dengan `UnifiedBoardList`.
- Hapus perubahan tampilan Tracker yang sementara, pertahankan grup fase dan drag proyek, serta aktifkan edit tanggal Board seperti Workspace List.
- Jalankan tes Project, UnifiedBoardList, Tracker, `make check`, dan typecheck.
- C2b DONE 75d3d8e9. Corrected FM-RULE-4 via board public export before finalizing local commit. make test-focused WORKSPACE=client FILE=src/pages/TrackerProjectPage.test.tsx → Tests 57 passed (57); FILE=src/features/board/UnifiedBoardList.test.tsx → Tests 12 passed (12); FILE=src/pages/TrackerPage.test.tsx → Tests 71 passed (71). make check → Feature module check passed. make typecheck exited 0.
- C3 APPROVED round 1. Verify neighbor and reload in original array order.

- Tambahkan tes campuran kartu Board dan tugas Tracker, termasuk tautan detail dan hak drag.
- Simulasikan simpan urutan lalu muat ulang halaman dari data tersimpan, dan pastikan urutan fase lain tetap sama.
- Jalankan ulang tes Project termasuk navigasi Timeline, `make check`, dan typecheck.
- C3 DONE 70e65df6. make test-focused WORKSPACE=client FILE=src/pages/TrackerProjectPage.test.tsx → Tests 58 passed (58). make check → Feature module check passed. make typecheck exited 0.

## Closing verification

- HEAD 58d4b368 (last code 70e65df6), make test-gate exit 0. Server: Tests 1894 passed | 91 skipped (1985). Client: Tests 2944 passed (2944). Additional suites: 163 passed, 192 passed.
- make test-focused WORKSPACE=client FILE=src/pages/TrackerProjectPage.test.tsx → Tests 58 passed (58). FILE=src/features/board/UnifiedBoardList.test.tsx → Tests 12 passed (12). make build → built in 1.63s.
- Ardia PR demo: project 190 showed No phase, PD-1, status and More properties. Before and after main-area screenshots checked. Cross-view persistence and reorder reload tests use simulated API state.
- Independent AUDIT: PASS. AC1 MET (filter, phase defaults), AC2 MET (CA-1 rollback and Workspace readback), AC3 MET (mixed rows, reload, Timeline). No closing keywords.
- Proactive Sonnet bug hunt: CLEAN. No confirmed findings across editor context, stale loads, mixed-source ordering, imports and mutation routing. Project page suite: 58 passed.
