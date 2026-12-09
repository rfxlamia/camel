import { AlignLeft, ListChecks } from "lucide-react";
import { type RefObject, useCallback, useMemo } from "react";
import type { TaskActionCommandDefinition } from "../../shared/TaskTitleEditor";
import type { TaskCreateFieldErrors } from "../../shared/taskCreateContracts";
import { AddCardChecklistPopover } from "./AddCardChecklistPopover";
import { AddCardDescriptionPopover } from "./AddCardDescriptionPopover";
import type { AddCardDetailChipsProps } from "./AddCardDetailChips";
import type { AddCardDetailCloseReason } from "./AddCardDetailPopoverShell";
import { focusTitle } from "./addCardFocus";
import type { useAddCardDetails } from "./useAddCardDetails";

const COMMAND_ICON_CLASS = "shrink-0 text-neutral-500";

/**
 * Wires the `@` menu Description/Checklist commands to their popovers and
 * chips for AddCard.
 */
export function useAddCardDetailCommands({
	state,
	editorShellRef,
	fieldErrors,
	popoversEnabled,
}: {
	state: ReturnType<typeof useAddCardDetails>;
	editorShellRef: RefObject<HTMLDivElement>;
	fieldErrors: TaskCreateFieldErrors;
	popoversEnabled: boolean;
}) {
	const {
		details,
		checklistItems,
		checklistDraft,
		setChecklistDraft,
		openPopover,
		setOpenPopover,
		setDescription,
		addChecklistItem,
		removeChecklistItem,
		clearChecklist,
	} = state;

	const actionCommands = useMemo<TaskActionCommandDefinition[]>(
		() => [
			{
				kind: "action",
				id: "description",
				label: "Description",
				icon: (
					<AlignLeft size={14} className={COMMAND_ICON_CLASS} aria-hidden />
				),
				onSelect: () => setOpenPopover("description"),
			},
			{
				kind: "action",
				id: "checklist",
				label: "Checklist",
				icon: (
					<ListChecks size={14} className={COMMAND_ICON_CLASS} aria-hidden />
				),
				onSelect: () => setOpenPopover("checklist"),
			},
		],
		[setOpenPopover],
	);

	const closePopover = useCallback(
		(reason: AddCardDetailCloseReason) => {
			setOpenPopover(null);
			// An outside click already moved focus where the user wanted it.
			if (reason !== "outside") focusTitle(editorShellRef.current, false);
		},
		[editorShellRef, setOpenPopover],
	);

	const chips: AddCardDetailChipsProps = {
		description: {
			value: details.description,
			error: fieldErrors.description,
			onEdit: () => setOpenPopover("description"),
			onClear: () => {
				setDescription("");
				focusTitle(editorShellRef.current, false);
			},
		},
		checklist: {
			count: checklistItems.length,
			error: fieldErrors.checklist,
			onEdit: () => setOpenPopover("checklist"),
			onClear: () => {
				clearChecklist();
				focusTitle(editorShellRef.current, false);
			},
		},
	};

	const popovers = (
		<>
			<AddCardDescriptionPopover
				open={popoversEnabled && openPopover === "description"}
				anchorRef={editorShellRef}
				value={details.description}
				onChange={setDescription}
				onClose={closePopover}
			/>
			<AddCardChecklistPopover
				open={popoversEnabled && openPopover === "checklist"}
				anchorRef={editorShellRef}
				items={checklistItems}
				draft={checklistDraft}
				onDraftChange={setChecklistDraft}
				onAdd={addChecklistItem}
				onRemove={removeChecklistItem}
				onClose={closePopover}
			/>
		</>
	);

	return { actionCommands, chips, popovers };
}
