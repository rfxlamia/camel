# Form controls audit (#362)

This audit lists the client's form and selection controls and says, for each, whether it uses the shared controls in `client/src/shared/ui`. The contract itself (variants, radius tokens, states) lives in the creative brief, under [Shared form controls](creative-brief.md#shared-form-controls-362).

**Scope:** text fields, selects, textareas and selectable chips under `client/src`. Tests and the vendored Gantt are left out.

**Status** is one of three values:

- **Migrated:** the control renders a shared `Input`, `Select`, `Textarea`, `FormField` or `Chip`.
- **Candidate:** the control still uses local classes (or, before wave 5b, the removed `inputBaseClass` atoms). The wave column gives the planned PR. Waves are a planned order; a wave may be split again to keep each PR at 20 files or fewer. Each wave updates this file.
- **Exception:** the control stays as it is, for a reason from the issue's list: native browser behaviour, or a specialized editor.

Last updated: wave 5b (2026-12-19). No candidates are left.

## The shared contract

| Primitive | File | Variants |
|---|---|---|
| `Input`, `Select`, `Textarea`, `FormField`, `fieldClass` | `shared/ui/formControls.tsx` | default (40px), compact (36px), toolbar (36px, 44px on coarse pointers); Textarea default and compact, no fixed height; `Input` takes a `leadingIcon` and a `trailing` control (e.g. show password) inside the field |
| `textareaClass` | `shared/ui/formControls.tsx` | the Textarea look without its resize rule, for a textarea a library renders (the chat composer) |
| `fieldShellClass` | `shared/ui/formControls.tsx` | the field look on a wrapper around a borderless token or combobox input (at least 40px, focus shown while anything inside has focus) |
| `Chip`, `chipClass` | `shared/ui/Chip.tsx` | one size (28px); neutral or caller tone; `leading` slot with avatar inset |

Radius comes from theme tokens: `rounded-field`, `rounded-chip`, `rounded-toolbar` (`client/src/index.css`, `client/src/apple.css`).

## Migrated (wave 1)

| File | Control | Status |
|---|---|---|
| `features/board/BoardFilterChips.tsx` | Label, assignee and project filter chips | Migrated: `Chip` |
| `features/board/BoardFilterControls.tsx` | Due this week toggle | Migrated: `Chip` |
| `features/settings/InviteMemberSection.tsx` | Username field, role select | Migrated: `FormField`, `Input`, `Select` (default) |
| `features/settings/MemberRow.tsx` | Member role select | Migrated: `Select` (compact) |

## Migrated (wave 2)

| File | Control | Status |
|---|---|---|
| `features/settings/ChangePasswordSection.tsx` | Current, new and confirm password fields | Migrated: `FormField`, `Input` (default) |
| `features/settings/GithubSyncSection.tsx` | Repository field | Migrated: `Input` (default) |
| `features/settings/PasswordSettings.tsx` | Recovery password field | Migrated: `Input` (default) |
| `features/settings/ProfileDetails.tsx` | Display name field | Migrated: `FormField`, `Input` (default) |
| `features/settings/TimezoneSection.tsx` | Timezone select | Migrated: `Select` (default) |
| `features/settings/WorkloadLimitSection.tsx` | Workload limit field | Migrated: `Input` (default) |
| `features/settings/WorkspaceIdentitySection.tsx` | Workspace name and board name fields | Migrated: `Input` (default) |
| `features/my-work/MyWorkToolbar.tsx` | Search field, workspace and source filters | Migrated: `Input`, `Select` (toolbar); the old radius rewrite is gone |
| `features/my-work/MyWorkNewTaskTargetControls.tsx` | Workspace and column selects | Migrated: `Select` (compact) |

## Migrated (wave 3)

| File | Control | Status |
|---|---|---|
| `features/board/AddCardChecklistPopover.tsx` | Checklist item field (readOnly and `aria-disabled` at the item cap) | Migrated: `Input` (compact) |
| `features/board/AddCardDescriptionPopover.tsx` | Description textarea | Migrated: `Textarea` (compact) |
| `features/board/AddColumn.tsx` | Column title field | Migrated: `Input` (default) |
| `features/board/AssigneePicker.tsx` | Assignee field: chips and a borderless search inside one field | Migrated: `fieldShellClass` on the wrapper; the inner search stays borderless |
| `features/board/BoardToolbar.tsx` | Column select in the Board New task dialog | Migrated: `Select` (default) |
| `features/board/CardDateFields.tsx` | Start and due date fields | Migrated: `Input` (compact) |
| `features/board/CardDueDateChip.tsx` | Typed date field (YYYY-MM-DD) | Migrated: `Input` (compact) |
| `features/board/ColumnSettings.tsx` | Name, WIP and policy fields, auto-assign select | Migrated: `Input`, `Textarea`, `Select` (compact); its checkbox stays an exception, below |
| `features/board/ColumnStatusRoleField.tsx` | Status role select | Migrated: `Select` (compact) |
| `features/board/ContextPanelEditorView.tsx` | Card title and description fields | Migrated: `Input`, `Textarea` (default) |
| `features/board/contextPanelPrimitives.tsx` | Duplicate input class constant | Removed |

## Migrated (wave 4)

| File | Control | Status |
|---|---|---|
| `features/tracker/ProjectIconField.tsx` | Icon picker trigger styled as a field | Migrated: `fieldClass` (compact) on the trigger button |
| `features/tracker/ProjectIconPicker.tsx` | Search field (its icon grid is in the appendix) | Migrated: `Input` (compact) |
| `features/tracker/TrackerDateFields.tsx` | Start and end date fields (rail layout); date chips (chip layout) | Migrated: `Input` (compact). The chip layout has no callers today (every caller passes the rail layout); it keeps its own label chip around borderless date inputs, with the `rounded-chip` token and 16px touch text |
| `features/tracker/TrackerListToolbar.tsx` | Search field | Migrated: `Input` (toolbar, leading icon) |
| `features/tracker/TrackerPhaseForm.tsx` | Name and date fields | Migrated: `Input` (default) |
| `features/tracker/TrackerPhaseEditor.tsx` | Phase name and subtitle fields | Migrated: `Input` (compact) |
| `features/tracker/TrackerProjectCreateModal.tsx` | Project name field | Migrated: `Input` (compact) |
| `features/tracker/TrackerProjectHeader.tsx` | Project name field | Migrated: `Input` (compact) |
| `shared/TrackerPropertyPicker.tsx` | Chip, compact and row triggers (popover triggers, not toggles) | Migrated: `rounded-chip` token; the icon-only inline trigger is unchanged |
| `shared/TrackerPropertyPickerPanel.tsx` | Search field in the picker | Migrated: `Input` (compact) |

## Migrated (wave 5a)

| File | Control | Status |
|---|---|---|
| `features/agent/AgentChatInput.tsx` | Chat field | Migrated: `Input` (default) |
| `features/checklist/ChecklistAddForm.tsx` | Add item field | Migrated: `Input` (compact) |
| `features/focus/FocusTaskPicker.tsx` | Search tasks field | Migrated: `Input` (toolbar) |
| `features/search/GlobalSearch.tsx` | Search field (combobox) | Migrated: `Input` (default), keeps its combobox role and keys |
| `layout/sidebar/WorkspaceModals.tsx` | Workspace name field | Migrated: `Input` (default) |
| `layout/sidebar/shared.tsx` | Duplicate input class constant | Removed |
| `pages/PickUsernamePage.tsx` | Username field | Migrated: `Input` (default) |
| `shared/PreviewScreen.tsx` | Title field and description textarea | Migrated: `Input` and `Textarea` (default) |
| `shared/TicketIntakeChatPanel.tsx` | Message textarea | Migrated: `Textarea` (default) |
| `shared/inputClass.ts` | Duplicate input class constant (`ticketIntakeInputClass`) | Removed |

## Migrated (wave 5b)

| File | Control | Status |
|---|---|---|
| `pages/AuthPage.tsx` | Username, display name and password fields | Migrated: `Input` (default, leading icon; password has a `trailing` show/hide button). The sign-in page only renders in Pastel light (it sits outside the theme provider) |
| `features/chat/ui.tsx` | Chat composer textarea (the chat library's auto-grow input) | Migrated: `textareaClass` (default); `min-h`/`max-h`/`flex-1` are auto-grow and layout bounds, not shape overrides |
| `features/board/DoneColumnFilter.tsx` | Done column completion date fields and options (added by #381 after wave 4) | Migrated: `Input` and `Chip` |
| `shared/atomClasses.ts` | `inputBaseClass`, `inputOkClass`, `inputErrClass` atoms | Removed (no users left) |

## Candidates

None. Every control is migrated or an exception below.

## Exceptions

| File | Control | Status | Reason |
|---|---|---|---|
| `features/board/CardChecklistItems.tsx` | Checkbox | Exception | Native browser behaviour |
| `features/board/ColumnSettings.tsx` | Checkbox | Exception | Native browser behaviour |
| `features/checklist/ChecklistSection.tsx` | Checkbox | Exception | Native browser behaviour |
| `features/settings/AppearancePanel.tsx` | Theme, mode and compact level radios | Exception | Native browser behaviour |
| `features/focus/FocusRadio.tsx` | Volume range | Exception | Native browser behaviour |
| `features/settings/LogoCropper.tsx` | Zoom range | Exception | Native browser behaviour |
| `features/comments/CommentImagePicker.tsx` | File input | Exception | Native browser behaviour |
| `features/settings/WorkspaceLogoField.tsx` | File input | Exception | Native browser behaviour |
| `shared/ImageUploadPopover.tsx` | File input | Exception | Native browser behaviour |
| `features/comments/CommentComposer.tsx` | Comment textarea with mention autocomplete | Exception | Specialized editor |
| `shared/TaskTitleEditor.tsx` | Inline title editor | Exception | Specialized editor |
| `features/agent/AgentComposer.tsx` | Borderless auto-grow textarea inside a composer shell, Enter to send | Exception | Specialized editor |
| `features/my-work/MyWorkNewTaskBodyParts.tsx` | Description textarea in the new-task composer | Exception | Specialized editor: borderless body of the new-task composer under the task title editor; a bordered, resizable `Textarea` would break the composer |
| `features/tracker/TrackerCreateModal.tsx` | Description textarea in the create composer | Exception | Specialized editor: borderless body under the item title in the create composer, like the new-task composer in My Work |
| `layout/TaskDraftFields.tsx` | Item title and description textareas | Exception | Specialized editor: borderless editor of the task drawer with an auto-growing 25px title and body text |

## Appendix: checked, not a form control

These files matched the inventory search but hold no text field, select, textarea or selectable chip. They are outside this audit's scope and carry no status.

| File | What it is |
|---|---|
| `shared/SegmentedControl.tsx` | Segmented control (`aria-pressed` segments) |
| `layout/sidebar/ModeSwitcher.tsx` | Sidebar mode segments |
| `features/starred/StarredSidebar.tsx` | Star toggle button |
| `features/tracker/TrackerItemsList.tsx` | Row toggle buttons |
| `features/tracker/ProjectIconPicker.tsx` | Icon grid buttons (its search field is migrated in wave 4) |
| `features/board/DueDateCalendar.tsx` | Calendar day grid |
| `features/settings/AvatarPartControls.tsx` | Avatar swatch buttons |
| `features/board/ColumnSettings.tsx` | Colour swatch buttons (its fields are migrated in wave 3) |
| `features/board/CardOptionList.tsx` | Listbox used by pickers |
| `features/my-work/MyWorkStatusPicker.tsx` | Status menu (`menuitemradio`) |
| `features/tracker/TrackerCreateModal.tsx` | "Create more" switch (its textarea is an exception) |
| `features/my-work/MyWorkToolbar.tsx` | Active/All scope segments (`aria-pressed`; its fields are migrated) |
| `features/my-work/MyWorkNewTaskTargetControls.tsx` | Board/Tracker destination segments (`aria-pressed`; its selects are migrated) |
| `features/board/CardPriorityChip.tsx`, `features/board/CardAssigneeChip.tsx` | Card priority tag and assignee avatars that open a picker: the face is a tag (Badge spec, pill in every theme) or an avatar stack, and the button only wraps it. Not a field or a selectable chip |
| `features/board/BoardActiveFilters.tsx` | Removable active-filter badges: buttons that remove one filter, with no selected state; focus moves to the next badge or Clear all (#283, #336). They keep the shared `tagClass` and their own primary colours and focus outline |

## How this list was made

```sh
cd client/src
grep -rlE '<input|<select|<textarea|aria-pressed|aria-checked|role="(checkbox|radio|switch|menuitemradio)"' \
  --include=*.tsx --include=*.ts . | grep -v '\.test\.\|/gantt/'
# files on the shared controls
grep -rlE '<Input|<Select|<Textarea|<FormField|<Chip[[:space:]>/]|fieldClass\(|fieldShellClass\(|chipClass\(|textareaClass\(' \
  --include=*.tsx --include=*.ts . | grep -v '\.test\.\|/gantt/\|^./shared/ui/'
```

Plus the files the issue names that the search can't find (`shared/TrackerPropertyPicker.tsx`, `features/board/BoardActiveFilters.tsx`, `features/board/CardOptionList.tsx`) and the migrated files, which no longer match it.
