# Hotfix Loop — #262: Redesign Tracker and Projects for Camel 2.0

- Issue: https://github.com/rfxlamia/camel/issues/262
- Branch: feat/262-tracker-redesign
- Baseline SHA: 0c45377f536a8254d53315c51315d3cfee49f93b
- Education: implement-by-agent (no Pocket Education section in project guidance)
- Sync: off
- Pacing: checkpoint
- Test cadence: focused tests per remaining chunk; full default suite at final HEAD, per user instruction on 2026-12-10.
- Design reference: local `docs/camel-2.0/tracker-redesign.html`, approved group-index version.

## Acceptance Criteria (frozen 2026-12-10)

All criteria were approved in this session before issue creation. The source for each statement is the corresponding checklist item in issue #262.

| AC | Statement | Verification | Status | Evidence |
|----|-----------|--------------|--------|----------|
| AC1 | The Items tab shows a group index beside the list on desktop and compact filters without page overflow on mobile. All items, the groups, and their counts reflect search and the selected Status, Project, or Priority grouping. | TrackerPage Vitest suite and Chromium desktop/mobile layout check using representative item groups. | PASS | 112 focused tests, four Chromium widths, and full suite passed @ `3ee24c68ad88fcbe1898b13c741386ba4f6108ec`. |
| AC2 | Pastel group surfaces make task titles the primary row content. Tracker status and Board column remain distinguishable. Group collapse, group-scoped item creation, and inline editing continue to work. | TrackerPage Vitest suite and visual review of representative Board and Tracker rows. | PASS | 158 focused tests and Chromium at 375px and 1280px passed @ `cbb9b423691a2f265930187463a29210f59f3d9b`. |
| AC3 | Project cards use the same project colors as the sidebar and show progress derived from existing data. Empty projects show “No tasks”. | Project card and sidebar assertions for matching colors, derived progress, and empty state. | PASS | Shared ID 7 palette and empty, canceled, unfinished, and mixed progress covered by 138 passing tests @ `0baedf81f2cb34971af2cb597b0108e05fba0d6f`. |
| AC4 | Phase colors agree between the project List and Timeline. Phase edits, item ordering, and milestones continue to work. | TrackerProjectPage and Timeline suites plus List/Timeline color comparison. | PASS | 67 focused tests and computed color agreement at 375px and 1280px @ `37535c2a9012dd0817e8d5daf8e3a74459627617`. |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Responsive Items group index and filtering | AC1 | — | DONE | `3ee24c68ad88fcbe1898b13c741386ba4f6108ec` |
| C2 | Pastel groups and task-first rows | AC2 | — | DONE | `cbb9b423691a2f265930187463a29210f59f3d9b` |
| C3 | Project cards aligned with sidebar palette | AC3 | — | DONE | `0baedf81f2cb34971af2cb597b0108e05fba0d6f` |
| C4 | Consistent phase treatment in List and Timeline | AC4 | — | DONE | `37535c2a9012dd0817e8d5daf8e3a74459627617` |

## Log

- 2026-12-10: Criteria and issue creation approved (“setuju, lanjutkan”). Created and linked issue #262. Baseline on Node v22.23.4: TrackerPage, TrackerProjectPage, and TrackerTimeline suites returned `Test Files  3 passed (3)` and `Tests  125 passed (125)`.

## Amendments

None.

## C1 plan review

- 2026-12-10: Sync confirmed off (“Simpan progres lokal saja”).
- 2026-12-10: Independent plan review APPROVED in round 1 with zero critical findings. Reviewed plan verbatim:

  - Tambahkan tes integrasi `TrackerPage` untuk pilihan **All items**, filter grup, hitungan hasil pencarian, dan perpindahan antara grouping **Status**, **Project**, dan **Priority**. Jalankan tes baru dan pastikan gagal karena indeks belum tersedia.
  - Pindahkan render grup Items dari `TrackerPage` ke `TrackerItemsList` di modul Tracker. Gunakan hasil pencarian dan `groupItems` yang sudah ada sebagai sumber tunggal untuk indeks dan daftar, termasuk aturan grup kosong.
  - Simpan pilihan indeks di `TrackerItemsList` berdasarkan key grup yang stabil. Kembali ke **All items** ketika grouping berubah atau grup pilihan tidak lagi tersedia. Pertahankan state collapse dan handler edit yang saat ini dikelola halaman.
  - Tampilkan tombol indeks di kiri daftar pada desktop dan grid ringkas pada ponsel. Letakkan kepala kolom di atas area daftar agar tetap sejajar dengan baris setelah lebar halaman terbagi.
  - Jalankan kembali suite `TrackerPage`, verifikasi susunan desktop dan ponsel di Chromium, lalu jalankan suite penuh Node 22, typecheck client, dan guard repositori.

- Review warnings accepted: clear stale selected group keys, disambiguate existing section queries, retain empty-project and fresh-status behavior, and verify long names at 375px and header alignment with desktop shell constraints.

- C1 red: `npm run test --workspace=client -- src/pages/TrackerPage.test.tsx -t 'group index'` exited 1 with `Tests  2 failed | 75 skipped (77)` and `Unable to find role="group" and name "Filter items by status"`. The zero-results regression independently failed with `Unable to find an accessible element with the role "button" and name "All items, 0 items"` before moving the search empty state into the list.
- C1 focused verification on Node 22.23.4: `npm run test --workspace=client -- src/pages/TrackerPage.test.tsx src/features/tracker/TrackerRow.test.tsx` → `Test Files  2 passed (2)`, `Tests  112 passed (112)`. `npm run typecheck --workspace=client` exited 0 after narrowing the test option queries to exact-name regexes.
- C1 Chromium verification used the real list, toolbar, and row components in a temporary Vite fixture, including a 238 px shell sidebar at desktop widths, a long status name, and Board and Tracker items. Reproduce by checking the same component layout and testing keyboard activation, All items, and a no-match search. Output:
  ```
  375px: layout, long-label wrapping, no page overflow, keyboard filter/reset, zero search count passed
  1024px: layout, long-label wrapping, no page overflow, keyboard filter/reset, zero search count passed
  1280px: layout, long-label wrapping, no page overflow, keyboard filter/reset, zero search count passed; columns align
  1440px: layout, long-label wrapping, no page overflow, keyboard filter/reset, zero search count passed; columns align
  ```
- C1 guard verification, `make check`: `Checked 1259 files`, `Work item mutation routing check passed.`, `Event write routing check passed.`, and `Feature module check passed.` Exit 0.
- C1 client build, `npm run build --workspace=client`: `✓ built in 11.86s`. Vite reported its chunk-size warning.

- C1 full verification, Node 22.23.4, `ANTHROPIC_THINKING_ENABLED=true npm run test` exit 0:
  ```
  # pass 41
  # fail 0
   Test Files  163 passed | 89 skipped (252)
        Tests  1643 passed | 491 skipped (2134)
   Test Files  192 passed (192)
        Tests  1811 passed (1811)
  # pass 156
  # fail 0
  ```
- 2026-12-10: C1 DONE at `3ee24c68ad88fcbe1898b13c741386ba4f6108ec`, `feat(tracker): add responsive group index (refs #262)`. The commit tree matches the verified staged tree. Pre-commit output: `Checked 6 files in 106ms. No fixes applied.` AC1 PASS. AC2–AC4 remain open. Checkpoint before C2.

## C2 plan review

- 2026-12-10: Resumed on the C1 commit with no tracked edits and no issue amendments. User requested focused verification per intermediate chunk and the full suite only after all chunks. Focused baseline on Node 22.23.4: `Test Files  3 passed (3)`, `Tests  156 passed (156)`.
- Round 1 BLOCKED: the vocabulary GET does not serialize slots, and Backlog and Todo share a category. The revised plan handles the real response with a category and canonical-name fallback.
- Round 2 APPROVED, zero critical findings. Reviewed plan verbatim:

  - Tambah tes regresi untuk warna grup bawaan dengan fixture seperti respons API, posisi judul dan metadata Board, serta keterbacaan status Tracker saat daftar dikelompokkan menurut proyek atau prioritas. Jalankan tes baru sebelum implementasi.
  - Di `TrackerSection`, gunakan token pastel Camel dari slot status bila ada. Untuk respons tanpa slot, gunakan kategori dan nama bawaan Backlog untuk membedakannya dari Todo, dengan fallback aman untuk kategori lainnya. Pertahankan label, ikon, jumlah, dan kontrol tambah serta collapse.
  - Di `TrackerRow` dan `TrackerRowShell`, tampilkan judul sebagai teks utama dan pindahkan ID item serta kolom Board ke baris metadata. Pertahankan status sebagai kontrol edit, dengan nama status terlihat ketika header grup tidak menyebutkannya.
  - Sejajarkan kepala kolom dengan baris yang kini memiliki inset. Pertahankan akses ke kontrol edit pada layar sempit dan urutan item di detail proyek.
  - Verifikasi dengan tes Tracker yang relevan dan pemeriksaan singkat di Chromium untuk desktop dan ponsel. Jalankan typecheck dan guard hanya untuk perubahan yang relevan.

- Review warnings accepted: group glyph on white, no clipping of outlines or pickers, use a Board row whose Tracker status and Board column differ, preserve overlay navigation and separate edit/drag controls, and verify touch width and desktop column coordinates.

- C2 red: focused new/updated tests exited 1 with `Tests  3 failed | 111 skipped (114)`. Failures were the missing pastel surfaces, absent `Tracker: Todo` metadata in non-status groups, and the old `Board · In Progress` label.
- C2 Chromium fixture used the real Tracker list, toolbar, and rows with slotless vocabulary, a long status name, and a Board item with a different long column name. Initial 375px touch verification found a 574px document width. Inspecting grid tracks confirmed the new implicit list column was sizing to its contents. Constraining it to a single shrinkable track fixed overflow while preserving wrapped metadata. Final output:
  ```
  375px: four distinct pastels, title-first row, separate Tracker/Board labels, keyboard editing, and no horizontal overflow passed; touch menu opens
  1280px: four distinct pastels, title-first row, separate Tracker/Board labels, keyboard editing, and no horizontal overflow passed; columns align
  ```

- C2 focused verification, Node 22.23.4: `npm run test --workspace=client -- src/pages/TrackerPage.test.tsx src/features/tracker/TrackerRow.test.tsx src/pages/TrackerProjectPage.test.tsx` → `Test Files  3 passed (3)`, `Tests  158 passed (158)`. Client typecheck exited 0; Biome reported `Checked 7 files in 86ms. No fixes applied.`; mutation and feature-module guards each reported `passed.` Full suite deferred to the closing gate as requested.
- 2026-12-10: C2 DONE at `cbb9b423691a2f265930187463a29210f59f3d9b`, `style(tracker): add pastel groups and title-first rows (refs #262)`. Hook output: `Checked 7 files in 86ms. No fixes applied.` Commit tree matches the verified staged tree. AC2 PASS. AC3 and AC4 remain open. Checkpoint before C3.

## C3 plan review

- 2026-12-10: Resumed on the C2 commit with no tracked edits and no issue amendments. Focused sidebar baseline on Node 22.23.4: `Test Files  1 passed (1)`, `Tests  14 passed (14)`.
- Independent plan review APPROVED in round 1, zero critical findings. Reviewed plan verbatim:

  - Tambah tes yang mengunci warna untuk ID proyek yang sama di sidebar dan kartu, serta membedakan proyek kosong dari proyek yang progresnya 0%.
  - Pindahkan palet berbasis ID dari `SidebarProjects` ke helper bersama. Pertahankan urutan warna yang sudah dipakai sidebar.
  - Di `TrackerProjectCard`, pakai warna itu untuk permukaan pastel, ikon, dan isi bar progres. Gunakan `rollup()` yang sudah ada, serta tampilkan `No tasks` untuk kartu kosong.
  - Jalankan tes terfokus untuk kartu, sidebar, dan detail proyek, ditambah typecheck serta guard yang relevan.

- Review warnings accepted: pin the same ID in both surfaces; cover canceled-only, unfinished, and mixed rollups; preserve shared empty progress rendering and default phase progress styles.

- C3 red: `npm run test --workspace=client -- src/pages/TrackerPage.test.tsx -t 'project card palette|an empty project card'` exited 1 with `Tests  2 failed | 78 skipped (80)`. The card lacked the sky surface and the empty card still rendered both `No tasks` and `0 tasks`.
- C3 focused verification on Node 22.23.4: `npm run test --workspace=client -- src/pages/TrackerPage.test.tsx src/layout/sidebar/Sidebar.test.tsx src/pages/TrackerProjectPage.test.tsx` → `Test Files  3 passed (3)`, `Tests  138 passed (138)`. Client typecheck exited 0. Feature-module guard output: `Feature module check passed.` Full suite deferred to final HEAD per user instruction.
- 2026-12-10: C3 DONE at `0baedf81f2cb34971af2cb597b0108e05fba0d6f`, `style(tracker): match project cards to sidebar colors (refs #262)`. Pre-commit output: `Checked 6 files in 127ms. No fixes applied.` Commit tree matches the verified staged tree. AC3 PASS. AC4 remains open. Checkpoint before C4.

## C4 plan review

- 2026-12-10: Resumed on the C3 commit with no tracked changes and no issue amendments.
- Independent plan review APPROVED in round 1, zero critical findings. Reviewed plan verbatim:

  - Tambah tes yang membuka List dan Timeline untuk proyek yang sama. Tes akan membandingkan dua fase berbeda serta grup `No phase`.
  - Pakai ulang palet Tracker dengan ID fase sebagai penentu warna agar nama atau posisi fase bisa berubah tanpa mengganti warnanya. `No phase` memakai warna netral.
  - Terapkan aksen itu ke header dan progres fase di List, serta ke header dan batang jadwal di Timeline. Pertahankan perhitungan tanggal, milestone, dan kontrol pengurutan yang sudah ada.
  - Jalankan tes edit fase, urutan item, dan milestone. Setelah commit C4, verifikasi ulang seluruh kriteria dan jalankan audit independen.

- Review warnings accepted: assert actual Timeline track and fill as well as headings, update the old phase progress styling assertions without removing date and percentage coverage, preserve focus and drag wrappers, and include the timeline model suite.
- C4 focused baseline `npm run test --workspace=client -- src/features/tracker/TrackerTimeline.test.tsx src/features/tracker/TrackerTimelinePanel.test.tsx`: `Test Files  2 passed (2)`, `Tests  12 passed (12)`.
- C4 red: `npm run test --workspace=client -- src/pages/TrackerProjectPage.test.tsx -t 'same phase colors|rollup percentage and a derived date range'` exited 1: `Tests  2 failed | 43 skipped (45)`, each failing the missing phase-color assertion.
- C4 focused verification, Node 22.23.4: `npm run test --workspace=client -- src/pages/TrackerProjectPage.test.tsx src/features/tracker/TrackerTimeline.test.tsx src/features/tracker/TrackerTimelinePanel.test.tsx src/features/tracker/trackerTimelineModel.test.ts` → `Test Files  4 passed (4)`, `Tests  67 passed (67)`; client typecheck exited 0.
- Chromium fixture output at 375px and 1280px: `two phase colors and neutral No phase match across List header, Timeline header and date bars; fills match, milestone renders and no page overflow.`

- 2026-12-10: C4 DONE at `37535c2a9012dd0817e8d5daf8e3a74459627617`, `style(tracker): carry phase colors across project views (refs #262)`. Pre-commit output: `Checked 8 files in 145ms. No fixes applied.` Commit tree matches the verified staged tree. AC4 PASS.

## Closing gate evidence on 37535c2a9012dd0817e8d5daf8e3a74459627617

Tracked tree clean. Pre-existing untracked notes were left out of the commit and do not enter the checked tree. The temporary Chromium fixture was removed after the run.

```
AC1 375px: index placement, long group name, keyboard filtering, zero-count search, and no page overflow passed.
AC2 375px: distinct pastels, title above Board metadata, independent Tracker status, keyboard editing, touch properties menu, and no page overflow passed.
AC3 375px: sky accent rendered, active project 20%, empty project shows No tasks without a bar.
AC4 375px: two phase colors and neutral No phase match across List header, Timeline header and date bars; fills match, milestone renders and no page overflow.
AC1 1024px: index placement, long group name, keyboard filtering, zero-count search, and no page overflow passed.
AC1 1280px: index placement, long group name, keyboard filtering, zero-count search, and no page overflow passed.
AC2 1280px: distinct pastels, title above Board metadata, independent Tracker status, keyboard editing, column alignment, and no page overflow passed.
AC3 1280px: sky accent rendered, active project 20%, empty project shows No tasks without a bar.
AC4 1280px: two phase colors and neutral No phase match across List header, Timeline header and date bars; fills match, milestone renders and no page overflow.
AC1 1440px: index placement, long group name, keyboard filtering, zero-count search, and no page overflow passed.
```

- Final focused command: `npm run test --workspace=client -- src/pages/TrackerPage.test.tsx src/features/tracker/TrackerRow.test.tsx src/layout/sidebar/Sidebar.test.tsx src/pages/TrackerProjectPage.test.tsx src/features/tracker/TrackerTimeline.test.tsx src/features/tracker/TrackerTimelinePanel.test.tsx src/features/tracker/trackerTimelineModel.test.ts`.
  ```
  Test Files  7 passed (7)
       Tests  196 passed (196)
  ```
- Full default suite on Node 22.23.4, `ANTHROPIC_THINKING_ENABLED=true npm run test`:
  ```
  # pass 41
  # fail 0
   Test Files  163 passed | 89 skipped (252)
        Tests  1643 passed | 491 skipped (2134)
   Test Files  192 passed (192)
        Tests  1815 passed (1815)
  # pass 156
  # fail 0
  ```
- Final `npm run typecheck && make check && npm run build` exited 0. Output included `Checked 1260 files in 914ms. No fixes applied.`, `Work item mutation routing check passed.`, `Event write routing check passed.`, `Feature module check passed.`, and `✓ built in 8.62s`. The build printed warnings about Rollup chunking and eval in lottie-web.

- Independent audit: **AUDIT: PASS**. AC1–AC4 MET. No closing keywords in the four chunk commit messages. The auditor traced group-scoped Add item wiring through the form payload.
- Supplemental AC2 verification on the same HEAD: a temporary TrackerPage Vitest fixture clicked group-scoped Add item and submitted for both a non-default status group and a project group. It asserted the sent status ID and project ID respectively. Output: `Test Files  1 passed (1)`, `Tests  2 passed | 80 skipped (82)`. The fixture was removed without changes to tracked files.
- PR body prepared at `/tmp/camel-262-pr-body.md`. Awaiting authorization to push and open the PR.
- User authorized the push and PR (“ya push dan buat pr”). Pushed the audited HEAD and opened https://github.com/rfxlamia/camel/pull/263 against `main`. Verified open, ready for review, mergeable, and containing the issue-closing reference. The initial GitHub check snapshot was one passed, two pending, zero failed.
