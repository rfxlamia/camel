# Board controls 2.1
User approval “Setuju, lanjut tahap 2.1 langsung di main dengan 1 chunk saja.” Local main ce4c6853. Sync off. One chunk only, max 12 files and 6 agents.
AC1 Existing workflow actions in manager Project Settings across tabs. No permanent workflow bar. Keep column controls.
AC2 Both Boards put Show subtasks under Display in Filters. Preserve preference and exclude from filter count and reset.
AC3 No changes to cards or Epic/Sprint. Verify focused, browser and suite.
Independent approval ac21. C1 plan approved plan21 with nested dialog keyboard handling and focus test.

C1 7ca7bd3b. chunk21 identified global toast behind modal. Added ToastHost within Settings. 159 project page, 13 subtasks, 10 project board columns, 20 workflow tests passed. make check, make typecheck and syntax of both E2E scripts passed. Ardia prdemo confirmed no workflow bar, settings action and Display in both Boards, tab closed. No production changes.

Final audit 7ca7bd3b. audit21 MET all, cr21 PASS, hunt21 no confirmed regression. Review noted Timeline checkbox assertion with closed Filters. Ardia confirmed open Timeline Filters lacks Show subtasks, restored Board and closed tab. Default gate saw one pre-existing week-boundary failure, recorded in #639 after reproduction (Asia/Jakarta 28/29 vs UTC 29/29). TZ=UTC make test-gate passed, server 2069 passed 93 skipped, client 4342 passed, scripts 223 and 192 passed. Build passed. E2E syntax only. 12 files, 1 chunk, 6 agents, local main.
