# Unified Planning 1.4 (#602)
Local main from 4d47bc29. Sync off. User requested “lanjutkan 1.4”. Budget 20 files, 4 chunks (8 maximum), 14 agents. Deferred #633–637.
- AC1 Planning, Board, Timeline, Overview, Reports. Old List links and defaults open Planning by phase.
- AC2 Planning grouping by sprint, Epic, phase or none. Preserve filters, actions, disabled sprint access and workspace views.
- AC3 Regression tests and verification.

Advisor approval (ac14 independent reviewer) — scope and compatibility approved.
C1 plan approved by plan14 — retain list URL mode, integrate grouping selector, reuse static task rows, update guidance and tests. No server edits.

C1 cc881164. Review14 PASS. Focused tests 255 passed, Ardia confirmed grouping, check/typecheck passed. Full suite and build passed after a transient server ECONNRESET passed in isolation and on retry.

## C2 supersedes C1
User amendment “Pensiun penuh, naikkan batas ke 35 file. Semua akses List proyek dialihkan ke Planning.” No grouping switch. AC1 remove Project List tab/settings, old links and defaults resolve to Planning. AC2 keep Planning layout with Epic filtering, workspace List intact, preserve subtask expansion and Convert/Delete. AC3 regression tests and verification.
Plan review retireplan14 approved. Reviewret14 flagged workspace move assertion and unused import, corrected with source-project check and retained workspace editing test. Focused project tests 158 passed. Verified check, typecheck and syntax of changed E2E scripts. Ardia confirmed five tabs, legacy List URL resolves to Planning and task menu includes Convert and Delete. No DB migrations.

## Final verification
877c31e6 on local main, 33 files including ledger, 2 chunks, 8 reviewers. auditret14 MET on all three AC. crret14 PASS. huntret14 found no confirmed functional regression. Low unused phase reorder action confirmed with rg and tracked as #638. A naming note remains for Move menus that include additional actions. Project List-only tests retired. make test-gate passed (2069 server, 93 skipped, 4343 client, script suites 223 and 192 passed). make build passed. E2E scripts syntax checked only. Ardia prdemo confirmed ?view=list&group=epic became ?view=planning and No epic kept the Planning layout. Tabs closed. No deployment.
