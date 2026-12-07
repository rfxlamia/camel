# Hotfix Loop — #235: Board header

- Issue: https://github.com/rfxlamia/camel/issues/235
- Branch: feat/board-playful-redesign
- Baseline SHA: 85b70c80cd221f5c7f9c59d010f1cc2a1cc8a38c
- Education: implement-by-agent (no Pocket Education section)
- Sync: off (no issue-comment sync requested)
- Pacing: batch through C5 (authorized 2026-12-07 by “mulai dengan hotfix in loop sampai header selesai dan sesuai dengan ref”)
- Scope: Board header slice of the Phase 1 epic. The rest of #235 remains open.
- Intake status: frozen on 2026-12-07 after user approval: “setuju. lanjut”.

## Acceptance Criteria (frozen 2026-12-07)

| AC | Statement | Verification | Source | Status | Evidence |
|---|---|---|---|---|---|
| AC1 | Given an active workspace, when a member opens Board, the header shows a Board icon tile, workspace breadcrumb and prominent Board title. On desktop the page identity sits above the Board navigation row. | Inspect desktop and narrow Board views, compare with the supplied header screenshot and creative brief, and run AppLayout and Board view tests. | #235 page header pattern, creative brief, user reference | PASS | 047f3cf1, focused suite and browser output below |
| AC2 | Given Board data, the header shows Cards, In progress and Done counts and the existing Flow healthy or WIP over state. Board, List and Calendar switch the actual view from the navigation row. | Compare counts and both WIP states against controlled fixture cards and check all three view transitions. | #235 status pill and stat chips, existing BoardToolbar | PASS | bcbc89e, focused suite and browser output below |
| AC3 | Given workspace presence or unread inbox items, the header renders live avatars and an Inbox action using the current unread count. The existing Focus active indicator remains usable. | Check single and multiple users, zero and positive unread counts, Inbox navigation and active focus. | #235 presence stack, user reference, existing workspace controls | PASS | 8471b6a, focused suite and browser output below |
| AC4 | Given a workspace owner or admin, Invite opens the existing invitation flow. Users without the existing invitation permission do not get the action. | Test both permission cases, keyboard activation and reuse of the actual invitation flow with a test double at the API boundary. | #235 Invite, existing Settings permissions | PASS | 00e83f8, focused suite and browser output below |
| AC5 | Given an eligible Board column, New task opens the existing Board creation flow with a real column target. The assembled header remains legible and usable with keyboard controls on desktop and narrow screens. API and schema stay compatible and existing tests pass. | Verify creation, unavailable destinations or WIP behavior, desktop and narrow browser states, diff scope, `make check` and `npm run test`. | User reference and prior discussion, #235 acceptance criteria and creative brief | PASS | d8fa9c1, focused suite and browser output below |

The workspace-scoped header uses Board flow status and card counts. Tracker project-specific status, sprint metrics, reference-only filters, and additional page headers are outside this slice.

## Chunks and coverage

| # | Scope | Completes | Advances | Status | Commit |
|---|---|---|---|---|---|
| C1 | Render Board identity and header layout | AC1 | — | DONE | 047f3cf1ecb36f7734f302e39a094a652057cefe |
| C2 | Place live Board stat chips, flow state and view navigation | AC2 | — | DONE | bcbc89e4583c9207fc464b6d19b687f558a919c1 |
| C3 | Bring presence, inbox count and existing focus status into the header | AC3 | — | DONE | 8471b6a3aa6abe14ff0865673d93d935fdcaa169 |
| C4 | Add workspace Invite using existing permissions and flow | AC4 | — | DONE | 00e83f8740e717c9d1a3248e0e0e4370c74a03f6 |
| C5 | Add the New task entry and verify the assembled header | AC5 | — | DONE | d8fa9c1717c3424c04ebd752424c65334eac5516 |

## Log

- 2026-12-07 Setup started. Issue and owner comments reviewed. The previous uncommitted CardView project and phase badges are separate work and are outside the header chunk commits.
- 2026-12-07 C1 plan reviewed. APPROVED, round 1, zero critical findings. The route-boundary, long workspace name, and absent workspace checks from the reviewer apply.
  - Tampilkan icon tile, breadcrumb nama workspace, dan judul Board di header untuk `/board` dan detail kartunya.
  - Pertahankan tombol menu seluler, focus, dan presence di header yang sama. Toolbar Board tetap berada di baris berikutnya.
  - Pindahkan heading yang sebelumnya khusus pembaca layar ke header yang terlihat, agar Board punya satu judul utama.
  - Uji kedua rute Board, regresi header halaman lain, serta tampilan desktop dan layar sempit.
- 2026-12-07 C1 verification on 047f3cf1. `NODE_OPTIONS=--no-experimental-webstorage npm run test --workspace=client -- src/layout/AppLayout.test.tsx src/pages/BoardPage.viewMode.test.tsx` → `Test Files  2 passed (2)`, `Tests  16 passed (16)`. `npm run typecheck --workspace=client && make check` → `Feature module check passed.` Full `npm run test` with process-only Node and LLM settings → `1547 passed | 442 skipped (1989)` server, `1377 passed (1377)` client, `pass 36` + `pass 156` guards, exit 0. Browser → `{"headings":["Board"],"pageIdentityAboveNav":true,"overflow":false,"viewport":[1440,900]}`, `{"headings":["Board"],"menuWidth":36,"pageIdentityAboveNav":true,"overflow":false,"viewport":[390,844]}`, `{"path":"/board/card/2","h1":["Board"],"documentWidth":390}`. Full suite also covered the pre-existing uncommitted CardView badge draft, which was excluded from the commit.

- 2026-12-07 C2 plan reviewed. APPROVED, round 1, zero critical findings. The approved warnings cover loading/empty state, done taking precedence, narrow wrapping, real keyboard navigation, and reuse of WIP status.
  - Pindahkan tiga hitungan kartu ke baris utama, di samping identitas Board.
  - Pakai navigasi Board, List, dan Calendar yang sudah ada di baris kedua. Tempatkan status WIP di sisi kanan baris itu.
  - Uji bahwa hitungan berasal dari data kartu, lalu cek perpindahan ketiga view dan kedua status WIP di browser.

- 2026-12-07 C2 verification on bcbc89e. Focused AppLayout and Board view tests → `Test Files  2 passed (2)`, `Tests  19 passed (19)`. Client typecheck and `make check` → `Feature module check passed.` The full run passed guards and server (`1547 passed | 442 skipped (1989)`) but used the earlier test mock during client collection. Rerunning the complete client suite after moving the mock to the feature's public entry point → `Test Files  147 passed (147)`, `Tests  1380 passed (1380)`. Feature-module tests → `pass 156`, `fail 0`. Browser showed `6cards2in progress1done`, actual selected List/Calendar/Board tabs, and WIP over before updating the demo limit. Browser at width 390 after updating that limit → `{"flowHealthy":true,"heading":"Board","stats":"6cards2in progress1done","viewTabs":[{"name":"Board","visible":true},{"name":"List","visible":true},{"name":"Calendar","visible":true}],"width":390}`.

- 2026-12-07 C3 plan reviewed. APPROVED, round 1, zero critical findings. Apply the loading guard, use the current count in the accessible link name, and validate focus and presence at narrow widths.
  - Tambahkan tombol Inbox di header Board dengan jumlah belum dibaca dari provider yang sudah ada.
  - Pertahankan avatar online dan tombol Focus di area yang sama, dengan ruang untuk layar sempit.
  - Uji Inbox kosong dan berisi, navigasi ke Inbox, serta tampilan satu dan beberapa pengguna online.

- 2026-12-07 C3 verification on 8471b6a. RED AppLayout test → `3 failed | 17 passed (20)`, missing Inbox link. GREEN AppLayout, Sidebar and Inbox tests → `Test Files  3 passed (3)`, `Tests  31 passed (31)`. Six avatars and focus navigation were exercised with controlled provider state. Full `npm run test` with process-only Node and LLM settings → `1547 passed | 442 skipped (1989)` server, `1385 passed (1385)` client, `pass 36` and `pass 156` guards, exit 0. Client typecheck and `make check` → `Feature module check passed.` Browser at 320 px → `{"controls":[{"fits":true,"name":"Open menu"},{"fits":true,"name":"Focus active"},{"fits":true,"name":"Inbox, 1 unread notifications"}],"online":"1 online","overflow":false,"width":320}`. Activating Inbox → `{"heading":"Inbox","path":"/inbox","sample":true}`. Activating Focus on desktop reached `/focus`.

- 2026-12-07 C4 plan reviewed. APPROVED, round 1, zero critical findings. Apply accessible input naming, actual focus and keyboard navigation checks, and keep the current member refresh callback.
  - Tampilkan aksi Invite di header Board untuk owner dan admin.
  - Arahkan aksi ke formulir Invite Member yang sudah ada, dengan fokus langsung ke kolom Username.
  - Uji izin tiap peran, aktivasi lewat keyboard, dan pengiriman lewat formulir dengan API tiruan.

- 2026-12-07 C4 verification on 00e83f8. RED AppLayout → `4 failed | 22 passed (26)`, missing Invite link and accessible Username. GREEN AppLayout and settings validation → `Test Files  2 passed (2)`, `Tests  42 passed (42)`. The real Settings form called the mocked API with workspace 7, trimmed username, and the selected member role, then refreshed membership. Full `npm run test` with process-only Node and LLM settings → `1547 passed | 442 skipped (1989)` server, `1391 passed (1391)` client, `pass 36` and `pass 156` guards, exit 0. Client typecheck and `make check` → `Feature module check passed.` Browser Tab + Enter reached Settings with Username focused at width 1440. A same-origin verification frame recovered the narrow check after preview resize failed → `{"focus":"Username","overflow":false,"path":"/settings#invite-member","width":390}`.

- 2026-12-07 C5 plan reviewed. APPROVED, round 1, zero critical findings. Revalidate the chosen column at submit, cancel stale requests, keep the action unavailable without a usable board and while the card detail route is open, and verify native keyboard focus, submission, and reopening.
  - Tambahkan tombol New task di sisi kanan navigasi. Pemilih kolom akan menandai tujuan yang sudah mencapai batas WIP.
  - Buka composer yang sudah ada di kolom pilihan dan fokuskan judul. Dari List atau Calendar, pindah ke Board untuk menampilkan composer.
  - Gunakan garis bawah pada tab aktif agar hierarki navigasi mendekati referensi.
  - Uji pembuatan kartu ke kolom pilihan, batas WIP, dan alur keyboard di desktop serta layar sempit.

- 2026-12-07 C5 verification on d8fa9c1. RED BoardPage → `5 failed | 15 passed (20)`, missing New task. GREEN BoardPage, board views, ColumnView, and drag → `Test Files  4 passed (4)`, `Tests  43 passed (43)`, including create payloads from all three views, full destinations, destination revalidation, and chooser cancellation. Full `npm run test` with process-only Node and LLM settings → `1547 passed | 442 skipped (1989)` server, `1397 passed (1397)` client, `pass 36` and `pass 156` guards, exit 0. Typecheck and `make check` returned exit 0. Browser picker opened with `{"dialog":"New task","focus":"SELECT","selected":"List"}` and disabled In Progress at its WIP limit. Escape → `{"focus":"New task","open":false}`. Calendar → Board focused Task title in Ready for review, then persisted `Header verification task | Ready for review` in the demo database. At width 320 all header controls fit and the active tab border was 3 px. The far column initially clipped the title at x=400, so the composer was updated to scroll into view → `{"column":"Ready for review","field":"Task title","left":40,"open":false,"right":280,"width":320}`.

- 2026-12-07 Re-verification on clean detached HEAD d8fa9c1717c3424c04ebd752424c65334eac5516. `npm run typecheck && make check && npm run build && git diff --check` → exit 0, `Feature module check passed.`, `built in 11.89s`. Rollup reported circular re-export warnings, so the production bundle was also served locally. Build smoke: `{"bundled":true,"h1":"Board","stats":"8cards2in progress1done"}`; lazy routes: `{"/inbox":{"content":true,"error":false,"path":"/inbox"},"/focus":{"content":true,"error":false,"path":"/focus"}}`.
- Final browser on clean HEAD, 1440 px → `{"avatar":"1 online","counts":"7cards2in progress1done","create":"New task","flow":true,"focus":true,"headerAboveTabs":true,"headings":["Board"],"inbox":"Inbox, 1 unread notifications","invite":"/settings#invite-member","width":1440,"workspace":"Default Workspace"}`. Board tabs visited → `["List","Calendar","Board"]`. Lowering the demo To Do limit → `{"flow":"WIP over in 1 column","width":1440}`. New task from List disabled the two full options and selected Ready for review → `{"column":"Ready for review","focus":"Task title","tab":"Board"}`; demo SQL confirmed `Final header verification task | Ready for review`. Narrow viewport → `{"allFit":true,"controls":["Open menu","Focus active","Inbox, 1 unread notifications","Invite","Board","List","Calendar","New task"],"documentWidth":320,"tabBorder":"3px","width":320}`; keyboard Invite → `{"field":"Username","path":"/settings#invite-member","width":320}`.
- The initial clean-checkout test process lacked the required local database URL and LLM variable and stopped at configuration validation. The rerun supplies only demo database configuration and a test-only LLM value. No environment file or existing user credentials were copied.

- Final clean-head `npm run test` with demo database and test-only LLM environment → exit 0, `Test Files  154 passed | 79 skipped (233)`, `Tests  1547 passed | 442 skipped (1989)` server; `Test Files  147 passed (147)`, `Tests  1395 passed (1395)` client; `pass 36 / fail 0` and `pass 156 / fail 0` guards. The two additional tests in the working-tree runs belong to the separate CardView badge draft.

- Additional production-bundle checks on the clean HEAD. Card detail route → `{"headings":["Board"],"newTask":false,"path":"/board/card/2"}`. The far-column composer from the header at width 320 → `{"column":"Ready for review","focus":"Task title","width":320,"x1":40,"x2":280}`.

- Independent acceptance audit on d8fa9c17 → `AC1 MET · AC2 MET · AC3 MET · AC4 MET · AC5 MET`, `AUDIT: PASS`. The auditor used the reference structure description and browser evidence for visual comparison. The full 22-file branch diff is client-only. Commit scan found zero GitHub auto-closing keywords. The delivery references #235, which remains open for the rest of the epic.

## Amendments

None.
