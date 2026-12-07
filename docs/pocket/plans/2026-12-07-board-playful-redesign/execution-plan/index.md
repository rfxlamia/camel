# Playful Kanban columns and cards — Execution Index

**Date:** 2026-12-07
**Spec:** docs/pocket/spec/2026-12-07-board-playful-redesign/kanban-columns-and-cards.md
**Source Plan:** ../execution-plan.md
**source-sha256:** 69f04c24b0b1986012de9662a35ca0957ab0036730379f277b44685cc5d56139
**Total Tasks:** 4
**Total Phases:** 1

---

## Execution Flow

```
T1,T3(PARALLEL)→T2→T4
```

---

## Task Index

| Task ID | Name | Phase | Task File | Annotation |
|---|---|---|---|---|
| T1 | Restyle Kanban column surfaces and WIP indicators | Phase 1 | [T1-restyle-kanban-column-surfaces-and-wip-indicators.md](tasks/T1-restyle-kanban-column-surfaces-and-wip-indicators.md) | [prereq] |
| T2 | Move the existing create trigger into the column header | Phase 1 | [T2-move-the-existing-create-trigger-into-the-column-header.md](tasks/T2-move-the-existing-create-trigger-into-the-column-header.md) | [depends: T1] [test-risk] |
| T3 | Apply the card anatomy and metadata fallbacks | Phase 1 | [T3-apply-the-card-anatomy-and-metadata-fallbacks.md](tasks/T3-apply-the-card-anatomy-and-metadata-fallbacks.md) | [prereq] |
| T4 | Verify the shared drag preview and assembled Kanban view | Phase 1 | [T4-verify-the-shared-drag-preview-and-assembled-kanban-view.md](tasks/T4-verify-the-shared-drag-preview-and-assembled-kanban-view.md) | [depends: T2, T3] [test-risk] |
