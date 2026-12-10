# Notification bell popover — Execution Index

**Date:** 2026-12-09
**Spec:** docs/pocket/spec/2026-12-09-notification-bell-popover/bell-popover.md
**Source Plan:** ../execution-plan.md
**source-sha256:** 85d52b0af59e815011fc64f7303f1d54642dccbc4d9d11a1732f2644e7b9f8e8
**Total Tasks:** 5
**Total Phases:** 1

---

## Execution Flow

```
T1→T2→T3→T4→T5
```

---

## Task Index

| Task ID | Name | Phase | Task File | Annotation |
|---|---|---|---|---|
| T1 | Prepare shared inbox pieces for a second surface | Phase 1 | [T1-prepare-shared-inbox-pieces-for-a-second-surface.md](tasks/T1-prepare-shared-inbox-pieces-for-a-second-surface.md) | [prereq] |
| T2 | Replace the header bell link with a list toggle | Phase 1 | [T2-replace-the-header-bell-link-with-a-list-toggle.md](tasks/T2-replace-the-header-bell-link-with-a-list-toggle.md) | [depends: T1] |
| T3 | Show inbox list states in the popover | Phase 1 | [T3-show-inbox-list-states-in-the-popover.md](tasks/T3-show-inbox-list-states-in-the-popover.md) | [depends: T2] |
| T4 | Open notification detail inside the popover | Phase 1 | [T4-open-notification-detail-inside-the-popover.md](tasks/T4-open-notification-detail-inside-the-popover.md) | [depends: T3] |
| T5 | Prove dismiss and the shared inbox snapshot | Phase 1 | [T5-prove-dismiss-and-the-shared-inbox-snapshot.md](tasks/T5-prove-dismiss-and-the-shared-inbox-snapshot.md) | [depends: T4] [test-risk] |
