# #664 increment 7 — due reminders

Batch approved “oke setuju, lanjut.” Sync off. 6 files, 1 chunk (2 maximum), 8 agents.
Advisor approval (ac7) and plan review (plan7) approved C1 for all criteria.

- AC1. Remind each assignee of open work due today, including columnless tasks and subtasks. Match Workload status grouping, including legacy slots.
- AC2. Keep workspace midnight, deleted and archived exclusions and deduplication. Test conflicting column flags.
- AC3. Compare aggregate candidate counts on isolated copy without sending.
C1 711bc0fe. Old query returned 1,3,6,7 instead of 1–5. New query passed isolated local midnight twice with one notification per eligible item. Three focused tests passed and one UTC-only test skipped. make check and make typecheck passed. Read-only comparison on isolated snapshot showed no change across dated assignments or today. No eligible unplaced examples on snapshot. Container stopped.
Final audit 711bc0fe: AC1 MET, AC2 MET, AC3 MET. Independent review PASS (note: wrong-date test outside UTC midnight can pass on hour alone), proactive hunt clean. Gate passed 242 + 2084 + 4501 + 192, 93 server skipped. Four files, one chunk, five agents.
