# My Work cross-workspace task creation — Execution Index

**Date:** 2026-12-05
**Spec:** docs/pocket/spec/2026-12-05-user-workspace-separation/my-work-cross-workspace-create.md
**Source Plan:** ../execution-plan.md
**source-sha256:** 3438b5e6cee8fe35ff5fe48b773eb3735ef310ce7619af99b6075f34800e9456
**Total Tasks:** 5
**Total Phases:** 1

---

## Execution Flow

```
T1,T2(PARALLEL)→T3→T4→T5
```

---

## Task Index

| Task ID | Name | Phase | Task File | Annotation |
|---|---|---|---|---|
| T1 | New-task defaults and remembered target | Phase 1 | [T1-new-task-defaults-and-remembered-target.md](tasks/T1-new-task-defaults-and-remembered-target.md) | [prereq] |
| T2 | Create-outcome error and visibility classifiers | Phase 1 | [T2-create-outcome-error-and-visibility-classifiers.md](tasks/T2-create-outcome-error-and-visibility-classifiers.md) | [prereq] |
| T3 | New-task form state, column loading and submit hook | Phase 1 | [T3-new-task-form-state-column-loading-and-submit-hook.md](tasks/T3-new-task-form-state-column-loading-and-submit-hook.md) | [depends: T1, T2] [test-risk] |
| T4 | New-task dialog UI | Phase 1 | [T4-new-task-dialog-ui.md](tasks/T4-new-task-dialog-ui.md) | [depends: T3] |
| T5 | Wire New task into My Work page with refresh and guarded Open | Phase 1 | [T5-wire-new-task-into-my-work-page-with-refresh-and-guarded-open.md](tasks/T5-wire-new-task-into-my-work-page-with-refresh-and-guarded-open.md) | [depends: T4] |
