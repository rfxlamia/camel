# Compact Planning
Direct user request, no issue number. Baseline 77e8d8c7, wt/compact-planning.
Batch approved, one PR, 10 files, one chunk (max two), five agents. Sync off. Education guard skipped.
Independent advisor approval: density and missing metadata covered, clock must focus Estimate.
C1 IN_PROGRESS, all AC initially FAILING. Plan review approved without critical findings.
1. Portal New sprint into Planning filters with fallback for standalone panel, visually hide Sprints.
2. Compact group headings, inline dates and expandable goal, progress ring, numeric Backlog heading, retain accessible counts and missing estimate text.
3. Tighten tasks and empty prompt, show layers/user-plus, clock as separate keyboard control targeting Estimate heading via hash and mount focus. Preserve drag, filter and estimate values.
4. Update two affected suites, run focused checks and verify eight tasks, two groups, popover and narrow layout via Ardia.
C1 DONE e332c8c2. All four criteria PASS. 129 focused tests across TrackerPlanningGroups, TrackerPlanningPanel, TrackerSprintsPanel and TaskEstimate. make check and make typecheck passed. Ardia local fixtures on PR demo, 1260x697 last row bottom 622 and Move menu bottom 360, 390px no overflow, clock focused Estimate H2. Screenshots /tmp/planning-{before,final,single,menu}.png.
Final audit e332c8c2 MET 4/4. make test-gate exit 0. Independent review PASS, proactive hunt clean. Notes on clock navigation coverage and literal No sprint label in PR. Five reviewers total.
